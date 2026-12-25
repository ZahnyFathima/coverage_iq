"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdmin } from "@/lib/admin";
import { failure, type Failure, type Result } from "@/lib/errors";
import { dispatchEmails } from "@/lib/notifications/email";
import { sendCardRefund } from "@/lib/topups";
import type { LiveQuote, Rules } from "@/lib/types";

const bad = (error: string): Failure => ({ ok: false, error });
const id = z.string().uuid(); const fils = z.number().int().min(0).max(1e12); const reason = z.string().trim().max(1000);
async function rpc<T = unknown>(fn: string, args: Record<string, unknown>, touch = true): Promise<Result<T>> {
  const { db } = await getAdmin(); const { data, error } = await db.rpc(fn, args);
  if (error) return failure(error);
  if (touch) { revalidatePath("/", "layout"); after(() => dispatchEmails()); }
  return { ok: true, data: data as T };
}
const S = z.enum(["pitching", "secured", "live"]);
export async function advance(p: { id: string; to: string; url?: string }) { const v = z.object({ id, to: S, url: z.string().trim().max(2000).optional() }).safeParse(p); return v.success ? rpc("advance_placement", { p_placement_id: v.data.id, p_to_status: v.data.to, p_live_url: v.data.url || null }) : bad("bad_input"); }
export async function cancelOrDecline(p: { id: string; reason: string; declined: boolean }) { const v = z.object({ id, reason, declined: z.boolean() }).safeParse(p); return v.success ? rpc("cancel_placement", { p_placement_id: v.data.id, p_reason: v.data.reason, p_declined: v.data.declined }) : bad("bad_input"); }
export async function refundPlacement(p: { id: string; reason: string }) { const v = z.object({ id, reason }).safeParse(p); return v.success ? rpc("refund_live_placement", { p_placement_id: v.data.id, p_reason: v.data.reason }) : bad("bad_input"); }
export async function lowerCost(p: { id: string; fils: number; reason: string }) { const v = z.object({ id, fils, reason }).safeParse(p); return v.success ? rpc("lower_placement_cost", { p_placement_id: v.data.id, p_charged_fils: v.data.fils, p_reason: v.data.reason }) : bad("invalid_amount"); }
export async function resolveCancellation(p: { id: string; approve: boolean; reason: string }) { const v = z.object({ id, approve: z.boolean(), reason }).safeParse(p); return v.success ? rpc("resolve_cancellation", { p_placement_id: v.data.id, p_approve: v.data.approve, p_reason: v.data.reason }) : bad("bad_input"); }
export async function adjust(p: { client: string; fils: number; direction: string; reason: string; expires: string; key: string }) {
  const v = z.object({ client: id, fils: fils.min(1), direction: z.enum(["credit", "debit"]), reason, expires: z.string().regex(/^(\d{4}-\d\d-\d\d)?$/), key: id }).safeParse(p); if (!v.success) return bad("invalid_amount");
  return rpc("manual_adjustment", { p_client_id: v.data.client, p_amount_fils: v.data.fils, p_direction: v.data.direction, p_reason: v.data.reason, p_expires_at: v.data.direction === "credit" && v.data.expires ? `${v.data.expires}T12:00:00+04:00` : null, p_idem_key: v.data.key });
}
export type RefundTerms = { allowed: boolean; why: string | null; days: number; paid_credit: number; clawback: number; bonus_used: number; cash: number; vat: number };
export async function previewTopupRefund(topup: string) { return rpc<RefundTerms>("topup_refund_preview", { p_topup_id: id.parse(topup) }, false); }
export async function refundTopup(p: { id: string; reason: string }): Promise<Result<"sent" | "no_card" | "failed">> {
  const v = z.object({ id, reason }).safeParse(p); if (!v.success) return bad("bad_input");
  const r = await rpc("refund_topup", { p_topup_id: v.data.id, p_reason: v.data.reason }); return r.ok ? { ok: true, data: await sendCardRefund(v.data.id) } : r;
}
export async function retryCardRefund(topup: string): Promise<Result<"sent" | "no_card" | "failed">> { await getAdmin(); const r = await sendCardRefund(id.parse(topup)); revalidatePath("/admin/refunds"); return { ok: true, data: r }; }

