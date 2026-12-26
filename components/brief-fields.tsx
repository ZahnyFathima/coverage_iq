"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, inputStyle } from "@/components/ui/field";
import type { BriefItem } from "@/lib/verification/decide";
export type Brief = { messages: string[]; spokesperson: string; product: string; link: string; language: string };
export const EMPTY_BRIEF: Brief = { messages: [""], spokesperson: "", product: "", link: "", language: "en" };
export const briefItems = (b: Brief) => [...b.messages.map((text) => ({ kind: "key_message", text: text.trim() })), ...(["spokesperson", "product", "link", "language"] as const).map((kind) => ({ kind: kind as string, text: b[kind].trim() }))].filter((i) => i.text);
export const toBrief = (items: BriefItem[]): Brief => { const one = (k: string) => items.find((i) => i.kind === k)?.text ?? ""; const m = items.filter((i) => i.kind === "key_message").map((i) => i.text); return { messages: m.length ? m : [""], spokesperson: one("spokesperson"), product: one("product"), link: one("link"), language: one("language") || "en" }; };
/** The checklist an article is verified against. Used by the request drawer and by staff when they edit a brief. */
export function BriefFields({ value: b, onChange, languages }: { value: Brief; onChange: (b: Brief) => void; languages: string[] }) {
  const t = useTranslations("brief"); const tl = useTranslations("rate.lang"); const [shown, setShown] = useState(Math.max(1, b.messages.length)); const set = (p: Partial<Brief>) => onChange({ ...b, ...p });
  const say = (i: number, v: string) => { const m = [...b.messages]; while (m.length <= i) m.push(""); m[i] = v; set({ messages: m }); };
  return <fieldset className="grid gap-4 rounded-tile border border-dashed border-line p-4"><legend className="px-2 font-semibold">{t("checklist")}</legend><p className="text-xs leading-relaxed text-muted">{t("note")}</p>
    {Array.from({ length: shown }, (_, i) => <Field key={i} label={i ? t("messageN", { n: i + 1 }) : t("message1")} hint={i ? undefined : t("messageHint")} required={!i} maxLength={500} value={b.messages[i] ?? ""} onChange={(e) => say(i, e.target.value)} />)}{shown < 3 && <Button type="button" variant="ghost" className="justify-self-start px-3" onClick={() => setShown(shown + 1)}>{t("add")}</Button>}
    <Field label={t("spokesperson")} maxLength={200} value={b.spokesperson} onChange={(e) => set({ spokesperson: e.target.value })} /><Field label={t("product")} maxLength={200} value={b.product} onChange={(e) => set({ product: e.target.value })} /><Field label={t("link")} type="url" dir="ltr" placeholder="https://" hint={t("linkHint")} maxLength={500} value={b.link} onChange={(e) => set({ link: e.target.value })} />
    {languages.length > 1 && <label className="grid gap-1.5"><span className="font-medium">{t("language")}</span><select className={inputStyle} value={b.language} onChange={(e) => set({ language: e.target.value })}>{languages.map((l) => <option key={l} value={l}>{tl(l as "en")}</option>)}</select></label>}</fieldset>;
}
