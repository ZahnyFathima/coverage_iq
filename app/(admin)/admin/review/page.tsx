import type { Metadata } from "next";
import { ReviewCard } from "@/components/admin/coverage";
import type { AdminPlacement } from "@/components/admin/placements";
import { Empty } from "@/components/bits";
import { AutoRefresh } from "@/components/coverage";
import { getAdmin } from "@/lib/admin";
import { coverageFor, NONE } from "@/lib/coverage";
import { nudgeJobs } from "@/lib/verification/kick";
export const metadata: Metadata = { title: "Review queue" }; export const maxDuration = 60;
export default async function Page() {
  const { db } = await getAdmin(); const { data, error } = await db.from("placements").select("*,publications(name,name_ar,tier),clients(brand_name,tier,tier_progress_fils)").in("status", ["needs_review", "verifying"]).order("published_at"); if (error) throw new Error("review");
  const list = (data as unknown as AdminPlacement[]).sort((a, b) => Number(a.status === "verifying") - Number(b.status === "verifying")); const c = await coverageFor(db, list.map((p) => p.id)); const waiting = list.some((p) => p.status === "verifying"); if (waiting) nudgeJobs();
  return <div className="grid gap-6"><AutoRefresh on={waiting} /><div><h1 className="text-4xl font-medium tracking-tight md:text-5xl">Review queue</h1><p className="mt-1 text-muted">Articles that didn&apos;t pass on their own. Nothing is deducted until you decide.</p></div>{list.length === 0 ? <Empty text="Nothing needs a decision right now." /> : <ul className="grid gap-5">{list.map((p) => <ReviewCard key={p.id} p={p} c={c[p.id] ?? NONE} />)}</ul>}</div>;
}
