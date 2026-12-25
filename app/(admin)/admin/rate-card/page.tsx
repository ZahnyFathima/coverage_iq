import type { Metadata } from "next";
import { Publications } from "@/components/admin/publications";
import { getAdmin } from "@/lib/admin";
export const metadata: Metadata = { title: "Rate card" };
export default async function Page() { const { db } = await getAdmin(); const { data, error } = await db.from("publications").select("*").order("active", { ascending: false }).order("tier", { ascending: false }).order("list_price_fils", { ascending: false }); if (error) throw new Error("rate-card"); return <div className="grid gap-6"><Publications pubs={data} /></div>; }
