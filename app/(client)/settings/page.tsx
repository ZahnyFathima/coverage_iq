import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BrandForm } from "@/components/brand-form";
import { LanguageToggle } from "@/components/language-toggle";
import { AutoTopupForm, PrefsForm, ProfileForm, TeamForm } from "@/components/settings-forms";
import { Button } from "@/components/ui/button";
import { getClient } from "@/lib/session";
export const metadata: Metadata = { title: "Settings" };
export default async function Page() {
  const { profile, client: c, db } = await getClient(); const [t, team, inv, prefs] = await Promise.all([getTranslations(), db.from("profiles").select("id,full_name,email").eq("client_id", c.id).order("created_at"), db.from("invites").select("id,email").eq("client_id", c.id).is("accepted_at", null), db.from("notification_prefs").select("*").eq("user_id", profile.id)]);
  if (team.error || inv.error || prefs.error) throw new Error("settings");
  const box = "card grid scroll-mt-6 content-start gap-5 md:p-8"; const menu = [["profile", t("settings.profile")], ["brand", t("settings.brand")], ["auto", t("settings.auto")], ["team", t("settings.team")], ["notifications", t("nav.notifications")]];
  return <main className="grid grid-cols-1 gap-6"><h1 className="title text-4xl md:text-5xl">{t("nav.settings")}</h1><div className="grid items-start gap-6 lg:grid-cols-[240px_minmax(0,820px)] lg:gap-10"><nav aria-label={t("nav.settings")} className="-mx-1 flex gap-1 overflow-x-auto p-1 lg:sticky lg:top-6 lg:grid">{menu.map(([k, l]) => <a key={k} href={`#${k}`} className="flex min-h-11 items-center rounded-full px-4 font-medium whitespace-nowrap hover:bg-white/70 max-lg:bg-white/75">{l}</a>)}</nav><div className="grid min-w-0 gap-5">
    <section id="profile" className={box}><h2 className="font-semibold">{t("settings.profile")}</h2><ProfileForm name={profile.full_name ?? ""} digits={profile.digits} /><div className="flex flex-wrap items-center gap-2 border-t border-line pt-4"><span className="text-muted">{t("settings.language")}</span><LanguageToggle /><Button variant="soft" className="ms-auto" asChild><Link href="/update-password">{t("settings.password")}</Link></Button></div></section>
    <section id="brand" className={box}><h2 className="font-semibold">{t("settings.brand")}</h2><BrandForm initial={c} /></section>
    <section id="auto" className={box}><h2 className="font-semibold">{t("settings.auto")}</h2><AutoTopupForm card={c.auto_topup_card_label} enabled={c.auto_topup_enabled} threshold={c.auto_topup_threshold_fils} amount={c.auto_topup_amount_fils} /></section>
    <section id="team" className={box}><h2 className="font-semibold">{t("settings.team")}</h2><TeamForm members={team.data} invites={inv.data} /></section>
    <section id="notifications" className={box}><div><h2 className="font-semibold">{t("nav.notifications")}</h2><p className="mt-1 text-muted">{t("settings.always")}</p></div><PrefsForm prefs={prefs.data} /></section></div></div><Link className="link py-2" href="/how-it-works">{t("nav.how")}</Link></main>;
}
