import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LanguageToggle } from "@/components/language-toggle";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { supabaseServer } from "@/lib/supabase/server";
export async function PublicHeader() {
  const t = await getTranslations(); const { data } = await (await supabaseServer()).auth.getUser();
  return <header className="flex items-center gap-2"><Link href="/" aria-label="Coverage IQ"><Logo /></Link><div className="ms-auto flex items-center gap-1"><LanguageToggle />{data.user ? <Button asChild><Link href="/wallet">{t("landing.open")}</Link></Button> : <Button variant="ghost" asChild><Link href="/sign-in">{t("auth.cta.signin")}</Link></Button>}</div></header>;
}
