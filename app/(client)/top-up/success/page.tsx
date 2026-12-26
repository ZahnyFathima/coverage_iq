import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CountUp } from "@/components/bits";
import { ConfirmPoll } from "@/components/confirm-poll";
import { Button } from "@/components/ui/button";
import { getFormat } from "@/lib/server-format";
import { getClient } from "@/lib/session";
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams; const { db } = await getClient();
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: p } = await db.from("topups").select("*").eq("id", id).maybeSingle(); if (!p) notFound();
  const [t, f] = await Promise.all([getTranslations("topup"), getFormat()]);
  if (p.status === "pending") return <main><ConfirmPoll id={id} /></main>;
  if (p.status === "failed") return <main className="card mx-auto grid max-w-md justify-items-center gap-4 py-12 text-center"><h1 className="text-xl font-semibold">{t("failed")}</h1><p className="text-muted">{t("failedBody")}</p><Button asChild><Link href="/top-up">{t("tryAgain")}</Link></Button></main>;
  return <main className="card mx-auto grid max-w-md justify-items-center gap-5 py-12 text-center"><span className="size-24 rounded-full bg-gradient-to-br from-accent to-[#7CC0FF]" /><h1 className="text-xl font-semibold">{t("added")}</h1><p className="dot text-5xl"><CountUp fils={p.amount_fils + p.bonus_fils} /></p>
    <p className="text-muted">{p.bonus_fils > 0 ? t("addedBody", { bonus: f.money(p.bonus_fils), paid: f.money(p.amount_fils + p.vat_fils) }) : t("addedNoBonus", { paid: f.money(p.amount_fils + p.vat_fils) })}</p>
    <div className="flex flex-wrap justify-center gap-3"><Button asChild><Link href="/rate-card">{t("book")}</Link></Button><Button variant="soft" asChild><a href={`/api/invoices/${id}`}>{t("invoice")}</a></Button></div><Link href="/wallet" className="link">{t("toWallet")}</Link></main>;
}
