import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandForm } from "@/components/brand-form";
import { LanguageToggle } from "@/components/language-toggle";
import { Logo } from "@/components/logo";
import { getProfile } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
export const metadata: Metadata = { title: "Set up your brand" };
export default async function Page() {
  const profile = await getProfile();
  if (profile.client_id) redirect("/wallet");
  if (profile.role === "client" && (await (await supabaseServer()).rpc("accept_invite")).data) redirect("/wallet");
  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 py-6">
      <header className="flex items-center justify-between"><Logo /><LanguageToggle /></header>
      <main className="py-10"><BrandForm /></main>
    </div>
  );
}
