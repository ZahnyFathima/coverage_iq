"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations("errors");
  return <main className="mx-auto grid min-h-dvh max-w-md place-content-center p-4"><div className="card grid gap-4"><h1 className="text-xl font-semibold">{t("pageTitle")}</h1><p className="text-muted">{t("unknown")}</p><Button onClick={reset}>{t("retry")}</Button></div></main>;
}
