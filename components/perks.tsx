"use client";
import { useTranslations } from "next-intl";
import { makeFormat } from "@/lib/format";
import type { TierRule } from "@/lib/types";
/** Built from the live rules, so an edit in the Rules Manager shows up here straight away. */
export function Perks({ tier, ar }: { tier: TierRule | null; ar: boolean }) {
  const t = useTranslations("perks"); const f = makeFormat(ar ? "ar" : "en", "latin");
  const list = tier ? [tier.discount_bp > 0 && t("discount", { pct: f.pct(tier.discount_bp) }), tier.digital_vouchers > 0 && t("digital", { n: tier.digital_vouchers, max: f.money(tier.digital_voucher_max_fils, true) }), tier.tier1_quarterly > 0 && t("tier1", { n: tier.tier1_quarterly }), tier.priority && t("priority"), tier.account_lead && t("lead")].filter(Boolean) : [t("standard")];
  return <ul className="grid gap-1.5 leading-relaxed">{list.map((x) => <li key={String(x)} className="flex gap-2"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />{x}</li>)}</ul>;
}
