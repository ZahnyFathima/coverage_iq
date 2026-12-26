import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
/** The one place that talks to a model. AI_PROVIDER picks who answers; the key never leaves the server. */
export type Usage = { in: number; out: number; cost: number };
export type Tool = { name: string; description: string; schema: Record<string, unknown> };
export type Turn = { role: "user" | "assistant"; content: string };
export type ChatArgs = { system: string; messages: Turn[]; tools: Tool[]; run: (name: string, input: unknown) => Promise<{ content: string; error?: boolean }>; onText: (t: string) => void; signal?: AbortSignal };
export interface Provider { model: string; generateStructured(a: { system: string; user: string; schema: Record<string, unknown>; name: string }): Promise<{ json: unknown; usage: Usage }>; chat(a: ChatArgs): Promise<Usage> }
export class AiUnavailable extends Error {}

const PRICES: [RegExp, number, number][] = [[/fable/, 8, 40], [/opus/, 4, 20], [/sonnet/, 2, 10], [/haiku/, 0.1, 0.5]]; // USD per million tokens, list prices
function cost(model: string, i: number, o: number) {
  const own = [Number(process.env.AI_PRICE_IN), Number(process.env.AI_PRICE_OUT)]; const known = PRICES.find(([r]) => r.test(model));
  const [a, b] = own[0] && own[1] ? own as [number, number] : known ? [known[1], known[2]] : [5, 25]; // unknown models are counted at a high rate, so the cap errs on the safe side
  return (i * a + o * b) / 1e6;
}
const ROUNDS = 8;

function anthropic(key: string, model: string): Provider {
  const c = new Anthropic({ apiKey: key, baseURL: process.env.AI_BASE_URL || undefined, timeout: 90_000 });
  // A declined request is answered by another model instead of failing, where the API supports it.
  const extra = /(opus-5|fable-5|sonnet-5)-\d/.test(model) ? { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const } : {};
  const tally = (u: Anthropic.Beta.BetaUsage): Usage => { const i = u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1; return { in: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), out: u.output_tokens, cost: cost(model, i, u.output_tokens) }; };
  return { model,
    async generateStructured({ system, user, schema }) {
      const m = await c.beta.messages.create({ model, max_tokens: 16_000, system, messages: [{ role: "user", content: user }], output_config: { effort: "medium", format: { type: "json_schema", schema } }, ...extra });
      if (m.stop_reason !== "end_turn") throw new Error(`no usable output: ${m.stop_reason}`);
      return { json: JSON.parse(m.content.filter((b) => b.type === "text").map((b) => b.text).join("")), usage: tally(m.usage) };
    },
    async chat({ system, messages, tools, run, onText, signal }) {
      const list: Anthropic.Beta.BetaMessageParam[] = messages.map((m) => ({ role: m.role, content: m.content })); const total: Usage = { in: 0, out: 0, cost: 0 };
      const defs: Anthropic.Beta.BetaTool[] = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema as Anthropic.Beta.BetaTool.InputSchema, eager_input_streaming: true }));
      for (let r = 0; r < ROUNDS; r++) {
        const s = c.beta.messages.stream({ model, max_tokens: 16_000, system, messages: list, tools: defs, cache_control: { type: "ephemeral" }, output_config: { effort: "low" }, ...extra }, { signal });
        s.on("text", onText); const m = await s.finalMessage(); const u = tally(m.usage); total.in += u.in; total.out += u.out; total.cost += u.cost;
        if (m.stop_reason !== "tool_use") return total;
        list.push({ role: "assistant", content: m.content });
        const calls = m.content.filter((b) => b.type === "tool_use");
        list.push({ role: "user", content: await Promise.all(calls.map(async (b) => { const out = await run(b.name, b.input); return { type: "tool_result" as const, tool_use_id: b.id, content: out.content, is_error: out.error }; })) });
      }
      return total;
    } };
}
/** OpenAI, and anything that speaks its format, such as OpenRouter. */
function openai(key: string, model: string, baseURL?: string): Provider {
  const c = new OpenAI({ apiKey: key, baseURL, timeout: 90_000 });
  // Without a limit, OpenRouter sets aside credit for the longest possible answer and refuses small balances. OpenAI itself uses the newer name.
  const limit = (n: number) => (baseURL ? { max_tokens: n } : { max_completion_tokens: n });
  const tally = (u: OpenAI.CompletionUsage | null | undefined): Usage => { const i = u?.prompt_tokens ?? 0, o = u?.completion_tokens ?? 0, billed = (u as { cost?: number } | null | undefined)?.cost; return { in: i, out: o, cost: typeof billed === "number" ? billed : cost(model, i, o) }; };
  return { model,
    async generateStructured({ system, user, schema, name }) {
      const m = await c.chat.completions.create({ model, ...limit(8000), messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_schema", json_schema: { name, schema, strict: true } } });
      const ch = m.choices[0]; if (!ch?.message.content || ch.finish_reason !== "stop") throw new Error(`no usable output: ${ch?.finish_reason}`);
      return { json: JSON.parse(ch.message.content), usage: tally(m.usage) };
    },
    async chat({ system, messages, tools, run, onText, signal }) {
      const list: OpenAI.ChatCompletionMessageParam[] = [{ role: "system", content: system }, ...messages]; const total: Usage = { in: 0, out: 0, cost: 0 };
      for (let r = 0; r < ROUNDS; r++) {
        const s = await c.chat.completions.create({ model, ...limit(4000), messages: list, stream: true, stream_options: { include_usage: true }, tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } })) }, { signal });
        let text = "", why: string | null = null; const calls: { id: string; name: string; args: string }[] = [];
        for await (const x of s) {
          if (x.usage) { const u = tally(x.usage); total.in += u.in; total.out += u.out; total.cost += u.cost; }
          const d = x.choices[0]; if (!d) continue; why = d.finish_reason ?? why;
          if (d.delta.content) { text += d.delta.content; onText(d.delta.content); }
          for (const k of d.delta.tool_calls ?? []) { const q = calls[k.index] ??= { id: "", name: "", args: "" }; q.id ||= k.id ?? ""; q.name += k.function?.name ?? ""; q.args += k.function?.arguments ?? ""; }
        }
        if (why !== "tool_calls" || !calls.length) return total;
        list.push({ role: "assistant", content: text || null, tool_calls: calls.map((k) => ({ id: k.id, type: "function", function: { name: k.name, arguments: k.args || "{}" } })) });
        for (const k of calls) { let input: unknown; try { input = JSON.parse(k.args || "{}"); } catch { input = null; } const out = await run(k.name, input); list.push({ role: "tool", tool_call_id: k.id, content: out.content }); }
      }
      return total;
    } };
}
/** Null when no key is set: checks then go to a person, and the assistant says it's offline. */
export function provider(): Provider | null {
  const key = process.env.AI_API_KEY?.trim(); if (!key) return null;
  const who = process.env.AI_PROVIDER?.trim() || (key.startsWith("sk-or-") ? "openrouter" : key.startsWith("sk-ant-") ? "anthropic" : "openai"); const model = process.env.AI_MODEL?.trim() || (who === "openrouter" ? "anthropic/claude-opus-5.6" : undefined);
  if (who === "anthropic") return anthropic(key, model || "claude-opus-5-6");
  if (!model) { console.error("AI_MODEL is needed for", who); return null; }
  return openai(key, model, process.env.AI_BASE_URL || (who === "openrouter" ? "https://openrouter.ai/api/v1" : undefined));
}
