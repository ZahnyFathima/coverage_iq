import { getTranslations } from "next-intl/server";
import { NextResponse } from "next/server";
import { apiUser, fileResponse, goSignIn } from "@/lib/api";
import { toDecimal } from "@/lib/money";
import { csvCell, filterTxns, verifiedOn } from "@/lib/transactions";
import type { Txn } from "@/lib/types";
export async function GET(req: Request) {
  const u = await apiUser(); if (!u?.profile.client_id) return goSignIn(req);
  const q = Object.fromEntries(new URL(req.url).searchParams);
  const { data, error } = await u.db.rpc("transactions", { p_client_id: u.profile.client_id });
  if (error) return NextResponse.json({ error: "We couldn't build the export. Please try again." }, { status: 500 });
  const checked = await verifiedOn(u.db, u.profile.client_id); const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Dubai", dateStyle: "short" }); const base = process.env.APP_URL || new URL(req.url).origin;
  const t = await getTranslations("transactions"); const ar = u.profile.locale === "ar";
  const when = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Dubai", dateStyle: "short", timeStyle: "short" });
  const rows = filterTxns(data as Txn[], q).map((r) => [when.format(new Date(r.created_at)), t(`type.${r.type}`), (ar ? r.publication_ar : r.publication) ?? "", toDecimal(r.amount_fils), r.type === "deduction" ? toDecimal(r.breakdown.discount ?? 0) : "0.00", toDecimal(r.balance_fils), r.invoice_number ?? "", r.reason ?? "", ...(r.type === "deduction" && r.placement_id && checked[r.placement_id] ? [day.format(new Date(checked[r.placement_id]!)), `${base}/placements#${r.placement_id}`] : ["", ""])]);
  const head = ["date", "movement", "publication", "amount", "discount", "balance", "invoice", "reason", "verified", "receipt"].map((k) => t(`csv.${k}`));
  return fileResponse({ filename: "coverage-iq-transactions.csv", content: "\uFEFF" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") }, "text/csv; charset=utf-8");
}
