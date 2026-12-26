import "server-only";
import path from "node:path";
import { Document, Font, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { SupabaseClient } from "@supabase/supabase-js";
import { makeFormat } from "@/lib/format";
import { formatNumber, formatPct } from "@/lib/money";
import type { Txn } from "@/lib/types";

const font = (s: string, w: number) => path.join(process.cwd(), "node_modules/@fontsource/ibm-plex-sans-arabic/files", `ibm-plex-sans-arabic-${s}-${w}-normal.woff`);
for (const [family, set] of [["Latin", "latin"], ["Arabic", "arabic"]] as const) Font.register({ family, fonts: [{ src: font(set, 400) }, { src: font(set, 600), fontWeight: 600 }] });
Font.registerHyphenationCallback((w) => [w]);

// Placeholders until Coverage IQ supplies its registered details.
const SELLER = { name: "Coverage IQ FZ-LLC (placeholder)", address: "Dubai Media City, Dubai, UAE (placeholder)", trn: process.env.COVERAGE_IQ_TRN || "Not set" };
const s = StyleSheet.create({
  page: { padding: 44, fontFamily: ["Latin", "Arabic"], fontSize: 9.5, color: "#0E0E0E", lineHeight: 1.5 }, row: { flexDirection: "row", justifyContent: "space-between" },
  bold: { fontWeight: 600 }, muted: { color: "#5C5C5C" }, box: { marginTop: 24, borderTop: "1 solid #DADADA", paddingTop: 10 }, line: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, borderBottom: "0.5 solid #DADADA" },
});
const Ar = ({ children, size = 9.5, bold }: { children: string; size?: number; bold?: boolean }) => <Text style={{ fontFamily: ["Arabic", "Latin"], direction: "rtl", textAlign: "right", fontSize: size, fontWeight: bold ? 600 : 400 }}>{children}</Text>;
const Head = ({ en, ar }: { en: string; ar: string }) => <View style={s.row}><Text style={[s.bold, { fontSize: 20 }]}>{en}</Text><Ar size={18} bold>{ar}</Ar></View>;
const Line = ({ en, ar, value, bold }: { en: string; ar: string; value: string; bold?: boolean }) => <View style={s.line}><Text style={[{ width: "45%" }, bold ? s.bold : {}]}>{en}</Text><View style={{ width: "30%" }}><Ar bold={bold}>{ar}</Ar></View><Text style={[{ width: "25%", textAlign: "right" }, bold ? s.bold : {}]}>{value}</Text></View>;
const Party = ({ title, ar, lines }: { title: string; ar: string; lines: (string | null | undefined)[] }) => <View style={{ width: "47%" }}><View style={s.row}><Text style={s.muted}>{title}</Text><Ar>{ar}</Ar></View>{lines.filter(Boolean).map((l, i) => <Text key={i} style={i === 0 ? s.bold : {}}>{l}</Text>)}</View>;
const f = makeFormat("en", "latin");
type File = { filename: string; content: Buffer };

/** Pass a client that is allowed to see the top-up: the signed-in user's, or the service client for email. */
export async function invoicePdf(db: SupabaseClient, topupId: string): Promise<File | null> {
  const { data: t } = await db.from("topups").select("*, clients(brand_name,trn,billing_address)").eq("id", topupId).in("status", ["paid", "refunded"]).maybeSingle();
  if (!t?.invoice_number) return null;
  const pack = t.package[0].toUpperCase() + t.package.slice(1); const vat = formatPct(Math.round((t.vat_fils * 10000) / t.amount_fils));
  return { filename: `${t.invoice_number}.pdf`, content: await renderToBuffer(
    <Document title={`Tax Invoice ${t.invoice_number}`}><Page size="A4" style={s.page}><Head en="Tax Invoice" ar="فاتورة ضريبية" />
      <View style={{ marginTop: 12 }}><Text>Invoice number: <Text style={s.bold}>{t.invoice_number}</Text></Text><Text>Issue date: {f.date(t.paid_at)}</Text></View>
      <View style={[s.row, s.box]}><Party title="From" ar="من" lines={[SELLER.name, SELLER.address, `TRN: ${SELLER.trn}`]} /><Party title="Bill to" ar="إلى" lines={[t.clients.brand_name, t.clients.billing_address, t.clients.trn && `TRN: ${t.clients.trn}`]} /></View>
      <View style={s.box}><View style={s.line}><Text style={s.muted}>Description</Text><Text style={s.muted}>Amount (AED)</Text></View>
        <Line en={`Prepaid media credit — ${pack}`} ar="رصيد إعلامي مسبق الدفع" value={formatNumber(t.amount_fils)} />
        {t.bonus_fils > 0 && <Line en={`Bonus credit AED ${formatNumber(t.bonus_fils)} — no charge`} ar="رصيد إضافي دون مقابل" value="0.00" />}</View>
      <View style={{ marginTop: 18, marginLeft: "30%" }}><Line en="Subtotal" ar="المجموع الفرعي" value={formatNumber(t.amount_fils)} /><Line en={`VAT ${vat}`} ar="ضريبة القيمة المضافة" value={formatNumber(t.vat_fils)} /><Line bold en="Total paid (AED)" ar="الإجمالي المدفوع" value={formatNumber(t.amount_fils + t.vat_fils)} /></View>
      <Text style={[s.muted, { marginTop: 28 }]}>VAT is accounted for on this payment. Placements paid from this credit carry no further VAT.</Text></Page></Document>) };
}

