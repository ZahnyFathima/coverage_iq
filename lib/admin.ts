import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { makeFormat } from "@/lib/format";
import { getProfile } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
/** Second check after the middleware. RLS and the functions themselves are the third. */
export const getAdmin = cache(async () => { const profile = await getProfile(); if (profile.role === "client") redirect("/wallet"); return { profile, owner: profile.role === "owner", db: await supabaseServer(), f: makeFormat("en", "latin") }; });
export type ClientRow = { id: string; brand_name: string; sector: string; tier: "member" | "silver" | "gold" | "platinum"; total: number; reserved: number; available: number; low_balance: boolean; last_topup: string | null; next_expiry: string | null; progress: number; created_at: string };
export type Overview = { loaded: number; bonus: number; used: number; discounts: number; owed: number; rewards_cost: number; breakage: number; effective_bp: number; ceiling_bp: number; statuses: Record<string, number> };
export type Addon = { ai_cost: number; checked: number; auto: number; in_review: number; guaranteed: number; issues: number; refunds: number; refunded: number; ended: number; finished: number; restore_hours: number | null; support: number };
