import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";

const TYPES = ["signup", "email", "recovery", "magiclink", "confirmation"];
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const type = q.get("type") ?? ""; const token_hash = q.get("token_hash"); const next = q.get("next") ?? "/wallet";
  const to = (p: string) => NextResponse.redirect(new URL(p, process.env.APP_URL || req.url));
  if (!token_hash || !TYPES.includes(type)) return to("/sign-in?problem=link");
  const { error } = await (await supabaseServer()).auth.verifyOtp({ token_hash, type: (type === "confirmation" ? "signup" : type) as EmailOtpType });
  if (error) return to("/sign-in?problem=link");
  return to(/^\/(?![/\\])/.test(next) ? next : "/wallet");
}
