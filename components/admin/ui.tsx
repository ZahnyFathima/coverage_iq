"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { inputStyle } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { adminError } from "@/lib/admin-errors";
import type { Result } from "@/lib/errors";
/** Runs an action, shows its error in plain words, and stops double submits. */
export function useRun() {
  const [error, setError] = useState<string | null>(null); const [busy, start] = useTransition();
  const run = <T,>(fn: () => Promise<Result<T>>, done: string | ((d: T) => void)) => start(async () => { setError(null); try { const r = await fn(); if (!r.ok) setError(adminError(r)); else if (typeof done === "string") toast.success(done); else done(r.data); } catch { setError(adminError({ ok: false, error: "network" })); } });
  return { error, setError, busy, run };
}
export function Text({ label, area, ...p }: React.ComponentProps<"input"> & { label: string; area?: boolean }) {
  return <label className="grid content-start gap-1.5"><span className="text-xs text-muted">{label}</span>{area ? <textarea rows={3} className={`${inputStyle} py-3`} value={p.value} dir={p.dir} onChange={p.onChange as never} /> : <input className={inputStyle} {...p} />}</label>;
}
export function Select({ label, options, ...p }: React.ComponentProps<"select"> & { label: string; options: [string, string][] }) { return <label className="grid content-start gap-1.5"><span className="text-xs text-muted">{label}</span><select className={inputStyle} {...p}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>; }
export function Checks({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string[]; onChange: (v: string[]) => void }) { return <fieldset><legend className="mb-1.5 text-xs text-muted">{label}</legend><div className="flex flex-wrap gap-2">{options.map(([v, l]) => <label key={v} className="flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-white px-4 has-checked:bg-surface-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-accent"><input type="checkbox" className="sr-only" checked={value.includes(v)} onChange={(e) => onChange(e.target.checked ? [...value, v] : value.filter((x) => x !== v))} />{l}</label>)}</div></fieldset>; }
/** Confirm step for anything that needs a reason. */
export function ReasonAction({ label, title, children, confirm, danger, onRun, done, variant = "soft" }: { label: string; title: string; children?: React.ReactNode; confirm: string; danger?: boolean; onRun: (reason: string) => Promise<Result<unknown>>; done: string; variant?: "soft" | "ink" }) {
  const [open, setOpen] = useState(false); const [reason, setReason] = useState(""); const { error, setError, busy, run } = useRun();
  return <><Button variant={variant} onClick={() => setOpen(true)}>{label}</Button><Sheet open={open} onOpenChange={(o) => { setOpen(o); setError(null); }} title={title}><div className="grid gap-4 leading-relaxed">{children}<Text area label="Reason (the client may see this)" value={reason} onChange={(e) => setReason(e.target.value)} />{error && <Alert>{error}</Alert>}<Button variant={danger ? "danger" : "ink"} disabled={busy || reason.trim().length < 10} onClick={() => run(() => onRun(reason), () => { setOpen(false); setReason(""); toast.success(done); })}>{busy ? "Working…" : confirm}</Button></div></Sheet></>;
}
export const Table = ({ head, children }: { head: string[]; children: React.ReactNode }) => <div className="card overflow-x-auto p-3 md:p-5"><table className="w-full min-w-[720px] text-start"><thead><tr>{head.map((h, i) => <th key={i} className="px-2 pb-3 text-start text-xs font-normal text-muted">{h}</th>)}</tr></thead><tbody className="[&_td]:border-t [&_td]:border-line [&_td]:px-2 [&_td]:py-3">{children}</tbody></table></div>;
