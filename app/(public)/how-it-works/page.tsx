import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PublicHeader } from "@/components/public-header";
import { makeFormat } from "@/lib/format";
import { howTopics, howValues } from "@/lib/how";
import { getPublicRules } from "@/lib/rules/public";
export const metadata: Metadata = { title: "How your wallet works" };
export default async function Page() {
  const [t, tt, l, r] = await Promise.all([getTranslations("how"), getTranslations("tiers"), getLocale(), getPublicRules()]); const f = makeFormat(l as "en", "latin"); const v = howValues(r, f, tt);
  return <div className="mx-auto min-h-dvh max-w-3xl px-4 py-6"><PublicHeader /><main className="grid gap-5 py-12"><div className="mb-3 grid gap-2"><h1 className="text-4xl font-medium tracking-tight md:text-5xl">{t("title")}</h1><p className="text-base text-muted">{t("lead")}</p></div>{howTopics(r).map((k) => <section key={k} className="card grid gap-2"><h2 className="font-semibold">{t(`${k}.t`)}</h2><p className="text-[15px] leading-relaxed text-muted">{t(`${k}.b`, v)}</p></section>)}</main></div>;
}
