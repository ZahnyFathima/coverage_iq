"use server";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { failure } from "@/lib/errors";
import { supabaseServer } from "@/lib/supabase/server";

export type FormState = { error?: string; sent?: string; fields?: Record<string, string> } | null;
const email = z.string().trim().toLowerCase().email();
const password = z.string().min(8).max(72);
/** Only same-site paths, so a crafted link can't send people elsewhere after sign-in. */
const safeNext = (v: unknown) => (typeof v === "string" && /^\/(?![/\\])/.test(v) ? v : "/wallet");

function authError(e: { code?: string; status?: number; message: string }): string {
  if (e.code === "invalid_credentials") return "bad_login";
  if (e.code === "email_not_confirmed") return "email_not_confirmed";
  if (e.code === "same_password") return "same_password";
  if (e.code === "weak_password") return "password_short";
  if (e.code === "user_already_exists") return "account_exists";
  if (e.status === 429) return "too_many";
  return failure(e).error;
}

export async function signIn(_: FormState, f: FormData): Promise<FormState> {
  const fields = { email: String(f.get("email") ?? "") };
  const p = z.object({ email, password: z.string().min(1) }).safeParse(Object.fromEntries(f));
  if (!p.success) return { error: "bad_login", fields };
  const db = await supabaseServer();
  const { error } = await db.auth.signInWithPassword(p.data);
  if (error) return { error: authError(error), fields };
  redirect(safeNext(f.get("next")));
}

export async function sendMagicLink(_: FormState, f: FormData): Promise<FormState> {
  const p = email.safeParse(f.get("email"));
  if (!p.success) return { error: "bad_email" };
  const { error } = await (await supabaseServer()).auth.signInWithOtp({ email: p.data, options: { shouldCreateUser: false } });
  if (error && error.code !== "otp_disabled" && error.code !== "user_not_found") return { error: authError(error) };
  return { sent: p.data };
}

export async function signUp(_: FormState, f: FormData): Promise<FormState> {
  const fields = { email: String(f.get("email") ?? ""), full_name: String(f.get("full_name") ?? "") };
  const e = email.safeParse(fields.email), pw = password.safeParse(f.get("password")), name = z.string().trim().min(1).max(120).safeParse(fields.full_name);
  if (!name.success) return { error: "name_required", fields };
  if (!e.success) return { error: "bad_email", fields };
  if (!pw.success) return { error: "password_short", fields };
  const { data, error } = await (await supabaseServer()).auth.signUp({ email: e.data, password: pw.data, options: { data: { full_name: name.data, locale: await getLocale() } } });
  if (error) return { error: authError(error), fields };
  if (data.session) redirect("/onboarding"); // email confirmation is switched off in Supabase
  return { sent: e.data };
}

export async function requestReset(_: FormState, f: FormData): Promise<FormState> {
  const p = email.safeParse(f.get("email"));
  if (!p.success) return { error: "bad_email" };
  const { error } = await (await supabaseServer()).auth.resetPasswordForEmail(p.data);
  if (error) return { error: authError(error) };
  return { sent: p.data }; // same answer whether or not the account exists
}

export async function updatePassword(_: FormState, f: FormData): Promise<FormState> {
  const p = password.safeParse(f.get("password"));
  if (!p.success) return { error: "password_short" };
  if (f.get("password") !== f.get("confirm")) return { error: "password_mismatch" };
  const { error } = await (await supabaseServer()).auth.updateUser({ password: p.data });
  if (error) return { error: authError(error) };
  redirect("/wallet");
}

export async function signOut() {
  await headers();
  await (await supabaseServer()).auth.signOut({ scope: "local" });
  (await cookies()).delete("intro"); // the next sign-in gets the opening again
  redirect("/sign-in");
}

/** "Name, Other name" in either language's comma. */
const names = (max: number, why: string) => z.string().max(1000, why).default("").transform((v) => [...new Set(v.split(/[,،\n]/).map((x) => x.trim()).filter(Boolean))]).refine((v) => v.length <= max && v.every((x) => x.length <= 80), why);
const brand = z.object({
  brand_name: z.string().trim().min(1, "brand_required").max(120, "brand_required"), brand_name_ar: z.string().trim().max(120).default(""),
  sector: z.enum(["beauty", "fintech", "fnb", "retail", "real_estate", "tech", "lifestyle"], { message: "sector_required" }),
  market: z.array(z.enum(["UAE", "KSA", "GCC"])).min(1, "market_required"),
  trn: z.string().trim().regex(/^(\d{15})?$/, "trn_invalid"), billing_address: z.string().trim().max(500).default(""),
  brand_aliases: names(10, "aliases_max"), competitors: names(5, "competitors_max"),
  website: z.string().trim().max(300).default("").transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v)).refine((v) => !v || /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v), "website_invalid"),
});
export async function createBrand(_: FormState, f: FormData): Promise<FormState> {
  const fields = Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const p = brand.safeParse({ ...fields, market: f.getAll("market") });
  if (!p.success) return { error: p.error.issues[0]!.message, fields };
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in?next=/onboarding");
  let logo_url: string | null = null;
  const logo = f.get("logo");
  if (logo instanceof File && logo.size > 0) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(logo.type) || logo.size > 1048576) return { error: "logo_invalid", fields };
    const path = `${user.id}/${crypto.randomUUID()}.${logo.type.split("/")[1]}`;
    const up = await db.storage.from("logos").upload(path, logo, { contentType: logo.type });
    if (up.error) return { error: "logo_invalid", fields };
    logo_url = db.storage.from("logos").getPublicUrl(path).data.publicUrl;
  }
  const d = p.data; const press = { brand_aliases: d.brand_aliases, competitors: d.competitors, website: d.website || null };
  if (f.get("mode") === "edit") {
    const { data: me } = await db.from("profiles").select("client_id").eq("id", user.id).single();
    const { error } = await db.from("clients").update({ brand_name: d.brand_name, brand_name_ar: d.brand_name_ar || null, sector: d.sector, market: d.market, trn: d.trn || null, billing_address: d.billing_address || null, ...press, ...(logo_url ? { logo_url } : {}) }).eq("id", me?.client_id);
    if (error) return { error: failure(error).error, fields };
    revalidatePath("/", "layout");
    return { sent: "saved" };
  }
  const { error } = await db.rpc("create_brand", { p_brand_name: d.brand_name, p_brand_name_ar: d.brand_name_ar, p_sector: d.sector, p_market: d.market, p_logo_url: logo_url, p_trn: d.trn, p_billing_address: d.billing_address });
  if (error) return { error: failure(error).error, fields };
  const { data: mine } = await db.from("profiles").select("client_id").eq("id", user.id).single();
  if (mine?.client_id && (d.website || d.brand_aliases.length || d.competitors.length)) { const r = await db.from("clients").update(press).eq("id", mine.client_id); if (r.error) console.error("Brand details not saved", r.error.message); }
  redirect("/top-up?welcome=1");
}
