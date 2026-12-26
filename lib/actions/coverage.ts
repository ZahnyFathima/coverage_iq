"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdmin } from "@/lib/admin";
import { failure, type Failure, type Result } from "@/lib/errors";
import { dispatchEmails } from "@/lib/notifications/email";
import { supabaseServer } from "@/lib/supabase/server";
import { brandNames, findName, findQuote } from "@/lib/verification/text";
import type { Receipt } from "@/lib/verification/decide";
import { kick } from "@/lib/verification/kick";
import { runWatchdog } from "@/lib/verification/run";

const bad = (error: string): Failure => ({ ok: false, error });
const id = z.string().uuid(); const text = z.string().trim();
async function rpc(fn: string, args: Record<string, unknown>): Promise<Result> {
  const { db } = await getAdmin(); const { error } = await db.rpc(fn, args); if (error) return failure(error);
  revalidatePath("/", "layout"); after(() => dispatchEmails()); return { ok: true, data: undefined };
}
/** Same, then reads the article straight away. */
async function thenCheck(placement: string, fn: string, args: Record<string, unknown>) { const r = await rpc(fn, args); if (r.ok) kick(placement); return r; }

const items = z.array(z.object({ kind: z.enum(["key_message", "spokesperson", "product", "link", "language"]), text: text.max(500) })).max(7);
export async function editBrief(p: { id: string; items: { kind: string; text: string }[] }) { const v = z.object({ id, items }).safeParse(p); return v.success ? rpc("edit_brief", { p_placement_id: v.data.id, p_items: v.data.items }) : bad("invalid_brief"); }
export async function markPublished(p: { id: string; url: string }) { const v = z.object({ id, url: text.max(2000) }).safeParse(p); return v.success ? thenCheck(v.data.id, "mark_published", { p_placement_id: v.data.id, p_url: v.data.url }) : bad("live_url_required"); }
export async function supplyArticle(p: { id: string; text: string }) { const v = z.object({ id, text: text.max(200_000) }).safeParse(p); return v.success ? thenCheck(v.data.id, "supply_article", { p_placement_id: v.data.id, p_text: v.data.text }) : bad("article_too_short"); }
export async function verifyNow(placement: string) { return thenCheck(id.parse(placement), "verify_now", { p_placement_id: placement }); }
export async function resolveReview(p: { id: string; action: string; partial: number | null; reason: string }) {
  const v = z.object({ id, action: z.enum(["accept", "accept_partial", "request_fix", "cancel"]), partial: z.number().int().positive().max(1e12).nullable(), reason: text.max(1000) }).safeParse(p); if (!v.success) return bad("invalid_amount");
  return rpc("resolve_review", { p_placement_id: v.data.id, p_action: v.data.action, p_partial_fils: v.data.partial, p_reason: v.data.reason });
}
export async function markRestored(p: { id: string; url: string }) { const v = z.object({ id, url: text.max(2000) }).safeParse(p); return v.success ? thenCheck(v.data.id, "mark_restored", { p_placement_id: v.data.id, p_new_url: v.data.url || null }) : bad("live_url_required"); }
export async function checkNow(placement: string) { return thenCheck(id.parse(placement), "check_now", { p_placement_id: placement }); }
/** Demo articles only. The refund itself still comes from the normal deadline run. */
export async function expireNow(placement: string): Promise<Result> {
  const r = await rpc("expire_deadline_now", { p_placement_id: id.parse(placement) }); if (!r.ok) return r;
  try { await runWatchdog(); } catch (e) { console.error(e); return bad("unknown"); }
  revalidatePath("/", "layout"); return r;
}
export async function setDemoArticle(p: { id: string; published: boolean }) { const v = z.object({ id, published: z.boolean() }).safeParse(p); return v.success ? rpc("set_demo_article", { p_id: v.data.id, p_published: v.data.published }) : bad("bad_input"); }
export async function answerSupport(p: { id: string; reply: string }) { const v = z.object({ id, reply: text.min(2).max(4000) }).safeParse(p); return v.success ? rpc("answer_support", { p_id: v.data.id, p_reply: v.data.reply }) : bad("bad_input"); }

/** Client side: a message to the account lead, with the conversation attached by the database. */
export async function askLead(p: { body: string; conversation: string | null }): Promise<Result> {
  const v = z.object({ body: text.min(1).max(4000), conversation: id.nullable() }).safeParse(p); if (!v.success) return bad("bad_input");
  const { error } = await (await supabaseServer()).rpc("ask_account_lead", { p_body: v.data.body, p_conversation_id: v.data.conversation }); return error ? failure(error) : { ok: true, data: undefined };
}

export type Snapshot = { title: string; url: string; at: string; manual: boolean; parts: { s: string; hit: boolean }[] };
/** The stored article with the receipt's evidence marked. Read as the signed-in person, so clients only open their own. */
export async function openSnapshot(snapshot: string): Promise<Result<Snapshot>> {
  if (!id.safeParse(snapshot).success) return bad("not_found"); const db = await supabaseServer();
  const [s, k] = await Promise.all([db.from("article_snapshots").select("title,text,url,final_url,fetched_at,source,clients(brand_name,brand_name_ar,brand_aliases)").eq("id", snapshot).maybeSingle(), db.from("coverage_checks").select("receipt").eq("snapshot_id", snapshot).not("receipt", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle()]);
  if (s.error || !s.data) return bad("not_found");
  const body: string = s.data.text; const r = k.data?.receipt as Receipt | undefined; const marks: [number, number][] = [];
  for (const q of [...(r?.items ?? []).filter((i) => i.by === "ai").map((i) => i.evidence), r?.sentiment?.quote]) { const m = q && findQuote(body, q); if (m) marks.push(m); }
  for (const n of brandNames(s.data.clients as never)) { const m = findName(body, n); if (m) marks.push(m); }
  marks.sort((a, b) => a[0] - b[0]); const parts: Snapshot["parts"] = []; let at = 0;
  for (const [a, b] of marks) { if (b <= at) continue; if (a > at) parts.push({ s: body.slice(at, a), hit: false }); parts.push({ s: body.slice(Math.max(a, at), b), hit: true }); at = b; }
  if (at < body.length) parts.push({ s: body.slice(at), hit: false });
  return { ok: true, data: { title: s.data.title ?? "", url: s.data.final_url ?? s.data.url, at: s.data.fetched_at, manual: s.data.source === "manual", parts } };
}
