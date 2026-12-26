"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, History, MessageCircle, Square, Trash2, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useTranslations } from "next-intl";
import { CardView, LeadForm } from "@/components/assistant/cards";
import { useFormat } from "@/components/format-provider";
import type { Event, Saved } from "@/lib/assistant/cards";
import { cn } from "@/lib/utils";

type Msg = Saved & { looking?: boolean; error?: { code: string; minutes?: number }; stopped?: boolean };
export const openAssistant = () => window.dispatchEvent(new CustomEvent("assistant"));
const icon = "grid size-11 shrink-0 place-items-center rounded-full hover:bg-black/5 disabled:opacity-40";
/** The chat panel. Opens from "Ask" and with Ctrl+K or ⌘K. */
export function Assistant({ admin }: { admin?: boolean }) {
  const t = useTranslations("assistant"); const tc = useTranslations("common"); const f = useFormat(); const path = usePathname();
  const [open, setOpen] = useState(false); const [msgs, setMsgs] = useState<Msg[]>([]); const [id, setId] = useState<string | null>(null); const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [online, setOnline] = useState(true); const [past, setPast] = useState<{ id: string; title: string; created_at: string }[] | null>(null); const [view, setView] = useState<"chat" | "history" | "lead">("chat");
  const stop = useRef<AbortController | null>(null); const box = useRef<HTMLDivElement>(null); const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); } }; const ask = () => setOpen(true); window.addEventListener("keydown", key); window.addEventListener("assistant", ask); return () => { window.removeEventListener("keydown", key); window.removeEventListener("assistant", ask); }; }, []);
  const list = useCallback(async () => { try { const r = await fetch("/api/assistant"); if (!r.ok) return; const d = await r.json(); setOnline(d.online); setPast(d.list); } catch { /* shown when they send */ } }, []);
  useEffect(() => { if (open) void list(); }, [open, list]);
  // On a phone the panel covers the page, so following a card's link closes it.
  useEffect(() => { if (matchMedia("(max-width: 767px)").matches) setOpen(false); }, [path]);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [msgs, view]);
  const last = (fn: (m: Msg) => Msg) => setMsgs((o) => o.map((m, i) => (i === o.length - 1 ? fn(m) : m)));
  async function send(q: string) {
    const message = q.trim(); if (!message || busy) return; setText(""); setView("chat"); setBusy(true); setMsgs((o) => [...o, { role: "user", content: message, cards: [] }, { role: "assistant", content: "", cards: [], looking: true }]); const c = new AbortController(); stop.current = c;
    try {
      const r = await fetch("/api/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, conversation: id }), signal: c.signal }); if (!r.ok || !r.body) throw new Error(String(r.status));
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let rest = ""; let finished = false;
      const take = (e: Event) => { if (e.t === "start") setId(e.conversation); else if (e.t === "text") last((m) => ({ ...m, content: m.content + e.v, looking: false })); else if (e.t === "tool") last((m) => ({ ...m, looking: true })); else if (e.t === "card") last((m) => ({ ...m, cards: [...m.cards, e.card] })); else if (e.t === "error") { finished = true; last((m) => ({ ...m, looking: false, error: e })); if (e.code === "offline") setOnline(false); } else finished = true; };
      for (;;) { const { done, value } = await reader.read(); if (done) break; rest += value; const lines = rest.split("\n"); rest = lines.pop()!; for (const l of lines) if (l) take(JSON.parse(l)); }
      if (!finished) last((m) => ({ ...m, error: { code: "failed" } }));
    } catch { last((m) => ({ ...m, ...(c.signal.aborted ? { stopped: true } : { error: { code: "failed" } }) })); }
    finally { last((m) => ({ ...m, looking: false })); setBusy(false); stop.current = null; void list(); }
  }
  const load = async (x: string) => { try { const r = await fetch(`/api/assistant?id=${x}`); if (!r.ok) return; setMsgs((await r.json()).messages); setId(x); setView("chat"); } catch { /* keep the list open */ } };
  const clear = async () => { stop.current?.abort(); const x = id; setMsgs([]); setId(null); setView("chat"); input.current?.focus(); if (x) { try { await fetch(`/api/assistant?id=${x}`, { method: "DELETE" }); } catch { /* it stays in the list */ } void list(); } };
  const chips = admin ? (["low", "review", "issues"] as const).map((k) => t(`adminChips.${k}`)) : (["deduction", "afford", "gold"] as const).map((k) => t(`chips.${k}`));
  const offline = <div className="grid gap-3 rounded-tile bg-warning/10 p-4 leading-relaxed text-warning"><p>{t("offline")}</p>{!admin && <p className="flex flex-wrap gap-4 text-ink">{(["wallet", "transactions", "placements"] as const).map((k) => <Link key={k} className="link py-1" href={`/${k}`}><NavName k={k} /></Link>)}</p>}</div>;
  return <>{admin && <button type="button" onClick={() => setOpen(true)} className="fixed end-5 bottom-5 z-30 flex min-h-12 items-center gap-2 rounded-full bg-surface-ink px-5 font-medium text-white shadow-float"><MessageCircle className="size-4" />{t("ask")}</button>}
    <Dialog.Root open={open} onOpenChange={setOpen} modal={false}><Dialog.Portal><Dialog.Content aria-describedby="" onInteractOutside={(e) => e.preventDefault()} onOpenAutoFocus={(e) => { e.preventDefault(); input.current?.focus(); }} className="fixed z-40 flex flex-col bg-surface shadow-[0_24px_80px_rgba(0,0,0,.18)] outline-none data-[state=open]:animate-[rise_.25s_ease-out] max-md:inset-0 md:end-6 md:bottom-6 md:h-[min(680px,calc(100dvh-3rem))] md:w-[420px] md:rounded-card md:border md:border-line">
      <header className="flex items-center gap-1 border-b border-line p-3 ps-5"><Dialog.Title className="me-auto font-semibold">{t(admin ? "adminTitle" : "title")}</Dialog.Title><button type="button" className={icon} aria-label={t("history")} title={t("history")} aria-pressed={view === "history"} onClick={() => setView(view === "history" ? "chat" : "history")}><History className="size-4" /></button><button type="button" className={icon} aria-label={t("clear")} title={t("clear")} disabled={!msgs.length} onClick={clear}><Trash2 className="size-4" /></button><Dialog.Close className={icon} aria-label={tc("close")}><X className="size-4" /></Dialog.Close></header>
      <div ref={box} aria-live="polite" className="flex-1 overflow-y-auto p-5">
        {view === "history" ? <div className="grid gap-3"><h3 className="font-semibold">{t("history")}</h3>{past?.length ? <ul className="divide-y divide-line">{past.map((x) => <li key={x.id}><button type="button" onClick={() => load(x.id)} className="grid min-h-12 w-full gap-0.5 py-2.5 text-start hover:bg-black/3"><span dir="auto" className="truncate">{x.title}</span><time className="text-xs text-muted">{f.time(x.created_at)}</time></button></li>)}</ul> : <p className="text-muted">{t("noHistory")}</p>}</div>
        : view === "lead" ? <div className="grid gap-3"><LeadForm conversation={id} /><button type="button" className="link justify-self-start py-2" onClick={() => setView("chat")}>{t("back")}</button></div>
        : msgs.length === 0 ? <div className="grid gap-5"><p className="text-lg leading-snug font-medium">{t(admin ? "adminHello" : "hello")}</p>{online ? <div className="grid justify-items-start gap-2">{chips.map((c) => <button key={c} type="button" onClick={() => send(c)} className="min-h-11 rounded-full border border-line bg-white px-4 text-start hover:border-ink">{c}</button>)}</div> : offline}</div>
        : <ul className="grid gap-5">{msgs.map((m, i) => <li key={i} className={cn("grid gap-3", m.role === "user" && "justify-items-end")}><span className="sr-only">{t(m.role === "user" ? "you" : "them")}</span>{m.cards.map((c, j) => <CardView key={j} card={c} conversation={id} />)}{m.content && <p dir="auto" className={cn("leading-relaxed break-words whitespace-pre-line", m.role === "user" ? "max-w-[85%] rounded-[20px] bg-surface-ink px-4 py-2.5 text-white" : "text-[15px]")}>{m.content.trim()}</p>}
            {m.looking && <p role="status" className="animate-pulse text-muted">{t("thinking")}</p>}{m.stopped && <p className="text-xs text-muted">{t("stopped")}</p>}{m.error && (m.error.code === "offline" ? offline : <p role="alert" className="rounded-2xl bg-accent/10 px-4 py-3 text-accent-ink">{t(m.error.code === "limit" ? "limit" : "failed", { minutes: m.error.minutes ?? 1 })}</p>)}</li>)}</ul>}
      </div>
      <form className="grid gap-1 border-t border-line p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); void send(text); }}><div className="flex items-end gap-2 rounded-3xl border border-line bg-white p-1.5 ps-4 has-focus-visible:border-ink"><textarea ref={input} rows={1} dir="auto" maxLength={2000} aria-label={t("placeholder")} placeholder={t("placeholder")} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} className="field-sizing-content max-h-32 min-h-10 flex-1 resize-none bg-transparent py-2.5 text-sm outline-none" />
        {busy ? <button type="button" onClick={() => stop.current?.abort()} aria-label={t("stop")} className="grid size-10 place-items-center rounded-full bg-surface-ink text-white"><Square className="size-3.5 fill-current" /></button> : <button disabled={!text.trim()} aria-label={t("send")} className="grid size-10 place-items-center rounded-full bg-surface-ink text-white disabled:opacity-40"><ArrowUp className="size-4" /></button>}</div>
        {!admin && view !== "lead" && <button type="button" onClick={() => setView("lead")} className="min-h-9 justify-self-start px-4 text-xs text-muted underline underline-offset-4">{t("lead")}</button>}</form>
    </Dialog.Content></Dialog.Portal></Dialog.Root></>;
}
const NavName = ({ k }: { k: "wallet" | "transactions" | "placements" }) => useTranslations("nav")(k);
