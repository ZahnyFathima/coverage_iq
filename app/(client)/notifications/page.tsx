import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { NotificationList, type Note } from "@/components/notification-list";
import { getClient } from "@/lib/session";
export const metadata: Metadata = { title: "Notifications" };
export default async function Page() {
  const { profile, db } = await getClient(); const [t, r] = await Promise.all([getTranslations("notifications"), db.from("notifications").select("*").eq("user_id", profile.id).eq("channel", "in_app").is("superseded_at", null).order("created_at", { ascending: false }).limit(200)]);
  if (r.error) throw new Error("notifications");
  return <main className="mx-auto grid max-w-3xl gap-6"><div className="flex flex-wrap items-end"><h1 className="text-4xl font-medium tracking-tight md:text-5xl">{t("title")}</h1><Link href="/settings#notifications" className="link ms-auto py-2">{t("choose")}</Link></div><NotificationList notes={r.data as Note[]} /></main>;
}
