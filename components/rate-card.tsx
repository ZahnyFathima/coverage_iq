"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Bookmark, Newspaper } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Alert, Breakdown, Countdown, Money } from "@/components/bits";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import { Field, inputStyle } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { BriefFields, briefItems, EMPTY_BRIEF, type Brief } from "@/components/brief-fields";
import { quotePlacement, requestPlacement, toggleSaved } from "@/lib/actions/client";
import { parseAED, suggestTopup, toDecimal } from "@/lib/money";
import { PUB_TIERS, SECTORS, type LiveQuote, type Offer, type Publication, type Quote, type Voucher } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = { pubs: Publication[]; prices: Record<string, Quote>; saved: string[]; vouchers: Voucher[]; offers: Offer[]; minTopup: number; initial: Record<string, string> };
const KEYS = ["q", "sector", "market", "lang", "tier", "min", "max", "saved"] as const;
export function RateCard({ pubs, prices, saved, vouchers, offers, minTopup, initial }: Props) {
  const t = useTranslations(); const f = useFormat(); const te = useTranslations("errors");
  const [filters, setFilters] = useState<Record<string, string>>(initial); const [openId, setOpenId] = useState<string | null>(initial.open ?? null); const [compare, setCompare] = useState<string[]>([]); const [comparing, setComparing] = useState(false); const [, start] = useTransition();
  const set = (k: string, v: string) => setFilters((o) => ({ ...o, [k]: v }));
  useEffect(() => { const p = new URLSearchParams(); for (const k of KEYS) if (filters[k]) p.set(k, filters[k]); window.history.replaceState(null, "", p.size ? `?${p}` : window.location.pathname); }, [filters]);
  const shown = useMemo(() => { const q = (filters.q ?? "").trim().toLowerCase(), min = parseAED(filters.min ?? ""), max = parseAED(filters.max ?? "");
    return pubs.filter((p) => (!q || p.name.toLowerCase().includes(q) || p.name_ar.includes(q)) && (!filters.sector || p.sectors.includes(filters.sector)) && (!filters.market || p.markets.includes(filters.market)) && (!filters.lang || p.languages.includes(filters.lang)) && (!filters.tier || p.tier === filters.tier) && (min === null || prices[p.id]!.charged >= min) && (max === null || prices[p.id]!.charged <= max) && (!filters.saved || saved.includes(p.id))); }, [pubs, prices, filters, saved]);
  const save = (p: Publication) => start(async () => { const on = !saved.includes(p.id); try { const r = await toggleSaved(p.id, on); if (r.ok) toast(t(on ? "rate.saved" : "rate.unsaved", { name: f.name(p) })); else toast.error(te(r.error)); } catch { toast.error(te("network")); } });
  const select = (k: string, label: string, opts: [string, string][]) => <label className="grid gap-1 text-xs text-muted">{label}<select value={filters[k] ?? ""} onChange={(e) => set(k, e.target.value)} className={cn(inputStyle, "text-ink")}><option value="">{t("rate.all")}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  const open = pubs.find((p) => p.id === openId);
  const facts = (p: Publication) => ({ turnaround: t("rate.days", { min: f.int(p.turnaround_days_min), max: f.int(p.turnaround_days_max) }), audience: p.audience_monthly ? t("rate.est", { n: f.int(p.audience_monthly) }) : "–", langs: p.languages.map((l) => t(`rate.lang.${l}`)).join(" · "), markets: p.markets.map((m) => t(`onboarding.market.${m}`)).join(" · ") });
  return (<>
    {offers.map((o) => <p key={o.id} className="flex flex-wrap items-center gap-3 rounded-card bg-surface-ink px-6 py-4 text-white"><span className="size-3 rounded-full bg-accent" />{f.ar ? o.title_ar : o.title}<span className="ms-auto">{t("wallet.endsIn")} <Countdown to={o.ends_at} /></span></p>)}
    <section aria-label={t("rate.filters")} className="card grid grid-cols-2 gap-3 md:grid-cols-4">
      <label className="col-span-2 grid gap-1 text-xs text-muted">{t("rate.search")}<input type="search" value={filters.q ?? ""} onChange={(e) => set("q", e.target.value)} className={cn(inputStyle, "text-ink")} /></label>
      {select("sector", t("onboarding.sector"), SECTORS.map((s) => [s, t(`sectors.${s}`)]))}{select("market", t("rate.market"), ["UAE", "KSA", "GCC"].map((m) => [m, t(`onboarding.market.${m}`)]))}{select("lang", t("rate.language"), ["en", "ar"].map((l) => [l, t(`rate.lang.${l}`)]))}{select("tier", t("rate.tier"), PUB_TIERS.map((x) => [x, t(`pubTier.${x}`)]))}
      {(["min", "max"] as const).map((k) => <label key={k} className="grid gap-1 text-xs text-muted">{t(`rate.${k}`)}<input inputMode="decimal" dir="ltr" value={filters[k] ?? ""} onChange={(e) => set(k, e.target.value)} className={cn(inputStyle, "text-ink")} /></label>)}
      <label className="flex min-h-11 cursor-pointer items-center gap-2"><input type="checkbox" checked={!!filters.saved} onChange={(e) => set("saved", e.target.checked ? "1" : "")} className="size-4 accent-accent" />{t("rate.onlySaved")}</label>
    </section>
    {shown.length === 0 && <div className="card grid justify-items-center gap-4 py-12"><p className="text-muted">{t("rate.none")}</p><Button variant="soft" onClick={() => setFilters({})}>{t("rate.clear")}</Button></div>}
    {PUB_TIERS.map((tier) => { const list = shown.filter((p) => p.tier === tier); return list.length > 0 && <section key={tier} className="grid gap-4"><h2 className="text-lg font-semibold">{t(`pubTier.${tier}`)}</h2><ul className="grid grid-cols-1 gap-x-5 gap-y-8 min-[420px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{list.map((p) => { const q = prices[p.id]!, x = facts(p); return (
      <li key={p.id} className="grid content-start gap-3"><div className={cn("relative grid aspect-[4/3] place-items-center rounded-tile shadow-float", tier === "tier1" ? "bg-accent text-ink" : tier === "business" ? "bg-surface-ink text-white" : "bg-surface")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.logo_url ? <img src={p.logo_url} alt="" className="max-h-16 max-w-[60%] object-contain" /> : <span className="grid justify-items-center gap-2 px-4 text-center text-lg leading-tight font-semibold"><Newspaper aria-hidden className="size-7" strokeWidth={1.5} />{f.name(p)}</span>}
          <button type="button" aria-pressed={saved.includes(p.id)} aria-label={t("rate.save", { name: f.name(p) })} onClick={() => save(p)} className="absolute end-2 top-2 grid size-11 place-items-center rounded-full hover:bg-black/10"><Bookmark className={cn("size-5", saved.includes(p.id) && "fill-current")} /></button>{q.items.length > 0 && <span className="absolute start-3 bottom-3 rounded-full bg-white px-3 py-1 text-xs font-semibold text-accent-ink"><bdi>−{f.pct(q.applied_bp)}</bdi></span>}</div>
        <div className="grid gap-1"><h3 className="font-semibold">{f.name(p)}</h3><p className="flex flex-wrap items-baseline gap-2">{q.discount > 0 && <s className="text-xs text-muted"><span className="sr-only">{t("price.list")} </span><Money fils={q.list} short /></s>}<span className="sr-only">{t("rate.yourPrice")}</span><Money fils={q.charged} short className="font-semibold" /></p><p className="text-xs leading-relaxed text-muted">{x.turnaround}<br />{x.audience}<br />{x.langs} · {x.markets}</p></div>
        <div className="flex items-center gap-2"><Button className="flex-1 px-3" onClick={() => setOpenId(p.id)}>{t("rate.request")}</Button><label className="flex min-h-11 cursor-pointer items-center gap-1.5 text-xs"><input type="checkbox" className="size-4 accent-accent" checked={compare.includes(p.id)} disabled={!compare.includes(p.id) && compare.length >= 3} onChange={(e) => setCompare((c) => e.target.checked ? [...c, p.id] : c.filter((i) => i !== p.id))} />{t("rate.compare")}</label></div></li>); })}</ul></section>; })}
    {compare.length > 0 && <div className="sticky bottom-36 z-20 flex justify-center md:bottom-24"><div className="flex items-center gap-2 rounded-full bg-surface-ink p-1.5 ps-5 text-white shadow-float">{t("rate.comparing", { n: compare.length })}<Button variant="soft" className="text-ink" disabled={compare.length < 2} onClick={() => setComparing(true)}>{t("rate.sideBySide")}</Button><button type="button" className="min-h-11 px-4" onClick={() => setCompare([])}>{t("rate.clear")}</button></div></div>}
    <Sheet wide open={comparing} onOpenChange={setComparing} title={t("rate.sideBySide")}><div className="overflow-x-auto"><table className="w-full min-w-[480px] text-start"><tbody>{(["name", "tier", "listp", "yourPrice", "turnaround", "audience", "language", "market"] as const).map((k) => <tr key={k} className="border-b border-line align-top"><th className="py-3 pe-3 text-start font-normal text-muted">{t(`rate.row.${k}`)}</th>{compare.map((id) => { const p = pubs.find((x) => x.id === id)!, q = prices[id]!, x = facts(p); return <td key={id} className={cn("py-3 pe-3", k === "name" && "font-semibold")}>{k === "name" ? f.name(p) : k === "tier" ? t(`pubTier.${p.tier}`) : k === "listp" ? <Money fils={q.list} short /> : k === "yourPrice" ? <Money fils={q.charged} short /> : k === "turnaround" ? x.turnaround : k === "audience" ? x.audience : k === "language" ? x.langs : x.markets}</td>; })}</tr>)}</tbody></table></div></Sheet>
    {open && <RequestDrawer key={open.id} pub={open} vouchers={vouchers} minTopup={minTopup} isSaved={saved.includes(open.id)} angle={open.id === initial.open ? initial.angle : undefined} promoCode={open.id === initial.open ? initial.promo : undefined} onSave={() => save(open)} onPick={setOpenId} onClose={() => setOpenId(null)} />}
  </>);
}

