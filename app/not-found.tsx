import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
export default async function NotFound() {
  const t = await getTranslations("errors");
  return <main className="mx-auto grid min-h-dvh max-w-md place-content-center p-4"><div className="card grid gap-4"><h1 className="text-xl font-semibold">{t("notFoundTitle")}</h1><p className="text-muted">{t("notFoundBody")}</p><Button asChild><Link href="/wallet">{t("goWallet")}</Link></Button></div></main>;
}
