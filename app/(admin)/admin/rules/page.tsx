import type { Metadata } from "next";
import { Promos } from "@/components/admin/promos";
import { RulesEditor } from "@/components/admin/rules-editor";
import { getAdmin } from "@/lib/admin";
export const metadata: Metadata = { title: "Rules" };
export default async function Page() {
  const { db, f, owner } = await getAdmin(); const [r, p, o] = await Promise.all([db.from("rules").select("*,profiles(full_name)").order("version", { ascending: false }).limit(50), db.from("promo_codes").select("*").order("created_at"), db.from("offers").select("*").order("ends_at", { ascending: false })]); if (r.error || p.error || o.error) throw new Error("rules"); const cur = r.data.find((x) => x.is_current)!;
  return <div className="grid gap-6"><div><h1 className="text-4xl font-medium tracking-tight md:text-5xl">Rules</h1><p className="mt-1 text-muted">You&apos;re editing version {cur.version}. Nothing changes until you review and save.</p></div><Promos promos={p.data} offers={o.data} /><RulesEditor key={cur.version} rules={cur.data} version={cur.version} owner={owner} versions={r.data.map((x) => ({ version: x.version, note: x.note, is_current: x.is_current, created_at: f.time(x.created_at), by: x.profiles?.full_name ?? "System" }))} /></div>;
}
