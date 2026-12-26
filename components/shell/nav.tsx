"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowLeftRight, Bell, Download, Gift, LayoutGrid, MessageCircle, Newspaper, Plus, Settings, Ticket, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { openAssistant } from "@/components/assistant/panel";
import { Mark } from "@/components/logo";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const MAIN = [["wallet", Wallet], ["rate-card", LayoutGrid], ["placements", Newspaper], ["transactions", ArrowLeftRight], ["rewards", Gift]] as const;
const QUICK = [["request", "/rate-card", Newspaper], ["topup", "/top-up", Plus], ["export", "/transactions", Download], ["promo", "/rewards#promo", Ticket]] as const;

export function Rail({ unread, initials }: { unread: number; initials: string }) {
  const t = useTranslations("nav"); const path = usePathname();
  const item = (key: string, Icon: typeof Bell, badge = 0) => (
    <Link key={key} href={`/${key}`} aria-label={badge ? `${t(key)} (${badge})` : t(key)} aria-current={path === `/${key}` ? "page" : undefined} className={cn("group relative grid size-11 place-items-center rounded-2xl hover:bg-black/5", path === `/${key}` && "bg-black/8")}>
      <Icon className="size-5" strokeWidth={1.75} />
      {badge > 0 && <span className="absolute -end-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-accent-ink px-1 text-[11px] font-semibold text-white">{badge > 99 ? "99+" : badge}</span>}
      <span aria-hidden className="pointer-events-none absolute start-full z-20 ms-3 rounded-full bg-surface-ink px-3 py-1.5 text-xs whitespace-nowrap text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">{t(key)}</span>
    </Link>
  );
  return (
    <nav aria-label={t("main")} className="sticky top-12 z-20 hidden h-fit w-16 shrink-0 justify-items-center gap-2 rounded-full bg-surface py-3 shadow-float md:grid">
      <Link href="/wallet" aria-label="Coverage IQ"><Mark /></Link>
      <span title={t("you")} className="my-1 grid size-10 place-items-center rounded-full bg-accent/15 text-xs font-semibold text-accent-ink">{initials}</span>
      {MAIN.map(([k, I]) => item(k, I))}{item("notifications", Bell, unread)}{item("settings", Settings)}
    </nav>
  );
}
export function MobileTabs() {
  const t = useTranslations("nav"); const path = usePathname();
  return (
    <nav aria-label={t("main")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      {MAIN.map(([k, I]) => <Link key={k} href={`/${k}`} aria-current={path === `/${k}` ? "page" : undefined} className={cn("grid min-h-14 content-center justify-items-center gap-1 text-[11px] text-muted", path === `/${k}` && "font-semibold text-ink")}><I className="size-5" strokeWidth={path === `/${k}` ? 2.25 : 1.75} />{t(`short.${k}`)}</Link>)}
    </nav>
  );
}
export function QuickActions({ ask }: { ask: boolean }) {
  const t = useTranslations("nav"); const [open, setOpen] = useState(false);
  return (<>
    <div className="pointer-events-none sticky bottom-6 z-30 mt-10 hidden justify-center md:flex"><div className="pointer-events-auto flex items-center gap-1 rounded-full bg-surface p-1.5 shadow-float">
      {QUICK.map(([k, href, I]) => <Link key={k} href={href} className="flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-3 font-medium hover:bg-black/5 lg:px-4"><I className="size-4" />{t(`quick.${k}`)}</Link>)}
      {ask && <button type="button" onClick={openAssistant} aria-keyshortcuts="Control+K Meta+K" className="flex min-h-11 items-center gap-2 rounded-full px-3 font-medium hover:bg-black/5 lg:px-4"><MessageCircle className="size-4" />{t("quick.ask")}</button>}
      <Link href="/top-up" aria-label={t("quick.topup")} className="grid size-11 place-items-center rounded-full bg-surface-ink text-white"><Plus className="size-5" /></Link></div></div>
    <button type="button" onClick={() => setOpen(true)} aria-label={t("quickActions")} className="fixed end-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-full bg-surface-ink text-white shadow-float md:hidden"><Plus className="size-6" /></button>
    <Sheet open={open} onOpenChange={setOpen} title={t("quickActions")}><div className="grid gap-1">{ask && <button type="button" onClick={() => { setOpen(false); openAssistant(); }} className="flex min-h-12 items-center gap-3 rounded-2xl px-3 font-medium hover:bg-black/5"><MessageCircle className="size-5" />{t("quick.ask")}</button>}
      {[...QUICK.map(([k, href, I]) => [t(`quick.${k}`), href, I] as const), [t("settings"), "/settings", Settings] as const].map(([label, href, I]) => <Link key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-12 items-center gap-3 rounded-2xl px-3 font-medium hover:bg-black/5"><I className="size-5" />{label}</Link>)}</div></Sheet>
  </>);
}
