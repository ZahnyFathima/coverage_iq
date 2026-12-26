"use client";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Alert } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Field, inputStyle } from "@/components/ui/field";
import { invite, removeCard, removeInvite, saveAutoTopup, savePref, saveProfile, type SaveState } from "@/lib/actions/client";
import { toDecimal } from "@/lib/money";
import { TUNABLE_KINDS } from "@/lib/types";
function Notice({ s, ok }: { s: SaveState; ok?: string }) { const t = useTranslations("errors"); const to = useTranslations("onboarding"); return s?.error ? <Alert>{t(s.error)}</Alert> : s?.ok ? <Alert tone="ok">{ok ?? to("saved")}</Alert> : null; }
export function ProfileForm({ name, digits }: { name: string; digits: string }) {
  const t = useTranslations(); const [s, a, busy] = useActionState(saveProfile, null);
  return <form action={a} className="grid gap-4"><Notice s={s} /><Field label={t("auth.name")} name="full_name" defaultValue={name} required maxLength={120} /><label className="grid gap-1.5"><span className="font-medium">{t("settings.digits")}</span><select key={digits} name="digits" defaultValue={digits} className={inputStyle}><option value="latin">1,234.00</option><option value="arabic">١٬٢٣٤٫٠٠</option></select></label><Button disabled={busy}>{t("onboarding.saveChanges")}</Button></form>;
}
export function AutoTopupForm({ card, enabled, threshold, amount }: { card: string | null; enabled: boolean; threshold: number; amount: number }) {
  const t = useTranslations("settings"); const to = useTranslations("onboarding"); const te = useTranslations("errors"); const [s, a, busy] = useActionState(saveAutoTopup, null); const [removing, start] = useTransition();
  if (!card) return <p className="leading-relaxed text-muted">{t("noCard")}</p>;
  return <form action={a} className="grid gap-4"><Notice s={s} /><p className="flex items-center justify-between rounded-2xl bg-shell px-4 py-2"><bdi>{card}</bdi><button type="button" disabled={removing} className="link min-h-11" onClick={() => start(async () => { const r = await removeCard(); if (!r.ok) toast.error(te(r.error)); })}>{t("removeCard")}</button></p><label className="flex min-h-11 items-center gap-3"><input key={String(enabled)} type="checkbox" name="enabled" defaultChecked={enabled} className="size-4 accent-accent" />{t("autoOn")}</label><Field label={t("autoThreshold")} name="threshold" inputMode="decimal" dir="ltr" defaultValue={toDecimal(threshold)} /><Field label={t("autoAmount")} name="amount" inputMode="decimal" dir="ltr" defaultValue={toDecimal(amount)} hint={t("autoHint")} /><Button disabled={busy}>{to("saveChanges")}</Button></form>;
}
export function TeamForm({ members, invites }: { members: { id: string; full_name: string | null; email: string }[]; invites: { id: string; email: string }[] }) {
  const t = useTranslations("settings"); const [s, a, busy] = useActionState(invite, null); const [, start] = useTransition();
  return <div className="grid gap-4"><ul className="divide-y divide-line">{members.map((m) => <li key={m.id} className="py-3"><p className="font-medium">{m.full_name}</p><p className="break-all text-muted">{m.email}</p></li>)}{invites.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-2 py-2"><span className="break-all">{i.email}</span><span className="chip">{t("invited")}</span><button type="button" onClick={() => start(() => removeInvite(i.id))} className="link ms-auto min-h-11">{t("uninvite")}</button></li>)}</ul><form action={a} className="grid gap-3"><Notice s={s} ok={t("inviteSent")} /><Field label={t("inviteEmail")} name="email" type="email" dir="ltr" required hint={t("inviteHint")} /><Button variant="soft" disabled={busy}>{t("inviteSend")}</Button></form></div>;
}
type Pref = { kind: string; in_app: boolean; email: boolean; frequency: string };
export function PrefsForm({ prefs }: { prefs: Pref[] }) {
  const t = useTranslations("settings"); const te = useTranslations("errors"); const [rows, setRows] = useState<Pref[]>(TUNABLE_KINDS.map((k) => prefs.find((p) => p.kind === k) ?? { kind: k, in_app: true, email: true, frequency: "instant" }));
  const change = async (kind: string, patch: Partial<Pref>) => { const old = rows; const next = rows.map((r) => (r.kind === kind ? { ...r, ...patch } : r)); setRows(next); try { const r = await savePref(next.find((x) => x.kind === kind) as never); if (!r.ok) throw r; } catch { setRows(old); toast.error(te("network")); } };
  return <ul className="divide-y divide-line">{rows.map((r) => <li key={r.kind} className="flex flex-wrap items-center gap-x-5 gap-y-1 py-3"><span className="min-w-52 flex-1 font-medium">{t(`kind.${r.kind}`)}</span>{(["in_app", "email"] as const).map((c) => <label key={c} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={r[c]} onChange={(e) => change(r.kind, { [c]: e.target.checked })} className="size-4 accent-accent" aria-label={`${t(`kind.${r.kind}`)}: ${t(c)}`} />{t(c)}</label>)}<select aria-label={`${t(`kind.${r.kind}`)}: ${t("frequency")}`} value={r.frequency} disabled={!r.email} onChange={(e) => change(r.kind, { frequency: e.target.value })} className={`${inputStyle} w-auto disabled:opacity-50`}>{["instant", "daily", "weekly"].map((x) => <option key={x} value={x}>{t(`freq.${x}`)}</option>)}</select></li>)}</ul>;
}
