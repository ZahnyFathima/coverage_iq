import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Empty } from "@/components/bits";
import { AutoRefresh } from "@/components/coverage";
import { PlacementsView } from "@/components/placements-view";
import { coverageFor } from "@/lib/coverage";
import { getClient } from "@/lib/session";
import type { Placement } from "@/lib/types";
import { nudgeJobs } from "@/lib/verification/kick";
export const metadata: Metadata = { title: "Placements" }; export const maxDuration = 60;
export default async function Page() {
  const { client, db } = await getClient();
  const [t, list, lead] = await Promise.all([getTranslations(), db.from("placements").select("*,publications(name,name_ar,tier)").eq("client_id", client.id).order("created_at", { ascending: false }), db.rpc("account_lead", { p_client_id: client.id })]);
  if (list.error) throw new Error("placements"); const all = list.data as Placement[]; const cov = await coverageFor(db, all.map((p) => p.id)); const waiting = all.some((p) => p.status === "verifying"); if (waiting) nudgeJobs();
  return <main className="grid grid-cols-1 gap-8"><AutoRefresh on={waiting} /><div className="grid gap-1"><h1 className="title text-4xl md:text-5xl">{t("placements.title")}</h1><p className="text-muted">{t("placements.lead")}</p></div>
    {all.length === 0 && <Empty text={t("placements.empty")} action={t("placements.openRate")} href="/rate-card" />}
    {all.length > 0 && <PlacementsView all={all} cov={cov} lead={lead.data} />}</main>;
}
