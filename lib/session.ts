import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import type { Digits, Locale } from "@/lib/money";

export type Profile = { id: string; email: string; full_name: string | null; role: "client" | "admin" | "owner"; client_id: string | null; locale: Locale; digits: Digits };
export type Summary = {
  total: number; reserved: number; available: number; tier: "member" | "silver" | "gold" | "platinum"; progress: number;
  next_tier: string | null; next_threshold: number | null; to_go: number | null; unlock: string | null; unlock_ar: string | null; near: boolean;
  low_balance: boolean; low_balance_line: number; expiring: { expires_at: string; amount: number }[]; funded: boolean;
};

export const getProfile = cache(async () => {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");
  const { data, error } = await db.from("profiles").select("id,email,full_name,role,client_id,locale,digits").eq("id", user.id).single();
  if (error) throw new Error("profile");
  return data as Profile;
});

/** The signed-in client, or a redirect to finish onboarding. */
export const getClient = cache(async () => {
  const profile = await getProfile();
  if (!profile.client_id) redirect("/onboarding");
  const db = await supabaseServer();
  const [client, summary] = await Promise.all([
    db.from("clients").select("*").eq("id", profile.client_id).single(),
    db.rpc("wallet_summary", { p_client_id: profile.client_id }),
  ]);
  if (client.error || summary.error) throw new Error("wallet");
  return { profile, client: client.data, summary: summary.data as Summary, db };
});
