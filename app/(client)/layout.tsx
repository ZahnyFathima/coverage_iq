import Link from "next/link";
import { Bell, LogOut, Plus, Settings } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Assistant } from "@/components/assistant/panel";
import { FormatProvider } from "@/components/format-provider";
import { Poster } from "@/components/logo";
import { LanguageToggle } from "@/components/language-toggle";
import { Fresh } from "@/components/shell/fresh";
import { MobileTabs, QuickActions, TopNav } from "@/components/shell/nav";
import { signOut } from "@/lib/auth-actions";
import { getPublicRules } from "@/lib/rules/public";
import { getFormat } from "@/lib/server-format";
import { getClient, getProfile } from "@/lib/session";

const initials = (n: string | null) => (n ?? "?").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const me = await getProfile();
  if (!me.client_id && me.role !== "client") redirect("/admin");
  const { profile, client, summary, db } = await getClient();
  const [t, f, unread, team, rules] = await Promise.all([getTranslations(), getFormat(),
    db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("channel", "in_app").is("read_at", null).is("superseded_at", null),
    db.from("profiles").select("id,full_name").eq("client_id", client.id).order("created_at").limit(5), getPublicRules()]);
  const count = unread.count ?? 0; const name = (f.ar && client.brand_name_ar) || client.brand_name;
  return (
    <FormatProvider digits={profile.digits}>
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-3">{t("nav.skip")}</a>
      <div className="app-shell min-h-dvh"><div className="mx-auto flex min-h-dvh max-w-[1480px] flex-col p-4 pb-36 md:px-8 md:py-6">
          <header className="mb-8 flex flex-wrap items-center gap-2 md:mb-12">
            <Link href="/wallet" aria-label="Coverage IQ" className="me-1"><Poster /></Link>
            <Link href="/settings" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 font-medium md:flex-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {client.logo_url && <img src={client.logo_url} alt="" className="size-7 rounded-full object-cover" />}<bdi className="truncate text-base">{name}</bdi><span className="shrink-0 text-muted">· {t(`tiers.${summary.tier}`)}</span></Link>
            <TopNav />
            <div className="ms-auto flex shrink-0 items-center gap-1.5 lg:ms-0">
              {(team.data?.length ?? 0) > 1 && <div className="me-2 hidden -space-x-2 rtl:space-x-reverse 2xl:flex">{team.data!.map((m) => <span key={m.id} title={m.full_name ?? ""} className="grid size-9 place-items-center rounded-full border-2 border-white bg-[#D6E6FF] text-[11px] font-semibold text-accent-ink">{initials(m.full_name)}</span>)}</div>}
              <span className="hidden min-h-11 items-center gap-3 rounded-full bg-surface-ink ps-5 pe-1.5 text-white xl:flex"><span className="sr-only">{t("wallet.available")}</span><bdi className="num">{f.money(summary.available)}</bdi><Link href="/top-up" aria-label={t("nav.quick.topup")} className="grid size-8 place-items-center rounded-full bg-white text-ink"><Plus className="size-4" /></Link></span>
              <Link href="/notifications" aria-label={`${t("nav.notifications")} (${count})`} className="round relative"><Bell className="size-[18px]" strokeWidth={1.75} />{count > 0 && <span className="absolute -end-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-white">{count > 99 ? "99+" : count}</span>}</Link>
              <Link href="/settings" aria-label={t("nav.settings")} className="round max-md:hidden"><Settings className="size-[18px]" strokeWidth={1.75} /></Link>
              <LanguageToggle />
              <form action={signOut}><button aria-label={t("auth.signOut")} title={t("auth.signOut")} className="round"><LogOut className="size-4 rtl:-scale-x-100" /></button></form>
            </div>
          </header>
          <div id="content" className="flex flex-1 flex-col *:flex-1 *:content-start">{children}</div>
          <QuickActions ask={rules.features.assistant} />
          <footer className="mt-6 text-center text-xs text-muted"><Link href="/how-it-works" className="inline-block py-3 underline underline-offset-4">{t("nav.how")}</Link></footer>
      </div></div>
      <Fresh /><MobileTabs />{rules.features.assistant && <Assistant />}
    </FormatProvider>
  );
}
