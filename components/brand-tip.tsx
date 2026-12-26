"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
/** Shown once to brands that joined before articles were checked. */
export function BrandTip() {
  const t = useTranslations("wallet.brandTip"); const [gone, setGone] = useState(false); if (gone) return null;
  const hide = () => { document.cookie = "brandtip=1; path=/; max-age=31536000; samesite=lax"; setGone(true); };
  return <section className="card flex flex-wrap items-center gap-4"><div className="min-w-60 flex-1"><h2 className="font-semibold">{t("title")}</h2><p className="mt-1 leading-relaxed text-muted">{t("body")}</p></div><div className="flex gap-2"><Button asChild onClick={hide}><Link href="/settings#press">{t("add")}</Link></Button><Button variant="ghost" onClick={hide}>{t("later")}</Button></div></section>;
}
