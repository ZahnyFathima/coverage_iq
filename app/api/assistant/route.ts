import { getTranslations } from "next-intl/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/api";
import { adminPrompt, clientPrompt } from "@/lib/ai/prompts/assistant-v1";
import { provider } from "@/lib/ai/provider";
import type { Card, Event, Saved } from "@/lib/assistant/cards";
import { ADMIN_TOOLS, CLIENT_TOOLS, describe, runTool, type Ctx } from "@/lib/assistant/tools";
import { makeFormat } from "@/lib/format";
import { howTopics, howValues } from "@/lib/how";
import { getPublicRules } from "@/lib/rules/public";
import { supabaseService } from "@/lib/supabase/server";
import { overCap } from "@/lib/verification/check";
export const maxDuration = 60; export const dynamic = "force-dynamic";
const no = (status: number, error: string) => NextResponse.json({ error }, { status });
type Call = { name: string; args: unknown; card?: Card };
const cardsOf = (c: unknown) => ((c as Call[]) ?? []).flatMap((x) => (x.card ? [x.card] : []));

/** Earlier conversations, or one conversation's messages. RLS keeps both to the signed-in person. */
export async function GET(req: Request) {
  const u = await apiUser(); if (!u) return no(401, "forbidden"); const id = new URL(req.url).searchParams.get("id");
  if (!id) { const { data } = await u.db.from("assistant_conversations").select("id,title,created_at").is("cleared_at", null).order("created_at", { ascending: false }).limit(20); return NextResponse.json({ online: !!provider(), list: data ?? [] }); }
  if (!z.string().uuid().safeParse(id).success) return no(400, "bad_input");
  const { data } = await u.db.from("assistant_messages").select("role,content,tool_calls").eq("conversation_id", id).order("seq").limit(200); return NextResponse.json({ messages: (data ?? []).map((m): Saved => ({ role: m.role, content: m.content, cards: cardsOf(m.tool_calls) })) });
}
/** "Clear" hides a conversation. Its messages stay, so the hourly limit and the cost total can't be reset. */
export async function DELETE(req: Request) {
  const u = await apiUser(); const id = z.string().uuid().safeParse(new URL(req.url).searchParams.get("id")); if (!u) return no(401, "forbidden"); if (!id.success) return no(400, "bad_input");
  await supabaseService().from("assistant_conversations").update({ cleared_at: new Date().toISOString() }).eq("id", id.data).eq("user_id", u.user.id); return NextResponse.json({ ok: true });
}
export async function POST(req: Request) {
  // Browsers send Origin on every POST; another site's page can't use someone's session here.
  const origin = req.headers.get("origin"); if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))) return no(403, "forbidden");
  const u = await apiUser(); if (!u) return no(401, "forbidden"); const staff = !u.profile.client_id && ["admin", "owner"].includes(u.profile.role); if (!u.profile.client_id && !staff) return no(403, "forbidden");
  const body = z.object({ message: z.string().trim().min(1).max(2000), conversation: z.string().uuid().nullish() }).safeParse(await req.json().catch(() => null)); if (!body.success) return no(400, "bad_input");
  const rules = await getPublicRules(); if (!rules.features.assistant) return no(403, "feature_off");
  const enc = new TextEncoder(); const one = (e: Event) => new Response(JSON.stringify(e) + "\n", { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
  const ai = provider(); const service = supabaseService(); const full = await service.from("rules").select("data").eq("is_current", true).single(); if (!ai || full.error || await overCap(service, full.data.data.verify.monthly_cap_usd)) return one({ t: "error", code: "offline" });
  const hour = await u.db.from("assistant_messages").select("created_at").eq("role", "user").gt("created_at", new Date(Date.now() - 36e5).toISOString()).order("created_at"); if (hour.error) return one({ t: "error", code: "failed" });
  if (hour.data.length >= rules.assistant.per_hour) return one({ t: "error", code: "limit", minutes: Math.max(1, Math.ceil((Date.parse(hour.data[hour.data.length - rules.assistant.per_hour]!.created_at) + 36e5 - Date.now()) / 6e4)) });

  let conversation = body.data.conversation ?? null; let past: { role: "user" | "assistant"; content: string; tool_calls: unknown }[] = [];
  if (conversation) { const own = await u.db.from("assistant_conversations").select("id").eq("id", conversation).maybeSingle(); if (!own.data) return no(404, "not_found"); past = ((await u.db.from("assistant_messages").select("role,content,tool_calls").eq("conversation_id", conversation).order("seq", { ascending: false }).limit(20)).data ?? []).reverse() as typeof past; }
  else { const c = await service.from("assistant_conversations").insert({ user_id: u.user.id, client_id: u.profile.client_id, title: body.data.message.slice(0, 80) }).select("id").single(); if (c.error) { console.error(c.error); return one({ t: "error", code: "failed" }); } conversation = c.data.id as string; }
  const saved = await service.from("assistant_messages").insert({ conversation_id: conversation, role: "user", content: body.data.message }); if (saved.error) { console.error(saved.error); return one({ t: "error", code: "failed" }); }
  while (past[0] && past[0].role !== "user") past.shift();

  const locale = u.profile.locale === "ar" ? "ar" : "en"; const f = makeFormat(locale, "latin"); const [how, tt, brand] = await Promise.all([getTranslations({ locale, namespace: "how" }), getTranslations({ locale, namespace: "tiers" }), staff ? null : u.db.from("clients").select("brand_name").eq("id", u.profile.client_id).single()]);
  const values = howValues(rules, f, tt); const ctx: Ctx = { db: u.db, client: u.profile.client_id, f, rules, topics: howTopics(rules), how: (k) => `${how(`${k}.t`)}: ${how(`${k}.b`, values)}` };
  const tools = staff ? ADMIN_TOOLS : CLIENT_TOOLS; const today = makeFormat("en", "latin").date(new Date()); const stop = new AbortController(); req.signal.addEventListener("abort", () => stop.abort());
  const stream = new ReadableStream({
    cancel: () => stop.abort(),
    async start(ctl) {
      let text = "", cost = 0; const calls: Call[] = []; const send = (e: Event) => { try { ctl.enqueue(enc.encode(JSON.stringify(e) + "\n")); } catch { /* the reader left */ } };
      send({ t: "start", conversation });
      try {
        const usage = await ai.chat({ system: staff ? adminPrompt(today) : clientPrompt(brand?.data?.brand_name ?? "", today), signal: stop.signal, tools: describe(tools), onText: (v) => { text += v; send({ t: "text", v }); },
          messages: [...past.map((m) => ({ role: m.role, content: m.content || "(showed a card)" })), { role: "user" as const, content: body.data.message }],
          run: async (name, input) => { send({ t: "tool", name }); const r = await runTool(tools, ctx, name, input); console.info("assistant tool", JSON.stringify({ user: u.user.id, name, args: r.args, ok: !r.error })); calls.push({ name, args: r.args, card: r.card }); if (r.card) send({ t: "card", card: r.card }); if (text && !text.endsWith("\n")) { text += "\n"; send({ t: "text", v: "\n" }); } return r; } });
        cost = usage.cost; if (!text && !calls.length) throw new Error("empty answer");
      } catch (e) { if (!stop.signal.aborted) { console.error("Assistant failed", e); const status = (e as { status?: number }).status; send({ t: "error", code: status === 401 || status === 402 ? "offline" : "failed" }); /* a bad key or no credit left won't pass on a second try */ } }
      if (text || calls.length) { const r = await service.from("assistant_messages").insert({ conversation_id: conversation, role: "assistant", content: text.trim(), tool_calls: calls, cost_usd: cost }); if (r.error) console.error(r.error); }
      send({ t: "done" }); try { ctl.close(); } catch { /* already closed */ }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
