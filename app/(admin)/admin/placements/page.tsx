import type { Metadata } from "next";
import Link from "next/link";
import { LogPlacement, PlacementRow, type AdminPlacement } from "@/components/admin/placements";
import { Empty } from "@/components/bits";
import { AutoRefresh } from "@/components/coverage";
import { getAdmin } from "@/lib/admin";
import { coverageFor } from "@/lib/coverage";
import { getPublicRules } from "@/lib/rules/public";
import { cn } from "@/lib/utils";
import { nudgeJobs } from "@/lib/verification/kick";
import en from "@/messages/en.json";
export const metadata: Metadata = { title: "Placements" }; export const maxDuration = 60;
export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; log?: string }> }) {
  const [q, { db }, rules] = await Promise.all([searchParams, getAdmin(), getPublicRules()]);
  const [pl, cl, pu] = await Promise.all([db.from("placements").select("*,publications(name,name_ar,tier,languages),clients(brand_name,tier,tier_progress_fils)").order("created_at", { ascending: false }).limit(500), db.from("clients").select("id,brand_name").order("brand_name"), db.from("publications").select("id,name").eq("active", true).order("name")]); if (pl.error || cl.error || pu.error) throw new Error("placements");
  const rank: Record<string, number> = { gold: 1, platinum: 1 }; // priority pitching
  const all = (pl.data as unknown as AdminPlacement[]).sort((a, b) => Number(!!b.cancellation_requested_at) - Number(!!a.cancellation_requested_at) || (a.status === "requested" && b.status === "requested" ? (rank[b.clients.tier] ?? 0) - (rank[a.clients.tier] ?? 0) : 0)); const active = ["awaiting_funds", "requested", "pitching", "secured", "verifying", "needs_review"]; const cur = q.status ?? "open"; const list = all.filter((p) => cur === "open" ? active.includes(p.status) : p.status === cur); const cov = await coverageFor(db, list.map((p) => p.id)); const waiting = list.some((p) => p.status === "verifying"); if (waiting) nudgeJobs(); const checks = rules.features.coverage_match;
  return <div className="grid gap-6"><div className="flex flex-wrap items-center gap-3"><h1 className="me-auto title text-4xl md:text-5xl">Placements</h1><AutoRefresh on={waiting} /><LogPlacement key={q.log} checks={checks} clients={cl.data.map((c) => [c.id, c.brand_name])} pubs={pu.data.map((p) => [p.id, p.name])} initial={q.log} /></div><nav aria-label="Status" className="-mx-1 flex gap-1 overflow-x-auto p-1">{[["open", "In progress"], ...Object.entries(en.status)].map(([k, l]) => <Link key={k} href={`/admin/placements?status=${k}`} className={cn("flex min-h-11 items-center gap-2 rounded-full px-4 whitespace-nowrap", cur === k ? "bg-surface-ink text-white" : "bg-surface", k !== "open" && cur !== k && !all.some((p) => p.status === k) && "text-muted opacity-60")}>{l} <span className="num text-xs">{all.filter((p) => k === "open" ? active.includes(p.status) : p.status === k).length}</span></Link>)}</nav>
    {list.length === 0 ? <Empty text="Nothing here right now." /> : <ul className="grid items-start gap-5 lg:grid-cols-2">{list.map((p) => <PlacementRow key={p.id} p={p} checks={checks} c={cov[p.id]} languages={(p.publications as unknown as { languages: string[] }).languages} thresholds={rules.tiers.map((t) => [en.tiers[t.key], t.threshold_fils])} />)}</ul>}</div>;
}
