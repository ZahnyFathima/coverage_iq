"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert, Money } from "@/components/bits";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { quoteTopup, startTopup } from "@/lib/actions/client";
import type { Failure } from "@/lib/errors";
import { parseAED, toDecimal } from "@/lib/money";
import type { PublicRules, TopupQuote } from "@/lib/types";
import { cn } from "@/lib/utils";

export function TopupForm({ rules, initialAmount, paymentsOn }: { rules: PublicRules; initialAmount: number | null; paymentsOn: boolean }) {
  const t = useTranslations("topup"); const te = useTranslations("errors"); const f = useFormat();
  const match = rules.packages.find((p) => p.amount_fils === initialAmount);
  const [pack, setPack] = useState<string>(initialAmount ? (match?.key ?? "custom") : "growth");
  const [custom, setCustom] = useState(initialAmount && !match ? toDecimal(initialAmount).replace(/\.00$/, "") : "");
  const [promo, setPromo] = useState(""); const [saveCard, setSaveCard] = useState(false);
  const [quote, setQuote] = useState<TopupQuote | null>(null); const [fail, setFail] = useState<Failure | null>(null); const [pending, setPending] = useState(true); const [busy, start] = useTransition();
  const seq = useRef(0);
  const amount = pack === "custom" ? parseAED(custom) : null;
  const low = pack === "custom" && custom !== "" && (amount === null || amount < rules.custom_min_fils);
  const input = { package: pack as "custom", amount, promo };
  const ready = pack !== "custom" || (amount !== null && !low);
  useEffect(() => {
    const n = ++seq.current; setFail(null);
    if (!ready) { setQuote(null); setPending(false); return; }
    setPending(true);
    const id = setTimeout(async () => {
      try { const r = await quoteTopup({ package: pack as "custom", amount, promo }); if (n !== seq.current) return; if (r.ok) setQuote(r.data); else { setQuote(null); setFail(r); } }
      catch { if (n === seq.current) { setQuote(null); setFail({ ok: false, error: "network" }); } }
      finally { if (n === seq.current) setPending(false); }
    }, 250);
    return () => clearTimeout(id);
  }, [pack, amount, promo, ready]);
  const pay = () => start(async () => { try { const r = await startTopup({ ...input, saveCard }); if (r.ok) window.location.assign(r.data.url); else setFail(r); } catch { setFail({ ok: false, error: "network" }); } });
  const Row = ({ label, value, strong }: { label: string; value: number; strong?: boolean }) => <div className={cn("flex justify-between gap-4", strong && "border-t border-dashed border-line pt-3 text-base font-semibold")}><dt className={strong ? "" : "text-muted"}>{label}</dt><dd><Money fils={value} /></dd></div>;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1fr_360px]">
      <section className="grid gap-6">
        <fieldset><legend className="sr-only">{t("choose")}</legend><div className="grid gap-4 sm:grid-cols-3">
          {rules.packages.map((p) => <label key={p.key} className={cn("card relative grid cursor-pointer gap-3 transition hover:-translate-y-1 has-focus-visible:outline-2 has-focus-visible:outline-accent", pack === p.key && "bg-surface-ink text-white")}>
            <input type="radio" name="package" className="sr-only" checked={pack === p.key} onChange={() => setPack(p.key)} /><span className="font-medium">{f.ar ? p.name_ar : p.name}</span><Money fils={p.amount_fils} short className="text-2xl font-semibold" />
            <span className={pack === p.key ? "text-white/80" : "text-muted"}>{t("receive", { amount: f.money(p.amount_fils + Math.floor((p.amount_fils * p.bonus_bp) / 10000), true) })}</span><span className="chip-accent justify-self-start">{t("extra", { pct: f.pct(p.bonus_bp) })}</span></label>)}
        </div>
        <label className={cn("card mt-4 flex cursor-pointer items-center gap-3 py-4", pack === "custom" && "ring-2 ring-ink")}><input type="radio" name="package" checked={pack === "custom"} onChange={() => setPack("custom")} className="size-4 accent-accent" /><span className="font-medium">{t("custom")}</span></label></fieldset>
        <div className="card grid gap-5">{pack === "custom" && <Field label={t("amount")} value={custom} onChange={(e) => setCustom(e.target.value)} inputMode="decimal" dir="ltr" autoFocus={!initialAmount} error={low ? t("minimum", { amount: f.money(rules.custom_min_fils, true) }) : undefined} hint={t("bands", { list: rules.custom_bands.map((b) => `${f.money(b.min_fils, true)} → ${f.pct(b.bonus_bp)}`).join(" · ") })} />}
        <Field label={t("promo")} value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} dir="ltr" maxLength={30} error={quote?.promo_error ? te(quote.promo_error) : undefined} /></div>
      </section>
      <aside className="card grid gap-5 xl:sticky xl:top-6"><h2 className="font-semibold">{t("summary")}</h2>
        {quote ? <dl className="grid gap-3" aria-live="polite"><Row label={t("amountLine")} value={quote.amount} /><Row label={t("bonus", { pct: f.pct(quote.bonus_bp) })} value={quote.bonus} /><Row label={t("credit")} value={quote.credit} /><Row label={t("vat", { pct: f.pct(rules.vat_bp) })} value={quote.vat} /><Row label={t("total")} value={quote.pay} strong /></dl> : <p className="text-muted">{t(pending ? "working" : "enterAmount")}</p>}
        <label className="flex min-h-11 cursor-pointer items-start gap-3"><input type="checkbox" checked={saveCard} onChange={(e) => setSaveCard(e.target.checked)} className="mt-0.5 size-4 accent-accent" /><span>{t("saveCard")}<span className="block text-xs text-muted">{t("saveCardHint")}</span></span></label>
        {fail && <Alert>{te(fail.error, { min: f.money(rules.custom_min_fils, true) })}</Alert>}
        {!paymentsOn && !fail && <Alert>{te("payments_off")}</Alert>}
        <Button onClick={pay} disabled={busy || pending || !quote || !!quote.promo_error || !paymentsOn}>{busy ? t("opening") : quote ? t("pay", { amount: f.money(quote.pay) }) : t("payPlain")}</Button>
        <p className="text-xs text-muted">{t("secure")}</p></aside>
    </div>
  );
}
