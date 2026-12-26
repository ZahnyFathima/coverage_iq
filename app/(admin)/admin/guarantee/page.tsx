import type { Metadata } from "next";
import { CheckNow, DemoToggle, IssueCard } from "@/components/admin/coverage";
import type { AdminPlacement } from "@/components/admin/placements";
import { Empty } from "@/components/bits";
import { AutoRefresh, History, Shield } from "@/components/coverage";
import { getAdmin } from "@/lib/admin";
import { coverageFor, NONE } from "@/lib/coverage";
import { nudgeJobs } from "@/lib/verification/kick";
export const metadata: Metadata = { title: "Guarantee" }; export const maxDuration = 60;
export default async function Page() {
  const { db } = await getAdmin(); const [pl, demo, jobs] = await Promise.all([db.from("placements").select("*,publications(name,name_ar,tier),clients(brand_name,tier,tier_progress_fils)").in("guarantee_status", ["guaranteed", "restored", "issue_detected", "restoring"]).order("guarantee_until"), db.from("demo_articles").select("id,slug,title,language,published").order("language", { ascending: false }).order("created_at").order("slug"), db.from("jobs").select("id").eq("type", "watchdog").in("status", ["queued", "running"])]); if (pl.error || demo.error || jobs.error) throw new Error("guarantee");
  const all = pl.data as unknown as AdminPlacement[]; const c = await coverageFor(db, all.map((p) => p.id)); const open = all.filter((p) => p.issue_deadline).sort((a, b) => a.issue_deadline!.localeCompare(b.issue_deadline!)); const ok = all.filter((p) => !p.issue_deadline); if (jobs.data.length) nudgeJobs();
  return <div className="grid gap-8"><AutoRefresh on={jobs.data.length > 0} /><div><h1 className="text-4xl font-medium tracking-tight md:text-5xl">Guarantee</h1><p className="mt-1 text-muted">Verified articles are re-checked on a schedule. If one isn&apos;t restored by its deadline, the refund runs by itself.</p></div>
    <section className="grid gap-4"><h2 className="font-semibold">Open issues ({open.length})</h2>{open.length === 0 ? <Empty text="Every guaranteed article is live and matches its brief." /> : <ul className="grid gap-5">{open.map((p) => <IssueCard key={p.id} p={p} c={c[p.id] ?? NONE} now={Date.now()} />)}</ul>}</section>
    <section className="grid gap-4"><h2 className="font-semibold">Under guarantee ({ok.length})</h2>{ok.length === 0 ? <Empty text="Articles appear here once they're verified." /> : <ul className="card divide-y divide-line py-2">{ok.map((p) => <li key={p.id} className="grid gap-2 py-4"><div className="flex flex-wrap items-center gap-3"><div className="min-w-44 flex-1"><p className="font-medium">{p.publications.name}</p><p className="text-muted">{p.clients.brand_name}</p></div><Shield p={p} c={c[p.id] ?? NONE} /><CheckNow id={p.id} /></div><History events={c[p.id]?.events ?? []} /></li>)}</ul>}</section>
    <section className="card grid gap-2"><h2 className="font-semibold">Demo articles</h2><p className="leading-relaxed text-muted">These pages stand in for real coverage in the demo accounts. Take one down, run a check on its placement, and watch the guarantee respond.</p><ul className="divide-y divide-line">{demo.data.map((a) => <DemoToggle key={a.id} a={a} />)}</ul></section></div>;
}