export async function quoteFor(client: string, publication: string) { return rpc<LiveQuote>("quote_placement", { p_client_id: id.parse(client), p_publication_id: id.parse(publication) }, false); }
export async function logPlacement(p: { client: string; publication: string; fils: number; status: string; url: string; brief: string; key: string }) {
  const v = z.object({ client: id, publication: id, fils, status: z.enum(["secured", "live"]), url: z.string().trim().max(2000), brief: z.string().max(4000), key: id }).safeParse(p); if (!v.success) return bad("bad_input");
  const d = v.data; return rpc("log_placement", { p_client_id: d.client, p_publication_id: d.publication, p_charged_fils: d.fils, p_status: d.status, p_live_url: d.url || null, p_brief: d.brief, p_idem_key: d.key });
}
export async function saveAwaiting(p: { client: string; publication: string; brief: string }) { const v = z.object({ client: id, publication: id, brief: z.string().max(4000) }).safeParse(p); return v.success ? rpc("save_awaiting_funds", { p_client_id: v.data.client, p_publication_id: v.data.publication, p_brief: v.data.brief }) : bad("bad_input"); }
export async function updateCoverage(f: FormData): Promise<Result> {
  const v = z.object({ id, url: z.string().trim().max(2000), reach: z.string().trim().regex(/^\d{0,12}$/) }).safeParse({ id: f.get("id"), url: f.get("url"), reach: String(f.get("reach") ?? "").replace(/,/g, "") }); if (!v.success) return bad("bad_input");
  const { db } = await getAdmin(); let shot: string | null = null; const file = f.get("screenshot");
  if (file instanceof File && file.size) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5242880) return bad("upload");
    const path = `${v.data.id}/${crypto.randomUUID()}.${file.type.split("/")[1]}`; const up = await db.storage.from("screenshots").upload(path, file, { contentType: file.type }); if (up.error) return bad("upload");
    shot = db.storage.from("screenshots").getPublicUrl(path).data.publicUrl;
  }
  const r = await rpc("update_coverage", { p_placement_id: v.data.id, p_live_url: v.data.url, p_screenshot_url: shot, p_reach: v.data.reach ? Number(v.data.reach) : null }); return r.ok ? { ok: true, data: undefined } : r;
}
export async function setLead(client: string, lead: string) { return rpc("set_account_lead", { p_client_id: id.parse(client), p_lead: lead ? id.parse(lead) : null }); }

const arr = z.array(z.string().max(40)).max(20);
const pub = z.object({ id: id.optional(), name: z.string().trim().min(1).max(120), name_ar: z.string().trim().min(1).max(120), tier: z.enum(["tier1", "business", "digital"]), sectors: arr.min(1), markets: arr.min(1), languages: arr.min(1), list_price_fils: fils.min(100), turnaround_days_min: z.number().int().min(1).max(365), turnaround_days_max: z.number().int().min(1).max(365), audience_monthly: z.number().int().min(0).nullable(), audience_note: z.string().max(200).nullable(), logo_url: z.string().max(500).nullable(), active: z.boolean() }).refine((x) => x.turnaround_days_max >= x.turnaround_days_min);
export async function savePublication(p: unknown) { const v = pub.safeParse(p); return v.success ? rpc("upsert_publication", { p: v.data }) : bad("bad_input"); }
const date = z.string().datetime({ offset: true });
const promo = z.object({ id: id.optional(), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/), kind: z.enum(["placement_pct", "topup_bonus_pct"]), value_bp: z.number().int().min(1).max(10000), starts_at: date.nullable(), ends_at: date.nullable(), max_uses: z.number().int().min(1).nullable(), allowed_tiers: arr, allowed_pub_tiers: arr, allowed_packages: arr, active: z.boolean() });
export async function savePromo(p: unknown) { const v = promo.safeParse(p); return v.success ? rpc("upsert_promo", { p: v.data }) : bad("bad_input"); }
const offer = z.object({ id: id.optional(), title: z.string().trim().min(1).max(200), title_ar: z.string().trim().min(1).max(200), pub_tier: z.enum(["tier1", "business", "digital"]).nullable(), language: z.enum(["en", "ar"]).nullable(), value_bp: z.number().int().min(1).max(10000), starts_at: date, ends_at: date, active: z.boolean() });
export async function saveOffer(p: unknown) { const v = offer.safeParse(p); if (!v.success) return bad("bad_input"); return Date.parse(v.data.ends_at) > Date.parse(v.data.starts_at) ? rpc("upsert_offer", { p: v.data }) : bad("bad_dates"); }

export async function saveRules(data: Rules, base: number, note: string) { return rpc<number>("save_rules", { p_data: data, p_base_version: z.number().int().parse(base), p_note: String(note).slice(0, 500) || null }); }
export async function rollbackRules(version: number) { return rpc<number>("rollback_rules", { p_version: z.number().int().parse(version) }); }
export type Margin = { max_bonus_bp: number; cap_bp: number; ceiling_bp: number; effective_bp: number; ok: boolean };
export async function checkMargin(data: Rules) { return rpc<Margin>("margin_check", { p_data: data }, false); }
