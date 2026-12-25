"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/bits";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { checkPromo, type PromoInfo } from "@/lib/actions/client";
export function PromoCheck() {
  const t = useTranslations(); const f = useFormat(); const [v, setV] = useState(""); const [r, setR] = useState<PromoInfo | null>(null); const [e, setE] = useState<string>(); const [busy, start] = useTransition();
  const submit = (ev: React.FormEvent) => { ev.preventDefault(); setR(null); setE(undefined); start(async () => { try { const x = await checkPromo(v); if (x.ok) setR(x.data); else setE(x.error); } catch { setE("network"); } }); };
  return <form onSubmit={submit} className="mt-4 grid gap-3"><div className="flex items-end gap-2"><Field className="flex-1" label={t("rewards.code")} value={v} onChange={(x) => setV(x.target.value.toUpperCase())} dir="ltr" required maxLength={30} /><Button disabled={busy}>{t("rewards.check")}</Button></div>{e && <Alert>{t(`errors.${e}`)}</Alert>}
    {r && <Alert tone="ok">{t(r.kind === "placement_pct" ? "rewards.codePlacement" : "rewards.codeTopup", { code: r.code, pct: f.pct(r.value_bp) })}{r.pub_tiers.length > 0 && ` ${t("rewards.onlyFor", { list: r.pub_tiers.map((x) => t(`pubTier.${x}`)).join(", ") })}`}{r.packages.length > 0 && ` ${t("rewards.onlyFor", { list: r.packages.map((x) => t(`package.${x}`)).join(", ") })}`}{r.ends_at && ` ${t("rewards.until", { date: f.date(r.ends_at) })}`}</Alert>}</form>;
}