export async function creditNotePdf(db: SupabaseClient, topupId: string): Promise<File | null> {
  const { data: n } = await db.from("credit_notes").select("*, clients(brand_name,trn,billing_address), topups(invoice_number,paid_at)").eq("topup_id", topupId).maybeSingle();
  if (!n) return null;
  return { filename: `${n.number}.pdf`, content: await renderToBuffer(
    <Document title={`Tax Credit Note ${n.number}`}><Page size="A4" style={s.page}><Head en="Tax Credit Note" ar="إشعار دائن ضريبي" />
      <View style={{ marginTop: 12 }}><Text>Credit note number: <Text style={s.bold}>{n.number}</Text></Text><Text>Issue date: {f.date(n.created_at)}</Text><Text>Original invoice: {n.topups.invoice_number} ({f.date(n.topups.paid_at)})</Text></View>
      <View style={[s.row, s.box]}><Party title="From" ar="من" lines={[SELLER.name, SELLER.address, `TRN: ${SELLER.trn}`]} /><Party title="Credit to" ar="إلى" lines={[n.clients.brand_name, n.clients.billing_address, n.clients.trn && `TRN: ${n.clients.trn}`]} /></View>
      <View style={s.box}><Line en="Prepaid media credit refunded" ar="رصيد إعلامي مسترد" value={formatNumber(n.amount_fils)} /><Line en="VAT reversed" ar="ضريبة القيمة المضافة المستردة" value={formatNumber(n.vat_fils)} /><Line bold en="Total refunded (AED)" ar="إجمالي المبلغ المسترد" value={formatNumber(n.amount_fils + n.vat_fils)} /></View>
      <Text style={[s.muted, { marginTop: 20 }]}>Bonus credit removed: AED {formatNumber(n.clawback_fils)}.{n.bonus_used_fils > 0 ? ` Bonus already used and taken off the refund: AED ${formatNumber(n.bonus_used_fils)}.` : ""}</Text></Page></Document>) };
}

const LABEL: Record<string, string> = { topup_paid: "Top-up", topup_bonus: "Bonus credit", hold: "Reserved", hold_release: "Reservation released", deduction: "Placement live", refund: "Placement refunded", guarantee_refund: "Guarantee refund", partial_credit: "Partial credit", adjustment_credit: "Credit added", adjustment_debit: "Credit removed", bonus_clawback: "Bonus removed", expiry: "Credit expired", perk: "Free placement (voucher)", topup_refund: "Top-up refunded" };
export async function statementPdf(brand: string, month: string, rows: Txn[], opening: number, verified: Record<string, string> = {}): Promise<File> {
  const list = [...rows].reverse(); const closing = list.at(-1)?.balance_fils ?? opening;
  const discounts = list.reduce((a, r) => a + (r.type === "deduction" ? (r.breakdown.discount ?? 0) : r.type === "refund" || r.type === "guarantee_refund" ? -(r.breakdown.discount ?? 0) : 0), 0);
  const label = f.month(`${month}-15T00:00:00Z`);
  return { filename: `coverage-iq-statement-${month}.pdf`, content: await renderToBuffer(
    <Document title={`Statement ${label}`}><Page size="A4" style={s.page}><Head en="Wallet statement" ar="كشف حساب المحفظة" /><Text style={{ marginTop: 10 }}>{brand} · {label}</Text>
      <View style={s.box}><Line en="Opening balance" ar="الرصيد الافتتاحي" value={formatNumber(opening)} /><Line en="Closing balance" ar="الرصيد الختامي" value={formatNumber(closing)} bold /><Line en="Discounts received" ar="الخصومات" value={formatNumber(discounts)} /></View>
      <View style={s.box}><View style={s.line}><Text style={[s.muted, { width: "16%" }]}>Date</Text><Text style={[s.muted, { width: "48%" }]}>Movement</Text><Text style={[s.muted, { width: "18%", textAlign: "right" }]}>AED</Text><Text style={[s.muted, { width: "18%", textAlign: "right" }]}>Balance</Text></View>
        {list.length === 0 && <Text style={{ marginTop: 8 }}>No activity this month.</Text>}
        {list.map((r) => <View key={r.id} style={s.line} wrap={false}><Text style={{ width: "16%" }}>{f.day(r.created_at)}</Text><Text style={{ width: "48%" }}>{LABEL[r.type]}{r.publication ? ` · ${r.publication}` : ""}{r.type === "deduction" && verified[r.placement_id ?? ""] ? ` · receipt, checked ${f.day(verified[r.placement_id!]!)}` : ""}</Text><Text style={{ width: "18%", textAlign: "right" }}>{formatNumber(r.amount_fils)}</Text><Text style={{ width: "18%", textAlign: "right" }}>{formatNumber(r.balance_fils)}</Text></View>)}</View>
      <Text style={[s.muted, { marginTop: 16 }]}>Reservations move credit from available to reserved, so they don&apos;t change the balance.</Text></Page></Document>) };
}
