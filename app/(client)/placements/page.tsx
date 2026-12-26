import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Empty } from "@/components/bits";
import { AutoRefresh } from "@/components/coverage";
import { PlacementCard } from "@/components/placement-card";
import { coverageFor } from "@/lib/coverage";
import { getFormat } from "@/lib/server-format";
import { getClient } from "@/lib/session";
import type { Placement } from "@/lib/types";
import { nudgeJobs } from "@/lib/verification/kick";
export const metadata: Metadata = { title: "Placements" }; export const maxDuration = 60;
export default async function Page() {
  const { client, db } = await getClient();
  const [t, f, list, lead] = await Promise.all([getTranslations(), getFormat(), db.from("placements").select("*,publications(name,name_ar,tier)").eq("client_id", client.id).order("created_at", { ascending: false }), db.rpc("account_lead", { p_client_id: client.id })]);
  if (list.error) throw new Error("placements"); const all = list.data as Placement[]; const cov = await coverageFor(db, all.map((p) => p.id)); const waiting = all.some((p) => p.status === "verifying"); if (waiting) nudgeJobs(); const closed = all.filter((p) => p.status === "cancelled" || p.status === "declined");
  return <main className="grid gap-8"><AutoRefresh on={waiting} /><div className="grid gap-1"><h1 className="text-4xl font-medium tracking-tight md:text-5xl">{t("placements.title")}</h1><p className="text-muted">{t("placements.lead")}</p></div>
    {all.length === 0 && <Empty text={t("placements.empty")} action={t("placements.openRate")} href="/rate-card" />}
    {(["awaiting_funds", "requested", "pitching", "secured", "verifying", "needs_review", "live"] as const).map((s) => { const x = all.filter((p) => p.status === s); return x.length > 0 && <section key={s} className="grid gap-4"><h2 className="flex items-center gap-2 text-lg font-semibold">{t(`status.${s}`)} <span className="chip">{f.int(x.length)}</span></h2><ul className="grid items-start gap-5 lg:grid-cols-2">{x.map((p) => <PlacementCard key={p.id} p={p} lead={lead.data} c={cov[p.id]} />)}</ul></section>; })}
    {closed.length > 0 && <details><summary className="cursor-pointer py-2 text-lg font-semibold">{t("placements.closed", { n: f.int(closed.length) })}</summary><ul className="mt-4 grid items-start gap-5 lg:grid-cols-2">{closed.map((p) => <PlacementCard key={p.id} p={p} lead={null} c={cov[p.id]} />)}</ul></details>}</main>;
}
