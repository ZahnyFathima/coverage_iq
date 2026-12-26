"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, CircleHelp, Minus, ShieldCheck, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/bits";
import { useFormat } from "@/components/format-provider";
import { Sheet } from "@/components/ui/sheet";
import { openSnapshot, type Snapshot } from "@/lib/actions/coverage";
import { lastLook, type Check as CheckRow, type Coverage, type GEvent } from "@/lib/coverage";
import type { Placement } from "@/lib/types";
import type { BriefItem } from "@/lib/verification/decide";
import { cn } from "@/lib/utils";

/** Re-reads the page while an article is being checked, and stops after a few minutes. */
export function AutoRefresh({ on }: { on: boolean }) {
  const router = useRouter();
  // Once a check has finished, a refresh should replace this page. If it hasn't after two tries, load the page again.
  useEffect(() => { if (!on) return; let n = 0; let done = 0; const i0 = setInterval(async () => { if (document.hidden) return; try { const r = await fetch("/api/checking", { cache: "no-store" }); if (r.ok && !(await r.json()).checking && ++done === 3) { clearInterval(i); clearInterval(i0); document.cookie = "nointro=1; path=/; max-age=15; samesite=lax"; location.reload(); } } catch { /* next time */ } }, 3000); const i = setInterval(() => { if (++n > 60) clearInterval(i); else if (!document.hidden) router.refresh(); }, 3000); return () => { clearInterval(i); clearInterval(i0); }; }, [on, router]);
  return null;
}
const ICON = { met: Check, not_met: X, unclear: CircleHelp };
const NOTES = ["too_short", "not_checked", "disagreed", "quote_not_found"];
export function Receipt({ p, check }: { p: Pick<Placement, "status" | "review_note" | "total_refunded_fils" | "refunded" | "verified_at">; check: CheckRow }) {
  const t = useTranslations("coverage"); const tb = useTranslations("brief"); const tl = useTranslations("rate.lang"); const f = useFormat(); const r = check.receipt!;
  const stamp = p.status === "needs_review" || p.status === "verifying" || !p.verified_at ? "review" : p.review_note ? "accepted" : "verified"; const asked = new Set(r.items.map((i) => i.kind));
  const dash = "border-t border-dashed border-line";
  return <section aria-label={t("receipt")} className="receipt grid gap-3 bg-shell p-5 text-[13px]">
    <div className="grid gap-1"><p className={cn("dot text-2xl leading-none rtl:font-sans rtl:font-bold", stamp === "review" && "text-danger")}>{t(`stamp.${stamp}`)}</p>{r.headline && <p dir="auto" className="font-medium">{r.headline}</p>}</div>
    <ul>{r.items.map((i) => { const I = ICON[i.status]; const lang = i.kind === "language"; return <li key={i.code} className={cn(dash, "grid grid-cols-[20px_1fr] gap-x-2 py-2.5")}><I aria-hidden className={cn("mt-0.5 size-4", i.status === "met" ? "text-success" : "text-danger")} /><div className="grid min-w-0 gap-1"><p><span className="num text-muted">{i.code}</span> <span className="font-medium">{tb(`kind.${i.kind}`)}</span>{i.status !== "met" && <span className="text-danger"> · {t(`item.${i.status}`)}</span>}{!i.required && <span className="text-muted"> · {tb("optional")}</span>}</p>
        {["key_message", "spokesperson", "product", "link"].includes(i.kind) && <p dir="auto" className="break-words text-muted">{i.text}</p>}{lang && <p className="text-muted">{tl(i.text as "en")}</p>}
        {i.evidence && i.kind !== "link" && <blockquote dir="auto" className="border-s-2 border-line ps-3 leading-relaxed text-muted">{i.evidence}</blockquote>}{i.note && !lang && i.status !== "met" && <p dir="auto" className="text-muted">{NOTES.includes(i.note) ? t(`note.${i.note}`) : i.note}</p>}{lang && i.note === "too_short" && <p className="text-muted">{t("note.too_short")}</p>}</div></li>; })}
      {!asked.has("link") && <li className={cn(dash, "grid grid-cols-[20px_1fr] gap-x-2 py-2.5 text-muted")}><Minus aria-hidden className="mt-0.5 size-4" /><p><span className="num">B7</span> {tb("kind.link")} · {t("notAsked")}</p></li>}</ul>
    <dl className={cn(dash, "grid gap-1 pt-3 text-muted [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&_dd]:text-end [&_dd]:text-ink")}><div><dt>{t("sentiment")}</dt><dd>{r.sentiment ? t(`sentimentValue.${r.sentiment.value}`) : t("unknown")}</dd></div><div><dt>{t("competitors")}</dt><dd dir="auto">{r.competitors.length ? r.competitors.join(f.ar ? "، " : ", ") : t("none")}</dd></div><div><dt>{t("sponsored")}</dt><dd>{r.sponsored === null ? t("unknown") : t(r.sponsored ? "yes" : "no")}</dd></div></dl>
    {(p.review_note || r.manual || (p.total_refunded_fils > 0 && !p.refunded)) && <div className={cn(dash, "grid gap-1 pt-3")}>{p.review_note && <p>{t("acceptedNote", { note: p.review_note })}</p>}{p.total_refunded_fils > 0 && !p.refunded && <p>{t("partial", { amount: f.money(p.total_refunded_fils) })}</p>}{r.manual && <p className="text-muted">{t("manual")}</p>}</div>}
    <p className={cn(dash, "flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-muted")}><span>{t("verifiedOn", { date: f.time(check.created_at) })}</span>{check.snapshot_id && <SnapshotLink id={check.snapshot_id} />}</p></section>;
}