function RequestDrawer({ pub, vouchers, minTopup, isSaved, angle: angle0, promoCode, onSave, onPick, onClose }: { pub: Publication; vouchers: Voucher[]; minTopup: number; isSaved: boolean; angle?: string; promoCode?: string; onSave: () => void; onPick: (id: string) => void; onClose: () => void }) {
  const t = useTranslations("request"); const te = useTranslations("errors"); const f = useFormat();
  const [angle, setAngle] = useState(angle0 ?? ""); const [brief, setBrief] = useState<Brief>({ ...EMPTY_BRIEF, language: pub.languages[0] ?? "en" }); const [timing, setTiming] = useState(""); const [promo, setPromo] = useState(promoCode ?? ""); const [voucher, setVoucher] = useState("");
  const [q, setQ] = useState<LiveQuote | null>(null); const [error, setError] = useState<string | null>(null); const [done, setDone] = useState(false); const [busy, start] = useTransition(); const [again, setAgain] = useState(0);
  const key = useRef(crypto.randomUUID()); const seq = useRef(0);
  const usable = vouchers.filter((v) => (v.kind === "digital_feature" ? "digital" : "tier1") === pub.tier && (v.max_list_fils === null || pub.list_price_fils <= v.max_list_fils));
  useEffect(() => { const n = ++seq.current; const id = setTimeout(async () => { try { const r = await quotePlacement({ publication: pub.id, promo: voucher ? "" : promo, voucher: voucher || null }); if (n !== seq.current) return; if (r.ok) setQ(r.data); else setError(r.error); } catch { if (n === seq.current) setError("network"); } }, q ? 300 : 0); return () => clearTimeout(id); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pub.id, promo, voucher, again]);
  const submit = (e: React.FormEvent) => { e.preventDefault(); setError(null); if (!q) return; if (!angle.trim()) return setError("brief_required"); if (!brief.messages[0]?.trim()) return setError("brief_message");
    const story = [angle.trim(), timing.trim() && `${t("timing").replace(/ ?\(.*\)/, "")}: ${timing.trim()}`].filter(Boolean).join("\n");
    start(async () => { try { const r = await requestPlacement({ publication: pub.id, promo: voucher ? "" : promo, voucher: voucher || null, brief: story, items: briefItems(brief), key: key.current, expected: q.charged }); if (r.ok) setDone(true); else { setError(r.error); setAgain((x) => x + 1); } } catch { setError("network"); } }); };
  const short = q && q.shortfall > 0; const top = q ? suggestTopup(q.shortfall, minTopup) : 0;
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={done ? t("sent") : f.name(pub)} description={done ? undefined : t("lead")}>
      {done ? <div className="grid gap-5"><p className="leading-relaxed text-muted">{t("sentBody", { name: f.name(pub) })}</p><Button asChild><Link href="/placements">{t("track")}</Link></Button><Button variant="soft" onClick={onClose}>{t("another")}</Button></div>
      : !q && !error ? <div aria-busy="true" className="grid animate-pulse gap-4"><div className="h-12 rounded-2xl bg-black/5" /><div className="h-24 rounded-2xl bg-black/5" /><div className="h-32 rounded-2xl bg-black/5" /></div>
      : <form onSubmit={submit} className="grid gap-5">
        {short ? <><Alert>{t("short", { need: f.money(q.shortfall), have: f.money(q.available) })}</Alert><Breakdown q={q} />
          <Button asChild><Link href={`/top-up?amount=${toDecimal(top)}`}>{t("topup", { amount: f.money(top, true) })}</Link></Button>
          <div className="grid gap-2"><h3 className="font-semibold">{t("alternatives")}</h3>{q.alternatives.length ? <ul className="grid gap-2">{q.alternatives.map((a) => <li key={a.id}><button type="button" onClick={() => onPick(a.id)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 text-start hover:border-ink"><span>{f.name(a)}</span><Money fils={a.charged} /></button></li>)}</ul> : <p className="leading-relaxed text-muted">{t("noAlternatives", { have: f.money(q.available), amount: f.money(top, true) })}</p>}</div>
          <Button type="button" variant="soft" disabled={isSaved} onClick={onSave}>{t(isSaved ? "savedAlready" : "saveLater")}</Button></>
        : <><Field label={t("angle")} value={angle} onChange={(e) => setAngle(e.target.value)} required maxLength={1000} hint={t("angleHint")} /><BriefFields value={brief} onChange={setBrief} languages={pub.languages} /><Field label={t("timing")} value={timing} onChange={(e) => setTiming(e.target.value)} maxLength={200} />
          {usable.length > 0 && <label className="grid gap-1.5"><span className="font-medium">{t("voucher")}</span><select value={voucher} onChange={(e) => setVoucher(e.target.value)} className={inputStyle}><option value="">{t("noVoucher")}</option>{usable.map((v) => <option key={v.id} value={v.id}>{t(`voucherKind.${v.kind}`)}</option>)}</select></label>}
          {!voucher && <Field label={t("promo")} value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} dir="ltr" maxLength={30} error={q?.promo_error ? te(q.promo_error) : undefined} />}
          {q && <div className="grid gap-4 rounded-tile bg-white p-4" aria-live="polite"><Breakdown q={q} /><dl className="grid gap-1.5 text-xs text-muted"><div className="flex justify-between"><dt>{t("before")}</dt><dd><Money fils={q.available} /></dd></div><div className="flex justify-between"><dt>{t("after")}</dt><dd><Money fils={q.after} /></dd></div></dl></div>}
          {error && <Alert>{te(error)}</Alert>}<Button disabled={busy || !q || !!q.promo_error}>{busy ? t("sending") : t("submit", { amount: f.money(q?.charged ?? 0) })}</Button><p className="text-xs leading-relaxed text-muted">{t("promise")}</p></>}
      </form>}
    </Sheet>);
}
