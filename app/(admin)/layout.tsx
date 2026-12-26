import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import en from "@/messages/en.json";
import { AdminNav } from "@/components/admin/nav";
import { Assistant } from "@/components/assistant/panel";
import { Poster } from "@/components/logo";
import { signOut } from "@/lib/auth-actions";
import { getAdmin } from "@/lib/admin";
import { getPublicRules } from "@/lib/rules/public";
export const metadata: Metadata = { title: { default: "Admin", template: "%s · Coverage IQ admin" } };
// The admin app is English-first, whatever language the browser last used on the client side.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile, db } = await getAdmin(); const n = (t: string) => db.from(t).select("id", { count: "exact", head: true });
  const [refunds, review, issues, support, rules] = await Promise.all([n("placements").not("cancellation_requested_at", "is", null), n("placements").eq("status", "needs_review"), n("placements").in("guarantee_status", ["issue_detected", "restoring"]), n("support_messages").eq("status", "open"), getPublicRules()]);
  return <NextIntlClientProvider locale="en" messages={en}><div dir="ltr" lang="en" className="app-shell min-h-dvh"><div className="mx-auto max-w-[1480px] p-4 md:px-8 md:py-6"><header className="mb-6 lg:mb-10"><div className="flex items-center gap-3"><Poster /><span className="text-base font-semibold">Coverage IQ admin</span><span className="ms-auto hidden text-muted sm:block">{profile.full_name} · {profile.role}</span><form action={signOut}><button className="pill">Sign out</button></form></div></header><div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10"><div className="min-w-0 lg:sticky lg:top-6"><AdminNav counts={{ "/refunds": refunds.count ?? 0, "/review": review.count ?? 0, "/guarantee": issues.count ?? 0, "/support": support.count ?? 0 }} /></div><main className={rules.features.assistant ? "min-w-0 pb-20" : "min-w-0"}>{children}</main></div>{rules.features.assistant && <Assistant admin />}</div></div></NextIntlClientProvider>;
}
