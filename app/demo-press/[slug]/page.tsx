import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { paragraphs } from "@/lib/demo-press";
import { supabaseService } from "@/lib/supabase/server";
export const dynamic = "force-dynamic";
// Public by design, and it only ever reads published demo articles.
const find = cache(async (slug: string) => (/^[a-z0-9-]{3,120}$/.test(slug) ? (await supabaseService().from("demo_articles").select("title,body,language").eq("slug", slug).eq("published", true).maybeSingle()).data : null));
type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const a = await find((await params).slug); if (!a) notFound(); return { title: a.title, robots: { index: false, follow: false } }; }
export default async function Page({ params }: P) {
  const a = await find((await params).slug); if (!a) notFound(); const ar = a.language === "ar";
  return <div className="min-h-dvh bg-white"><aside className="border-b border-line bg-canvas px-4 py-3 text-center text-xs" lang="en" dir="ltr">Demo article for product testing — not a real publication</aside>
    <main className="mx-auto max-w-2xl px-5 py-12"><article lang={a.language} dir={ar ? "rtl" : "ltr"} className="grid gap-5 text-[17px] leading-[1.75]"><h1 className="text-3xl leading-tight font-semibold">{a.title}</h1>{paragraphs(a.body).map((p, i) => <p key={i}>{p.map((x, j) => typeof x === "string" ? x : <a key={j} href={x.href} rel="nofollow noopener noreferrer" className="underline underline-offset-4">{x.text}</a>)}</p>)}</article></main></div>;
}
