import type { Metadata } from "next";
import { SupportCard, type SupportRow } from "@/components/admin/coverage";
import { Empty } from "@/components/bits";
import { getAdmin } from "@/lib/admin";
export const metadata: Metadata = { title: "Support" };
export default async function Page() {
  const { db } = await getAdmin(); const { data, error } = await db.from("support_messages").select("id,body,status,reply,created_at,answered_at,transcript,clients(brand_name),author:profiles!support_messages_user_id_fkey(full_name,email)").order("status", { ascending: false }).order("created_at", { ascending: false }).limit(100); if (error) { console.error(error); throw new Error("support"); }
  return <div className="grid gap-6"><div><h1 className="text-4xl font-medium tracking-tight md:text-5xl">Support</h1><p className="mt-1 text-muted">Questions clients passed on from the assistant.</p></div>{data.length === 0 ? <Empty text="No messages yet." /> : <ul className="grid items-start gap-5 lg:grid-cols-2">{(data as unknown as SupportRow[]).map((m) => <SupportCard key={m.id} m={m} />)}</ul>}</div>;
}
