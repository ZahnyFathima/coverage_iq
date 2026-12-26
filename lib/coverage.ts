import type { SupabaseClient } from "@supabase/supabase-js";
import type { BriefItem, Receipt } from "@/lib/verification/decide";
export type Check = { id: string; placement_id: string; snapshot_id: string | null; trigger: "golive" | "watchdog" | "manual"; receipt: Receipt | null; outcome: string; created_at: string };
export type GEvent = { id: string; placement_id: string; type: string; signal: string | null; details: Record<string, unknown>; created_at: string };
export type Coverage = { items: BriefItem[]; receipt: Check | null; last: Check | null; events: GEvent[] };
export const NONE: Coverage = { items: [], receipt: null, last: null, events: [] };
/** Briefs, receipts and guarantee history for a list of placements. RLS decides what the caller may see. */
export async function coverageFor(db: SupabaseClient, ids: string[]): Promise<Record<string, Coverage>> {
  if (!ids.length) return {};
  const out: Record<string, Coverage> = Object.fromEntries(ids.map((i) => [i, { items: [], receipt: null, last: null, events: [] }]));
  const parts: string[][] = []; for (let i = 0; i < ids.length; i += 100) parts.push(ids.slice(i, i + 100)); // keeps each request's address short
  await Promise.all(parts.map(async (p) => {
    const [b, c, e] = await Promise.all([db.from("brief_items").select("placement_id,code,kind,text,required").in("placement_id", p).order("code"),
      db.from("coverage_checks").select("id,placement_id,snapshot_id,trigger,receipt,outcome,created_at").in("placement_id", p).order("created_at", { ascending: false }).limit(1000),
      db.from("guarantee_events").select("id,placement_id,type,signal,details,created_at").in("placement_id", p).order("created_at", { ascending: false }).limit(1000)]);
    if (b.error || c.error || e.error) throw new Error("coverage");
    for (const x of b.data) out[x.placement_id]!.items.push(x as BriefItem);
    for (const x of c.data as Check[]) { const o = out[x.placement_id]!; o.last ??= x; if (x.receipt && x.trigger !== "watchdog") o.receipt ??= x; }
    for (const x of e.data as GEvent[]) out[x.placement_id]!.events.push(x);
  }));
  return out;
}
/** The newest successful look at the article, for "checked 3 hours ago". */
export const lastLook = (c: Coverage) => c.events.find((e) => ["started", "check_ok", "edited", "restored"].includes(e.type))?.created_at ?? null;
