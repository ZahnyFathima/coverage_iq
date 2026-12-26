/** Database error codes that have their own wording in messages/*.json under "errors". Anything else gets the general message. */
const KNOWN = new Set(["forbidden","not_found","reason_required","insufficient_funds","publication_unavailable","voucher_unavailable","voucher_wrong_tier","voucher_too_small","promo_not_found","promo_topup_only","promo_placement_only","promo_expired","promo_used_up","promo_tier","promo_publication","promo_package","below_minimum","above_maximum","wrong_status","cannot_raise_price","invalid_amount","live_url_required","cancel_needs_approval","use_refund","topup_not_refundable","topup_refund_window","topup_already_spent","credit_on_hold","nothing_to_refund","funds_already_cover","expiry_in_past","rules_changed","invalid_rules","owner_only","margin_guardrail","duplicate_name","duplicate_code","use_publish","use_guarantee","feature_off","invalid_brief","article_too_short","partial_too_high","not_verified","not_due","demo_only","too_many","bad_input","refund_ceiling"]);
export type Failure = { ok: false; error: string; detail?: Record<string, number | string> };
export type Result<T = undefined> = { ok: true; data: T } | Failure;

export function failure(e: { message?: string; details?: string | null } | null | undefined): Failure {
  const code = e?.message ?? "";
  if (/fetch failed|network|ECONN/i.test(code)) return { ok: false, error: "network" };
  if (!KNOWN.has(code)) { console.error("Unexpected error:", e); return { ok: false, error: "unknown" }; }
  let detail; try { detail = JSON.parse(e?.details ?? "{}"); } catch { /* no detail */ }
  return { ok: false, error: code, detail };
}
