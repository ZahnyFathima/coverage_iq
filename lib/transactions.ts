import type { SupabaseClient } from "@supabase/supabase-js";
import type { Txn } from "@/lib/types";
export type TxnFilter = { type?: string; from?: string; to?: string; pub?: string };
const GROUPS: Record<string, string[]> = { topups: ["topup_paid", "topup_bonus"], holds: ["hold", "hold_release"], deductions: ["deduction", "perk"], refunds: ["refund", "guarantee_refund", "partial_credit", "topup_refund", "bonus_clawback"], adjustments: ["adjustment_credit", "adjustment_debit"], expiry: ["expiry"] };
export const TXN_GROUPS = Object.keys(GROUPS);
const dubaiDay = (iso: string) => new Date(new Date(iso).getTime() + 4 * 36e5).toISOString().slice(0, 10);
/** Dates are Dubai calendar days, inclusive at both ends. */
export const filterTxns = (rows: Txn[], q: TxnFilter) => rows.filter((r) => (!q.type || GROUPS[q.type]?.includes(r.type)) && (!q.pub || r.publication_id === q.pub) && (!q.from || dubaiDay(r.created_at) >= q.from) && (!q.to || dubaiDay(r.created_at) <= q.to));
export const monthOf = (iso: string) => dubaiDay(iso).slice(0, 7);
/** Quoted, with a guard so spreadsheet apps never run a cell as a formula. */
export const csvCell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;
/** Placement id → when its article was checked, for exports and statements. */
export async function verifiedOn(db: SupabaseClient, client: string): Promise<Record<string, string>> {
  const { data } = await db.from("placements").select("id,verified_at").eq("client_id", client).not("verified_at", "is", null);
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.verified_at]));
}
