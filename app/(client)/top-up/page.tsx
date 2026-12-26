import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/bits";
import { TopupForm } from "@/components/topup-form";
import { parseAED } from "@/lib/money";
import { getPublicRules } from "@/lib/rules/public";
export const metadata: Metadata = { title: "Top up" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [q, rules, t] = await Promise.all([searchParams, getPublicRules(), getTranslations("topup")]);
  return <main className="grid gap-6"><div className="flex flex-wrap items-end gap-3"><div className="grid gap-1"><h1 className="text-4xl font-medium tracking-tight md:text-5xl">{t("title")}</h1><p className="text-muted">{t(q.welcome ? "welcome" : "lead")}</p></div>{q.welcome && <Link href="/wallet" className="link ms-auto py-3">{t("skip")}</Link>}</div>
    {q.cancelled && <Alert>{t("cancelled")}</Alert>}<TopupForm rules={rules} initialAmount={q.amount ? parseAED(q.amount) : null} paymentsOn={!!process.env.STRIPE_SECRET_KEY} /></main>;
}
