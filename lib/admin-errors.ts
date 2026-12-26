import { formatAED, formatPct } from "@/lib/money";
import type { Failure } from "@/lib/errors";
const TEXT: Record<string, string> = {
  forbidden: "Your account can't do that.", network: "We couldn't reach the server. Check your connection and try again.", unknown: "Something went wrong. Nothing was changed. Please try again.", not_found: "We couldn't find that.",
  reason_required: "Add a reason of at least 10 characters.", publication_unavailable: "That publication isn't active.", wrong_status: "This placement has already moved on. Refresh the page.", invalid_amount: "Enter an amount in AED, like 2,500.", live_url_required: "Add the full link to the live story, starting with https://.",
  topup_not_refundable: "Only paid top-ups can be refunded.", topup_already_spent: "Credit from this top-up has already paid for a live placement, so it can't be refunded. Cancel that placement first if it was pulled.", credit_on_hold: "Some of this credit is reserved. Cancel the open placements first.", nothing_to_refund: "There's no paid credit left to refund on this top-up.",
  funds_already_cover: "This client already has enough credit. Log it as secured or live instead.", expiry_in_past: "Choose an expiry date in the future.", owner_only: "Only the owner can change the margin ceiling.", duplicate_name: "There's already a publication with that name.", duplicate_code: "That code already exists.", use_refund: "This placement is live. Use the refund action.", bad_input: "Check the form. Something is missing or isn't a number.", bad_dates: "The end must be after the start.", use_publish: "Coverage goes live through “Mark published” now, so the article is checked first.", use_guarantee: "The guarantee handles this refund.", feature_off: "This is switched off in Rules.", invalid_brief: "Check the brief. The link must start with https:// and the language must be one this publication prints in.", article_too_short: "Paste the full article. That text is too short to check.", not_verified: "This article hasn't passed its checks.", not_due: "The restore deadline hasn't passed yet.", demo_only: "This only works on the demo articles, never on real coverage.", too_many: "Too many requests. Wait a little, then try again.", refund_ceiling: "That's more than was charged.",
  upload: "We couldn't upload that image. Use a PNG, JPG or WebP under 5 MB.",
};
export function adminError(e: Failure): string {
  const d = e.detail ?? {}; const n = (k: string) => Number(d[k] ?? 0);
  switch (e.error) {
    case "insufficient_funds": return `The client is ${formatAED(n("shortfall"))} short. They have ${formatAED(n("available"))} available.`;
    case "cannot_raise_price": return `The price can only go down from ${formatAED(n("max"))}. For a higher price, cancel and ask the client to request again.`;
    case "partial_too_high": return `Partial credit can be at most ${formatAED(n("max"))}, half of the charge. For more, cancel the placement.`;
    case "topup_refund_window": return `Top-ups can only be refunded within ${n("days")} days.`;
    case "margin_guardrail": return `Not saved. A ${formatPct(n("max_bonus_bp"))} maximum bonus with a ${formatPct(n("cap_bp"))} discount cap means a client could get ${formatPct(n("effective_bp"))} off in total. The ceiling is ${formatPct(n("ceiling_bp"))}. Lower a bonus, a top-up code or the cap.`;
    case "rules_changed": return `Someone saved version ${d.current} while you were editing. Refresh to start from the latest rules.`;
    case "invalid_rules": return `Check the ${String(d.field ?? "rules").replace(/_/g, " ")} section. Something is missing, out of range or out of order.`;
    default: return TEXT[e.error] ?? TEXT.unknown!;
  }
}
