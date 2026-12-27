import "server-only";
import nodemailer from "nodemailer";
import { Resend } from "resend";
import { toDigits, type Digits } from "@/lib/money";
import { creditNotePdf, invoicePdf } from "@/lib/pdf/documents";
import { appUrl } from "@/lib/stripe";
import { supabaseService } from "@/lib/supabase/server";

type Mail = { to: string; subject: string; html: string; attachments?: { filename: string; content: Buffer }[] };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Resend or any SMTP account in production. Without either, local development delivers to the Supabase inbox at :54324. */
export async function sendMail(m: Mail) {
  const from = process.env.EMAIL_FROM || "Coverage IQ <wallet@coverageiq.test>";
  const { RESEND_API_KEY, SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  if ((RESEND_API_KEY || SMTP_HOST) && m.to.endsWith(".test")) return; // demo accounts have no real inbox; sending would only bounce
  if (SMTP_HOST) {
    const port = Number(process.env.SMTP_PORT || 465);
    await nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, requireTLS: port === 587, auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined, connectionTimeout: 10_000, socketTimeout: 15_000 }).sendMail({ from, ...m });
    return;
  }
  if (RESEND_API_KEY) {
    const { error } = await new Resend(RESEND_API_KEY).emails.send({ from, ...m });
    if (error) throw new Error(error.message);
    return;
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("127.0.0.1")) throw new Error("No email account is set");
  const f = /^(.*)<(.+)>$/.exec(from);
  const r = await fetch("http://127.0.0.1:54324/api/v1/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
    From: { Name: f?.[1]?.trim() ?? "", Email: f?.[2] ?? from }, To: [{ Email: m.to }], Subject: m.subject, HTML: m.html, Attachments: m.attachments?.map((a) => ({ Filename: a.filename, Content: a.content.toString("base64") })) }) });
  if (!r.ok) throw new Error(`Local inbox refused the email (${r.status})`);
}

export function layout(items: { title: string; body: string }[], locale: string, cta: { label: string; href: string }) {
  const ar = locale === "ar";
  return `<div dir="${ar ? "rtl" : "ltr"}" lang="${ar ? "ar" : "en"}" style="font-family:Arial,sans-serif;background:#E8E8E8;padding:32px"><div style="max-width:480px;margin:auto;background:#FAFAFA;border-radius:24px;padding:32px;color:#0E0E0E"><p style="font-weight:700;margin:0 0 24px">Coverage IQ</p>${items.map((i) => `<h1 style="font-size:18px;margin:0 0 8px">${esc(i.title)}</h1><p style="font-size:14px;line-height:1.7;color:#5C5C5C;margin:0 0 20px">${esc(i.body)}</p>`).join("")}<p style="margin:24px 0"><a href="${esc(cta.href)}" style="background:#111;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px">${esc(cta.label)}</a></p><p style="font-size:12px;color:#5C5C5C">${ar ? "يمكنك تغيير ما يصلك من الإعدادات." : "Choose what you hear about in Settings."}</p></div></div>`;
}

type Due = { id: string; user_id: string; email: string; locale: string; digits: Digits; kind: string; title: string; body: string; title_ar: string; body_ar: string; data: { topup_id?: string }; digest: boolean };
export async function dispatchEmails() {
  const db = supabaseService();
  const { data, error } = await db.rpc("claim_emails", { p_limit: 100 });
  if (error) { console.error("Email queue:", error.message); return 0; }
  const groups = new Map<string, Due[]>();
  for (const n of data as Due[]) { const k = n.digest ? `digest:${n.user_id}` : n.id; groups.set(k, [...(groups.get(k) ?? []), n]); }
  let sent = 0;
  for (const list of groups.values()) {
    const n = list[0]!; const ar = n.locale === "ar"; const ids = list.map((x) => x.id);
    try {
      const attachments: Mail["attachments"] = [];
      if (n.data.topup_id && n.kind === "topup_success") { const p = await invoicePdf(db, n.data.topup_id); if (p) attachments.push(p); }
      if (n.data.topup_id && n.kind === "topup_refunded") { const p = await creditNotePdf(db, n.data.topup_id); if (p) attachments.push(p); }
      const items = list.map((x) => ({ title: toDigits(ar ? x.title_ar : x.title, x.digits), body: toDigits(ar ? x.body_ar : x.body, x.digits) }));
      await sendMail({ to: n.email, subject: list.length > 1 ? (ar ? "ملخص محفظتك" : "Your wallet round-up") : items[0]!.title, html: layout(items, n.locale, { label: ar ? "افتح محفظتي" : "Open my wallet", href: `${appUrl()}/wallet` }), attachments });
      await db.from("notifications").update({ sent_at: new Date().toISOString(), last_error: null }).in("id", ids);
      sent += list.length;
    } catch (e) { await db.from("notifications").update({ last_error: (e as Error).message.slice(0, 300) }).in("id", ids); console.error("Email failed:", (e as Error).message); }
  }
  return sent;
}
