import { NextResponse } from "next/server";
import { apiUser } from "@/lib/api";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await apiUser(); if (!u) return NextResponse.json({ status: "signed_out" }, { status: 401 });
  const { data } = await u.db.from("topups").select("status").eq("id", (await params).id).maybeSingle();
  return NextResponse.json({ status: data?.status ?? "missing" }, { headers: { "cache-control": "no-store" } });
}
