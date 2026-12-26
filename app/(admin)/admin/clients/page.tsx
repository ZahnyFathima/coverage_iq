import type { Metadata } from "next";
import Link from "next/link";
import { Table } from "@/components/admin/ui";
import { Empty, Money } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { inputStyle } from "@/components/ui/field";
import { getAdmin, type ClientRow } from "@/lib/admin";
import { TIERS } from "@/lib/types";
import en from "@/messages/en.json";
export const metadata: Metadata = { title: "Clients" };
const SORT: Record<string, [string, (a: ClientRow, b: ClientRow) => number]> = { name: ["Name", (a, b) => a.brand_name.localeCompare(b.brand_name)], available: ["Lowest available", (a, b) => a.available - b.available], total: ["Highest balance", (a, b) => b.total - a.total], expiry: ["Next expiry", (a, b) => (a.next_expiry ?? "9").localeCompare(b.next_expiry ?? "9")], recent: ["Newest", (a, b) => b.created_at.localeCompare(a.created_at)] };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [q, { db, f }] = await Promise.all([searchParams, getAdmin()]); const { data, error } = await db.rpc("admin_clients"); if (error) throw new Error("clients");
  const rows = (data as ClientRow[]).filter((c) => (!q.q || c.brand_name.toLowerCase().includes(q.q.toLowerCase())) && (!q.tier || c.tier === q.tier) && (!q.low || c.low_balance)).sort((SORT[q.sort ?? "name"] ?? SORT.name!)[1]);
  return <div className="grid gap-6"><h1 className="text-4xl font-medium tracking-tight md:text-5xl">Clients</h1><form className="card grid grid-cols-2 items-end gap-3 md:grid-cols-5"><input type="search" name="q" aria-label="Search clients" placeholder="Search by brand" defaultValue={q.q} className={inputStyle} /><select name="tier" aria-label="Tier" defaultValue={q.tier ?? ""} className={inputStyle}><option value="">All tiers</option>{TIERS.map((t) => <option key={t} value={t}>{en.tiers[t]}</option>)}</select><select name="sort" aria-label="Sort by" defaultValue={q.sort ?? "name"} className={inputStyle}>{Object.entries(SORT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select><label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="low" value="1" defaultChecked={!!q.low} className="size-4 accent-accent" />Low balance only</label><Button className="max-md:col-span-2">Apply</Button></form>
    {rows.length === 0 ? <Empty text="No clients match." action="Clear filters" href="/admin/clients" /> : <Table head={["Brand", "Tier", "Total", "Reserved", "Available", "Last top-up", "Next expiry"]}>{rows.map((c) => <tr key={c.id}><td><Link className="link" href={`/admin/clients/${c.id}`}>{c.brand_name}</Link>{c.low_balance && <span className="chip-accent ms-2">Low balance</span>}</td><td>{en.tiers[c.tier]}</td><td><Money fils={c.total} /></td><td><Money fils={c.reserved} /></td><td><Money fils={c.available} /></td><td>{c.last_topup ? f.date(c.last_topup) : "None yet"}</td><td>{c.next_expiry ? f.date(c.next_expiry) : "–"}</td></tr>)}</Table>}</div>;
}
