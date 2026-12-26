"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, inputStyle } from "@/components/ui/field";
import { SECTORS } from "@/lib/types";
import { createBrand } from "@/lib/auth-actions";
export type BrandValues = { brand_name: string; brand_name_ar: string | null; sector: string; market: string[]; trn: string | null; billing_address: string | null; brand_aliases: string[]; competitors: string[]; website: string | null };
const list = (v: unknown) => (Array.isArray(v) ? v.join(", ") : (v as string | undefined));
export function BrandForm({ initial }: { initial?: BrandValues }) {
  const t = useTranslations("onboarding"); const ts = useTranslations("sectors"); const te = useTranslations("errors");
  const [state, action, busy] = useActionState(createBrand, null); const v = (state?.fields ?? initial ?? {}) as Record<string, string | undefined>;
  return (
    <form action={action} className={initial ? "grid gap-5" : "card grid gap-5"}>
      {initial ? <input type="hidden" name="mode" value="edit" /> : <div className="grid gap-1"><h1 className="text-4xl font-medium tracking-tight md:text-5xl">{t("title")}</h1><p className="text-muted">{t("lead")}</p></div>}
      {state?.sent && <p role="status" className="rounded-2xl bg-success/10 px-4 py-3 text-success">{t("saved")}</p>}
      {state?.error && <p role="alert" className="rounded-2xl bg-danger/10 px-4 py-3 text-danger">{te(state.error)}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("brand")} name="brand_name" required maxLength={120} defaultValue={v.brand_name} />
        <Field label={t("brandAr")} name="brand_name_ar" dir="rtl" lang="ar" maxLength={120} defaultValue={v.brand_name_ar} />
      </div>
      <label className="grid gap-1.5"><span className="font-medium">{t("sector")}</span>
        <select name="sector" required key={v.sector} defaultValue={v.sector ?? ""} className={inputStyle}><option value="" disabled>{t("chooseSector")}</option>{SECTORS.map((s) => <option key={s} value={s}>{ts(s)}</option>)}</select></label>
      <fieldset className="grid gap-2"><legend className="mb-1.5 font-medium">{t("markets")}</legend><div className="flex flex-wrap gap-2">
        {(["UAE", "KSA", "GCC"] as const).map((m) => <label key={m} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-white px-4 has-checked:border-ink has-checked:bg-surface-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"><input type="checkbox" name="market" value={m} defaultChecked={initial ? initial.market.includes(m) : m === "UAE"} className="sr-only" />{t(`market.${m}`)}</label>)}
      </div></fieldset>
      <Field label={t("logo")} name="logo" type="file" accept="image/png,image/jpeg,image/webp" hint={t("logoHint")} className="[&_input]:py-2.5" />
      <Field label={t("address")} name="billing_address" hint={t("invoiceHint")} defaultValue={v.billing_address} />
      <Field label={t("trn")} name="trn" inputMode="numeric" dir="ltr" pattern="\d{15}" hint={t("trnHint")} defaultValue={v.trn} />
      <fieldset className="grid gap-4 border-t border-dashed border-line pt-4"><legend className="sr-only">{t("pressTitle")}</legend><p id="press" className="scroll-mt-6 font-semibold">{t("pressTitle")}</p>
        <Field label={t("aliases")} name="brand_aliases" maxLength={900} hint={t("aliasesHint")} defaultValue={list(v.brand_aliases)} /><Field label={t("website")} name="website" dir="ltr" placeholder="https://" maxLength={300} defaultValue={v.website} /><Field label={t("competitors")} name="competitors" maxLength={500} hint={t("competitorsHint")} defaultValue={list(v.competitors)} /></fieldset>
      <Button disabled={busy}>{busy ? t("saving") : t(initial ? "saveChanges" : "save")}</Button>
    </form>
  );
}
