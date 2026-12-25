import { NextResponse } from "next/server";
import { cronAllowed } from "@/lib/api";
import { dispatchEmails } from "@/lib/notifications/email";
import { supabaseService } from "@/lib/supabase/server";
export const maxDuration = 60;
export async function GET(req: Request) {
  if (!cronAllowed(req)) return NextResponse.json({ error: "forbidden" }, { status: 401 });
  const db = supabaseService();
  const expired = await db.rpc("expire_lots"); const drift = await db.rpc("check_balances");
  if (expired.error || drift.error) { console.error(expired.error ?? drift.error); return NextResponse.json({ error: "failed" }, { status: 500 }); }
  if (drift.data.length) console.error("BALANCE DRIFT", JSON.stringify(drift.data));
  return NextResponse.json({ ...expired.data, drift: drift.data.length, emails: await dispatchEmails() }, { status: drift.data.length ? 500 : 200 });
}
