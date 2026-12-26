import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
/** How many articles are still being checked, among those the signed-in person may see. */
export async function GET() {
  const db = await supabaseServer(); if (!(await db.auth.getUser()).data.user) return new NextResponse(null, { status: 401 });
  const { count, error } = await db.from("placements").select("id", { count: "exact", head: true }).eq("status", "verifying"); if (error) return new NextResponse(null, { status: 500 });
  return NextResponse.json({ checking: count ?? 0 });
}
