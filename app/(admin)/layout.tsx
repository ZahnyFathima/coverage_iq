import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import en from "@/messages/en.json";
import { AdminNav } from "@/components/admin/nav";
import { Mark } from "@/components/logo";
import { signOut } from "@/lib/auth-actions";
import { getAdmin } from "@/lib/admin";
export const metadata: Metadata = { title: { default: "Admin", template: "%s · Coverage IQ admin" } };
// The admin app is English-first, whatever language the browser last used on the client side.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile, db } = await getAdmin(); const { count } = await db.from("placements").select("id", { count: "exact", head: true }).not("cancellation_requested_at", "is", null);
  return <NextIntlClientProvider locale="en" messages={en}><div dir="ltr" lang="en" className="min-h-dvh md:p-6"><div className="mx-auto max-w-[1480px] p-4 md:min-h-[calc(100dvh-3rem)] md:rounded-shell md:bg-shell/80 md:p-8 md:shadow-float"><header className="mb-6 grid gap-4"><div className="flex items-center gap-3"><Mark /><span className="text-base font-semibold">Coverage IQ admin</span><span className="ms-auto hidden text-muted sm:block">{profile.full_name} · {profile.role}</span><form action={signOut}><button className="link min-h-11 px-2">Sign out</button></form></div><AdminNav requests={count ?? 0} /></header><main>{children}</main></div></div></NextIntlClientProvider>;
}