export function SnapshotLink({ id, label }: { id: string; label?: string }) {
  const t = useTranslations("coverage"); const te = useTranslations("errors"); const f = useFormat(); const [open, setOpen] = useState(false); const [s, setS] = useState<Snapshot | null>(null); const [err, setErr] = useState<string | null>(null);
  const show = async () => { setOpen(true); if (s) return; setErr(null); try { const r = await openSnapshot(id); if (r.ok) setS(r.data); else setErr(r.error); } catch { setErr("network"); } };
  return <><button type="button" onClick={show} className="link min-h-11 text-ink">{label ?? t("snapshot")}</button><Sheet wide open={open} onOpenChange={setOpen} title={t("snapshotTitle")} description={s ? t("snapshotLead", { date: f.time(s.at) }) : undefined}>
    {err ? <Alert>{te(err)}</Alert> : !s ? <p aria-busy="true" className="text-muted">{t("loading")}</p> : <article dir="auto" className="grid gap-4 text-[15px] leading-relaxed">{s.title && <h3 dir="auto" className="text-xl font-semibold">{s.title}</h3>}{s.manual && <p className="text-xs text-muted">{t("manual")}</p>}{s.parts.length ? <p dir="auto" className="whitespace-pre-line">{s.parts.map((p, i) => p.hit ? <mark key={i} className="rounded bg-accent/20 px-0.5 text-ink">{p.s}</mark> : p.s)}</p> : <p className="text-muted">{t("snapshotEmpty")}</p>}<a href={s.url} target="_blank" rel="noopener noreferrer" className="link justify-self-start py-2 text-sm">{t("original")}</a></article>}</Sheet></>;
}
export function Shield({ p, c }: { p: Placement; c: Coverage }) {
  const t = useTranslations("coverage"); const f = useFormat(); const s = p.guarantee_status; if (s === "none") return null;
  const open = s === "issue_detected" || s === "restoring", over = s === "ended" || s === "refunded"; const seen = lastLook(c); const date = open ? p.issue_deadline : p.guarantee_until;
  return <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted"><span className={cn("inline-flex min-h-8 items-center gap-2 rounded-full px-3 py-1 font-medium", open ? "bg-danger text-white" : over ? "bg-black/5 text-muted" : "bg-surface-ink text-white")}>{open ? <span aria-hidden className="size-2 animate-pulse rounded-full bg-white" /> : <ShieldCheck aria-hidden className="size-4" />}{t(`shield.${s}`, { date: date ? f.day(date) : "" })}</span>
    {!over && seen && <span suppressHydrationWarning>{t("checked", { ago: f.ago(seen) })}</span>}{s === "ended" && <span>{t("endedNote")}</span>}</p>;
}
function change(d: Record<string, unknown>) { const a = (d.before ?? {}) as Record<string, string>, b = (d.after ?? {}) as Record<string, string>; return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().filter((k) => a[k] !== b[k]).map((k) => ({ code: k, from: a[k], to: b[k] })); }
export function History({ events }: { events: GEvent[] }) {
  const t = useTranslations("coverage"); const f = useFormat(); if (!events.length) return null;
  return <details><summary className="cursor-pointer py-1 text-xs text-muted">{t("history")}</summary><ul className="mt-2 grid max-h-72 gap-2.5 overflow-y-auto rounded-tile bg-shell p-4 text-xs">{events.map((e) => <li key={e.id} className="grid grid-cols-[1fr_auto] gap-x-3"><span className="font-medium">{t(`event.${e.type}`)}</span><time className="text-muted">{f.time(e.created_at)}</time>{e.signal && t.has(`signal.${e.signal}`) && <span className="col-span-2 text-muted">{t(`signal.${e.signal}`)}</span>}
    {e.type === "brief_edited" && change(e.details).map((x) => <span key={x.code} dir="auto" className="col-span-2 text-muted">{!x.from ? t("changedAdded", { code: x.code, to: x.to! }) : !x.to ? t("changedRemoved", { code: x.code, from: x.from }) : t("changed", { code: x.code, from: x.from, to: x.to })}</span>)}{e.type === "fix_requested" && <span dir="auto" className="col-span-2 text-muted">{String(e.details.reason ?? "")}</span>}</li>)}</ul></details>;
}
export function BriefList({ items }: { items: BriefItem[] }) {
  const t = useTranslations("brief"); const tl = useTranslations("rate.lang"); if (!items.length) return null;
  return <dl className="grid gap-1.5 rounded-tile bg-shell p-4 text-[13px]">{items.map((i) => <div key={i.code} className="grid grid-cols-[28px_1fr] gap-2"><dt className="num text-xs leading-5 text-muted">{i.code}</dt><dd className="min-w-0 break-words"><span className="text-muted">{t(`kind.${i.kind}`)}: </span><bdi>{i.kind === "language" ? tl(i.text as "en") : i.text}</bdi>{!i.required && <span className="text-muted"> ({t("optional")})</span>}</dd></div>)}</dl>;
}
/** What the client is told while an article is being checked or put right. */
export function CoverageState({ p }: { p: Placement }) {
  const t = useTranslations("coverage"); const f = useFormat(); const rest = p.charged_fils - p.total_refunded_fils;
  if (p.status === "verifying") return <div role="status" className="rounded-2xl bg-black/5 px-4 py-3 leading-relaxed"><p className="font-medium">{t("verifying")}</p><p className="text-muted">{t("verifyingBody")}</p></div>;
  if (p.status === "needs_review") return <div role="status" className="grid gap-1 rounded-2xl bg-warning/10 px-4 py-3 leading-relaxed text-warning"><p>{t(`review.${p.review_reason ?? "items"}`)}</p>{p.fix_note && <p>{t("fix", { note: p.fix_note })}</p>}</div>;
  if ((p.guarantee_status === "issue_detected" || p.guarantee_status === "restoring") && p.issue_deadline) return <Alert>{p.voucher_id ? t("issueVoucher", { date: f.date(p.issue_deadline) }) : t("issue", { date: f.date(p.issue_deadline), amount: f.money(rest) })}</Alert>;
  return null;
}
