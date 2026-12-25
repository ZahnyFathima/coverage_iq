import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
/** API routes sit outside the middleware, so each one checks the session itself. RLS still limits what it can read. */
export async function apiUser() {
  const db = await supabaseServer(); const { data: { user } } = await db.auth.getUser();
  if (!user) return null;
  const { data } = await db.from("profiles").select("client_id,locale,digits,role").eq("id", user.id).single();
  return data ? { db, user, profile: data } : null;
}
export const fileResponse = (f: { filename: string; content: Buffer | string }, type = "application/pdf") =>
  new NextResponse(typeof f.content === "string" ? f.content : new Uint8Array(f.content), { headers: { "content-type": type, "content-disposition": `attachment; filename="${f.filename}"`, "cache-control": "private, no-store" } });
export const goSignIn = (req: Request) => NextResponse.redirect(new URL("/sign-in", process.env.APP_URL || req.url));
export function cronAllowed(req: Request) {
  const want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`), got = Buffer.from(req.headers.get("authorization") ?? "");
  return !!process.env.CRON_SECRET && want.length === got.length && timingSafeEqual(want, got);
}
