import { NextResponse } from "next/server";
import { apiUser, fileResponse, goSignIn } from "@/lib/api";
import { statementPdf } from "@/lib/pdf/documents";
import { monthOf, verifiedOn } from "@/lib/transactions";
import type { Txn } from "@/lib/types";
export async function GET(req: Request) {
  const u = await apiUser(); if (!u?.profile.client_id) return goSignIn(req);
  const month = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Choose a month first." }, { status: 400 });
  const [tx, c, v] = await Promise.all([u.db.rpc("transactions", { p_client_id: u.profile.client_id }), u.db.from("clients").select("brand_name").eq("id", u.profile.client_id).single(), verifiedOn(u.db, u.profile.client_id)]);
  if (tx.error || c.error) return NextResponse.json({ error: "We couldn't build the statement. Please try again." }, { status: 500 });
  const all = tx.data as Txn[]; // newest first
  return fileResponse(await statementPdf(c.data.brand_name, month, all.filter((r) => monthOf(r.created_at) === month), all.find((r) => monthOf(r.created_at) < month)?.balance_fils ?? 0, v));
}
