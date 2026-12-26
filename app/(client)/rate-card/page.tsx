import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RateCard } from "@/components/rate-card";
import { getPublicRules } from "@/lib/rules/public";
import { getClient } from "@/lib/session";
import type { Publication, Quote, Voucher } from "@/lib/types";
export const metadata: Metadata = { title: "Rate card" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { client, db } = await getClient(); const now = new Date().toISOString();
  const [q, t, rules, pubs, prices, saved, vouchers, offers] = await Promise.all([searchParams, getTranslations("rate"), getPublicRules(), db.from("publications").select("*").eq("active", true).order("list_price_fils", { ascending: false }), db.rpc("rate_card_prices", { p_client_id: client.id }), db.from("shortlist").select("publication_id").eq("client_id", client.id), db.from("vouchers").select("*").eq("client_id", client.id).eq("status", "available"), db.from("offers").select("*").eq("active", true).lte("starts_at", now).gt("ends_at", now).order("ends_at")]);
  if (pubs.error || prices.error || saved.error || vouchers.error || offers.error) throw new Error("rate-card");
  const map = Object.fromEntries((prices.data as { publication_id: string; quote: Quote }[]).map((p) => [p.publication_id, p.quote]));
  return <main className="grid gap-6"><div className="grid gap-1"><h1 className="text-4xl font-medium tracking-tight md:text-5xl">{t("title")}</h1><p className="text-muted">{t("lead")}</p></div><RateCard key={`${q.open ?? ""}${q.angle ?? ""}`} pubs={(pubs.data as Publication[]).filter((p) => map[p.id])} prices={map} saved={saved.data.map((s) => s.publication_id)} vouchers={vouchers.data as Voucher[]} offers={offers.data} minTopup={rules.custom_min_fils} initial={q} /></main>;
}
