import { NextResponse } from "next/server";
import { cronAllowed } from "@/lib/api";
import { dispatchEmails } from "@/lib/notifications/email";
import { supabaseService } from "@/lib/supabase/server";
import { runAutoTopup } from "@/lib/topups";
export const maxDuration = 60;
export async function GET(req: Request) {
  if (!cronAllowed(req)) return NextResponse.json({ error: "forbidden" }, { status: 401 });
  const db = supabaseService(); const r = await db.rpc("run_nudges");
  if (r.error) { console.error(r.error); return NextResponse.json({ error: "failed" }, { status: 500 }); }
  const { data } = await db.from("clients").select("id").eq("auto_topup_enabled", true);
  for (const c of data ?? []) await runAutoTopup(c.id);
  return NextResponse.json({ clients: r.data, emails: await dispatchEmails() });
}
