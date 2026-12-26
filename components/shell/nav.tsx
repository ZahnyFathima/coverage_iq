"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowLeftRight, Download, Gift, LayoutGrid, MessageCircle, Newspaper, Plus, Settings, Ticket, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { openAssistant } from "@/components/assistant/panel";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const MAIN = [["wallet", Wallet], ["rate-card", LayoutGrid], ["placements", Newspaper], ["transactions", ArrowLeftRight], ["rewards", Gift]] as const;
const QUICK = [["request", "/rate-card", Newspaper], ["topup", "/top-up", Plus], ["export", "/transactions", Download], ["promo", "/rewards#promo", Ticket]] as const;

export function TopNav() {
  const t = useTranslations("nav"); const path = usePathname();
  return <nav aria-label={t("main")} className="order-last hidden w-full gap-2 md:flex lg:order-none lg:mx-auto lg:w-auto">{MAIN.map(([k]) => <Link key={k} href={`/${k}`} aria-current={path === `/${k}` ? "page" : undefined} className={cn("pill px-4 xl:px-5", path === `/${k}` && "bg-surface-ink text-white hover:bg-surface-ink")}>{t(k)}</Link>)}</nav>;
}
export function MobileTabs() {
  const t = useTranslations("nav"); const path = usePathname();
  return (
    <nav aria-label={t("main")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 bg-surface shadow-[0_-4px_20px_rgba(10,20,50,.05)] pb-[env(safe-area-inset-bottom)] md:hidden">
      {MAIN.map(([k, I]) => <Link key={k} href={`/${k}`} aria-current={path === `/${k}` ? "page" : undefined} className={cn("grid min-h-14 content-center justify-items-center gap-1 text-[11px] text-muted", path === `/${k}` && "font-semibold text-ink")}><I className="size-5" strokeWidth={path === `/${k}` ? 2.25 : 1.75} />{t(`short.${k}`)}</Link>)}
    </nav>
  );
}
/** Quick actions, shown once at the top of the wallet. On a phone they are behind the round button instead. */
export function QuickRow({ first }: { first?: string }) {
  const t = useTranslations("nav"); const order = [QUICK[1], QUICK[0], QUICK[2], QUICK[3]];
  return <div className="flex flex-wrap gap-2">{order.map(([k, href, I], i) => <Link key={k} href={href} className={cn("pill px-4 text-sm", i === 0 && "bg-surface-ink text-white hover:bg-black", i > 1 && "max-md:hidden")}><I className="size-4" />{i === 0 && first ? first : t(`quick.${k}`)}</Link>)}</div>;
}
export function QuickActions({ ask }: { ask: boolean }) {
  const t = useTranslations("nav"); const [open, setOpen] = useState(false);
  return (<>
    {ask && <button type="button" onClick={openAssistant} aria-keyshortcuts="Control+K Meta+K" className="fixed end-6 bottom-6 z-30 hidden min-h-12 items-center gap-2 rounded-full bg-surface-ink px-5 font-medium text-white shadow-float transition hover:-translate-y-0.5 md:flex"><MessageCircle className="size-4" />{t("quick.ask")}</button>}
    <button type="button" onClick={() => setOpen(true)} aria-label={t("quickActions")} className="fixed end-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-full bg-surface-ink text-white shadow-float md:hidden"><Plus className="size-6" /></button>
    <Sheet open={open} onOpenChange={setOpen} title={t("quickActions")}><div className="grid gap-1">{ask && <button type="button" onClick={() => { setOpen(false); openAssistant(); }} className="flex min-h-12 items-center gap-3 rounded-2xl px-3 font-medium hover:bg-black/5"><MessageCircle className="size-5" />{t("quick.ask")}</button>}
      {[...QUICK.map(([k, href, I]) => [t(`quick.${k}`), href, I] as const), [t("settings"), "/settings", Settings] as const].map(([label, href, I]) => <Link key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-12 items-center gap-3 rounded-2xl px-3 font-medium hover:bg-black/5"><I className="size-5" />{label}</Link>)}</div></Sheet>
  </>);
}
