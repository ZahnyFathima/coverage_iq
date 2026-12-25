"use client";
import { useTransition } from "react";
import { useLocale } from "next-intl";
import { setLocale } from "@/lib/i18n/actions";
export function LanguageToggle() {
  const locale = useLocale(); const [busy, start] = useTransition();
  const next = locale === "ar" ? "en" : "ar";
  return <button type="button" lang={next} disabled={busy} onClick={() => start(() => setLocale(next))} className="min-h-11 rounded-full px-4 text-sm font-medium hover:bg-black/5">{next === "ar" ? "العربية" : "English"}</button>;
}
