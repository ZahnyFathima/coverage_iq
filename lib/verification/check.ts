import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Finding, PROMPT_VERSION, SCHEMA, SYSTEM, userMessage, type AiFinding } from "@/lib/ai/prompts/coverage-v1";
import type { Provider, Usage } from "@/lib/ai/provider";
import { provider } from "@/lib/ai/provider";
import type { BriefItem, Source } from "./decide";

export type AiRun = { runs: AiFinding[]; usage: Usage; model: string | null; ms: number; why: "ai_unavailable" | "cap" | null; error: string | null };
export async function overCap(db: SupabaseClient, rulesCap: number) {
  const { data, error } = await db.rpc("ai_spend_this_month"); if (error) return true; // can't tell what was spent, so don't spend more
  return Number(data) >= Math.min(rulesCap, Number(process.env.AI_MONTHLY_SPEND_CAP_USD || Infinity));
}
async function once(ai: Provider, user: string): Promise<{ f: AiFinding; usage: Usage }> {
  for (let i = 0; ; i++) {
    try { const r = await ai.generateStructured({ system: SYSTEM, user, schema: SCHEMA, name: "coverage" }); return { f: Finding.parse(r.json), usage: r.usage }; }
    catch (e) { if (i >= 1) throw e; } // one retry covers malformed output
  }
}
/** Asks the model the same question `times` over, independently. Never throws: a failure means a person decides. */
export async function askModel(db: SupabaseClient, items: BriefItem[], brand: string, a: Source, times: number, cap: number, ai = provider()): Promise<AiRun> {
  const none = (why: AiRun["why"], error: string | null = null): AiRun => ({ runs: [], usage: { in: 0, out: 0, cost: 0 }, model: ai?.model ?? null, ms: 0, why, error });
  if (!ai) return none("ai_unavailable", "no key"); if (await overCap(db, cap)) return none("cap");
  const t = Date.now(); const user = userMessage(items, brand, a.title, a.text, randomBytes(6).toString("hex"));
  try {
    const r = await Promise.all(Array.from({ length: Math.max(1, times) }, () => once(ai, user)));
    return { runs: r.map((x) => x.f), usage: r.reduce((s, x) => ({ in: s.in + x.usage.in, out: s.out + x.usage.out, cost: s.cost + x.usage.cost }), { in: 0, out: 0, cost: 0 }), model: ai.model, ms: Date.now() - t, why: null, error: null };
  } catch (e) { console.error("Coverage check: model failed", e); return none("ai_unavailable", String(e instanceof Error ? e.message : e).slice(0, 300)); }
}
export { PROMPT_VERSION };
