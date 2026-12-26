/**
 * pnpm db:seed: resets the database and rebuilds the demo data through the same functions the app uses,
 * so every seeded balance has a real ledger behind it.
 */
import { config } from "dotenv";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { demoArticles } from "./demo-articles";
import { publications } from "./publications";
import { paragraphs } from "../lib/demo-press";
import type { Card } from "../lib/assistant/cards";
import type { AiFinding } from "../lib/ai/prompts/coverage-v1";
import { buildReceipt, needsAi, type BriefItem } from "../lib/verification/decide";
import { hash } from "../lib/verification/text";

// SEED_ENV=.env.online seeds the online database. Only that file is read, so the two can never be mixed up.
const envFile = process.env.SEED_ENV || ".env.local";
config({ path: envFile, quiet: true, override: true });
const env = (k: string) => { const v = process.env[k]; if (!v) { console.error(`Missing ${k} in ${envFile}`); process.exit(1); } return v; };
const dbUrl = env("SUPABASE_DB_URL");
const local = /@(127\.0\.0\.1|localhost)[:/]/.test(dbUrl);
if (!local && process.env.SEED_CONFIRM !== "wipe") {
  console.error("This wipes every client, top-up and placement in a remote database. Re-run with SEED_CONFIRM=wipe if you mean it.");
  process.exit(1);
}
pg.types.setTypeParser(20, Number);
const db = new pg.Client({ connectionString: dbUrl, ssl: local ? undefined : { rejectUnauthorized: false } });
const auth = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } }).auth.admin;
const one = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows[0];
const aed = (n: number) => n * 100;
const now = new Date();
const ago = (days: number, hours = 0) => new Date(now.getTime() - days * 864e5 - hours * 36e5);
const months = (n: number, day: number) => { const d = new Date(now); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n); d.setUTCDate(day); d.setUTCHours(7, 0, 0, 0); return d; };
const plus = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);
const at = (d: Date) => db.query("select set_config('app.now', $1, true)", [d.toISOString()]);
const emails = { maha: "client@coverageiq.test", qirsh: "qirsh@coverageiq.test", dune: "dune@coverageiq.test", admin: "admin@coverageiq.test", owner: "owner@coverageiq.test" };

async function main() {
  await db.connect();
  const { data } = await auth.listUsers({ perPage: 1000 });
  const old = data.users.filter((u) => u.email?.endsWith("@coverageiq.test"));

  await db.query("begin");
  // Launch rules, with the coverage checks, guarantee and assistant switched on for the demo.
  const rules = (await one("select data from rules where data ? 'features' order by version limit 1")).data;
  rules.features = { coverage_match: true, guarantee: true, assistant: true };
  const tables = ["ledger_entries", "lot_movements", "audit_log"];
  for (const t of tables) await db.query(`alter table ${t} disable trigger user`);
  await db.query("update profiles set client_id = null");
  await db.query(`truncate jobs, guarantee_events, coverage_checks, article_snapshots, brief_items, support_messages, assistant_messages, assistant_conversations, demo_articles, clients, topups, credit_notes, credit_lots, ledger_entries, lot_movements, holds, placements, vouchers, notifications, notification_prefs,
    shortlist, invites, audit_log, promo_codes, offers, publications, rules, invoice_counter, stripe_events restart identity cascade`);
  for (const t of tables) await db.query(`alter table ${t} enable trigger user`);
  await db.query("insert into rules (data, note, is_current) values ($1, 'Launch defaults', true)", [rules]);
  await db.query("commit");

  // Truncating clients cascades to profiles, so every demo login is recreated.
  for (const u of old) await auth.deleteUser(u.id);
  await db.query("insert into profiles (id, email) select id, email from auth.users on conflict do nothing");
  const uid: Record<string, string> = {};
  for (const [k, email] of Object.entries(emails)) {
    const password = env(k === "admin" ? "SEED_ADMIN_PASSWORD" : k === "owner" ? "SEED_OWNER_PASSWORD" : "SEED_CLIENT_PASSWORD");
    const names: Record<string, string> = { maha: "Noor Haddad", qirsh: "Sami Rahman", dune: "Lina Farouk", admin: "Dana Aziz", owner: "Coverage IQ Owner" };
    const r = await auth.createUser({ email, password, email_confirm: true, user_metadata: { full_name: names[k] } });
    if (r.error) throw r.error;
    uid[k] = r.data.user.id;
  }

  await db.query("begin");
  for (const role of ["admin", "owner"]) await db.query("update profiles set role = $2 where id = $1", [uid[role], role]);
  await at(months(14, 1));
  for (const p of publications) await one("select upsert_publication($1, $2)", [JSON.stringify(p), uid.owner]);
  await one("select upsert_promo($1, $2)", [JSON.stringify({ code: "LAUNCH5", kind: "placement_pct", value_bp: 500, max_uses: 100 }), uid.owner]);
  await one("select upsert_promo($1, $2)", [JSON.stringify({ code: "GROW5", kind: "topup_bonus_pct", value_bp: 500, allowed_packages: ["starter"] }), uid.owner]);

  for (const a of demoArticles) await db.query("insert into demo_articles (slug, title, body, language) values ($1,$2,$3,$4)", [a.slug, a.title, a.body, a.language]);
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  type Order = { kind: string; text: string }[]; type Quote = { met: string | null; note?: string };
  const press = async (id: string, aliases: string[], competitors: string[], website: string) => db.query("update clients set brand_aliases=$2, competitors=$3, website=$4 where id=$1", [id, aliases, competitors, website]);
  /** Publishes a demo article and stores the receipt its text earns. The quotes are checked by the same code as a real check; only the reading was done by hand, so the model is recorded as "seed". */
  const publish = async (d: Date, p: { id: string }, slug: string, order: Order, quotes: Record<string, Quote>, extra: Partial<AiFinding> = {}) => {
    const a = demoArticles.find((x) => x.slug === slug)!; await at(d); await db.query("select app.set_brief($1,$2,null,false)", [p.id, JSON.stringify([...order, { kind: "language", text: a.language }])]);
    await one("select mark_published($1,$2,$3)", [p.id, `${base}/demo-press/${slug}`, uid.admin]); await db.query("update jobs set status = 'done' where placement_id = $1", [p.id]);
    const items = (await db.query("select code, kind, text, required from brief_items where placement_id = $1 order by code", [p.id])).rows as BriefItem[]; const c = await one("select c.* from clients c join placements p on p.client_id = c.id where p.id = $1", [p.id]);
    const parts = paragraphs(a.body); const text = parts.map((x) => x.map((y) => (typeof y === "string" ? y : y.text)).join("")).join("\n"); const links = parts.flat().flatMap((x) => (typeof x === "string" ? [] : [x.href]));
    const found: AiFinding = { items: items.filter(needsAi).map((i) => { const q = quotes[i.code]!; return { code: i.code, status: q.met ? "met" as const : "not_met" as const, evidence: q.met, note: q.note ?? "" }; }), sentiment: "positive", sentiment_quote: null, competitors: [], sponsored: false, summary: "", ...extra };
    const { receipt, outcome, log } = buildReceipt(items, { title: a.title, text, links }, c, [found, found]); if (log.length) throw new Error(`Seed quote not in ${slug}: ${log}`);
    const later = new Date(d.getTime() + 60_000); await at(later); const s = await one("insert into article_snapshots (client_id, placement_id, url, final_url, http_status, title, text, links, sha256) values ($1,$2,$3,$3,200,$4,$5,$6,$7) returning id", [c.id, p.id, `${base}/demo-press/${slug}`, a.title, text, links, hash(text)]);
    const k = await one("insert into coverage_checks (client_id, placement_id, snapshot_id, trigger, receipt, outcome, model, runs) values ($1,$2,$3,'golive',$4,$5,'seed',2) returning id", [c.id, p.id, s.id, JSON.stringify(receipt), outcome]);
    await one(outcome === "pass" ? "select confirm_live($1,$2)" : "select send_to_review($1,$2)", [p.id, outcome === "pass" ? k.id : "items"]); return { outcome, receipt, check: k.id as string, snapshot: s.id as string, at: later };
  };
  const look = async (d: Date, p: { id: string }) => { await at(d); await one("select guarantee_ok($1)", [p.id]); };
  const watch = async (d: Date) => { await at(d); await one("select run_watchdog()"); await db.query("update jobs set status = 'done' where status = 'queued'"); };
  const secured = async (d: Date, c: string, user: string, name: string, brief: string) => { const p = await request(d, c, user, name, brief); await advance(new Date(d.getTime() + 2 * 864e5), p, "pitching"); await advance(new Date(d.getTime() + 5 * 864e5), p, "secured"); return p; };

  const client = async (key: string, name: string, ar: string, sector: string, market: string[], address: string, created: Date) => {
    await at(created);
    const { id } = await one("insert into clients (brand_name, brand_name_ar, sector, market, billing_address, trn, account_lead_id) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [name, ar, sector, market, address, "100000000000000", uid.admin]);
    await db.query("update profiles set client_id = $2 where id = $1", [uid[key], id]);
    return id as string;
  };
  const pub = async (name: string) => (await one("select id from publications where name = $1", [name])).id;
  const topup = async (d: Date, c: string, user: string, pack: string) => {
    await at(d);
    const t = await one("select * from create_topup($1, $2, null, null, false, $3)", [c, pack, user]);
    await one("select credit_topup($1, null)", [t.id]);
  };
  const request = async (d: Date, c: string, user: string, name: string, brief: string, voucher: string | null = null) => {
    await at(d);
    return one("select * from request_placement($1,$2,null,$3,$4,null,$5)", [c, await pub(name), voucher, brief, user]);
  };
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
  const advance = async (d: Date, p: { id: string }, status: string, name = "") => {
    await at(d);
    await one("select advance_placement($1,$2,$3,null,$4,$5)", [p.id, status, status === "live" ? `https://example.com/${slug(name)}/story` : null, status === "live" ? 45000 : null, uid.admin]);
  };
  const live = async (d: Date, c: string, user: string, name: string, brief: string, voucher: string | null = null) => {
    const p = await request(d, c, user, name, brief, voucher);
    await advance(new Date(d.getTime() + 2 * 864e5), p, "pitching");
    await advance(new Date(d.getTime() + 5 * 864e5), p, "secured");
    await advance(new Date(d.getTime() + 9 * 864e5), p, "live", name);
    return p;
  };

  // Dune Roastery: AED 1,200 left, expiring in 25 days, one placement saved for later.
  const lastYear = new Date(now); lastYear.setUTCFullYear(lastYear.getUTCFullYear() - 1); lastYear.setUTCDate(lastYear.getUTCDate() + 25);
  const dune = await client("dune", "Dune Roastery", "محمصة ديون", "fnb", ["UAE"], "Al Maryah Island, Abu Dhabi, UAE", lastYear);
  await press(dune, ["Dune Coffee", "محمصة ديون للقهوة"], ["Sable Coffee", "Northbound Roasters"], "https://duneroastery.example");
  await topup(lastYear, dune, uid.dune!, "starter");
  await live(plus(lastYear, 5), dune, uid.dune!, "Arabian Business", "How a local roaster is supplying the capital's best hotels.");
  await live(plus(lastYear, 16), dune, uid.dune!, "Al Bayan", "The return of Emirati coffee rituals, with our head roaster.");

  // Qirsh: Gold, months of history, one refund, one adjustment, one voucher used.
  const qirsh = await client("qirsh", "Qirsh", "قرش", "fintech", ["UAE", "KSA"], "DIFC Innovation Hub, Dubai, UAE", months(6, 2));
  await press(qirsh, ["Qirsh app", "تطبيق قرش"], ["Hassala", "Dirhamly"], "https://qirsh.example");
  const q = (m: number, day: number, name: string, brief: string, v: string | null = null) => live(months(m, day), qirsh, uid.qirsh!, name, brief, v);
  await topup(months(6, 3), qirsh, uid.qirsh!, "scale");
  await q(6, 4, "Forbes Middle East", "Founder profile: building a savings app for a generation that never had one.");
  await q(6, 15, "Arabian Business", "What our data says about how UAE residents really budget.");
  // Verified, then stayed live for the whole guarantee.
  const kept = await secured(months(5, 4), qirsh, uid.qirsh!, "The National", "The AED 20-a-day habit: first-time savers in the UAE.");
  const keptOn = plus(months(5, 4), 9); await publish(keptOn, kept, "first-time-savers-uae", [{ kind: "key_message", text: "Small daily savings beat occasional large ones" }, { kind: "spokesperson", text: "Sami Rahman" }], { B2: { met: "small daily savings beat occasional large ones" }, B5: { met: "said Sami Rahman, chief executive of Qirsh" } });
  for (const n of [1, 3, 10, 24, 45]) await look(plus(keptOn, n), kept);
  await watch(plus(keptOn, 60.1));
  const pulled = await q(5, 12, "Gulf Business", "Why fintechs are racing for a UAE stored-value licence.");
  await q(4, 4, "Arab News", "Qirsh opens its Riyadh waitlist.");
  await q(4, 14, "Entrepreneur Middle East", "Five lessons from a year of building in public.");
  const v = await one("select id from vouchers where client_id = $1 and status = 'available' limit 1", [qirsh]);
  await q(3, 4, "Lovin Dubai", "Seven Dubai days out for under AED 50.", v.id);
  await q(3, 15, "Gulf News", "Is your savings account beating inflation?");
  await topup(months(2, 2), qirsh, uid.qirsh!, "growth");
  await q(2, 5, "Arabian Business", "Qirsh passes 100,000 savers.");
  // Verified, then taken down and not restored in time: the guarantee paid it back.
  const lost = await secured(months(2, 8), qirsh, uid.qirsh!, "Khaleej Times", "Why young savers prefer small, automatic amounts.");
  const lostOn = plus(months(2, 8), 9); await publish(lostOn, lost, "first-time-savers-uae", [{ kind: "key_message", text: "Saving works best when it happens automatically" }], { B2: { met: "It lets people put aside small amounts automatically, starting at AED 20 a day." } });
  await look(plus(lostOn, 1), lost); await at(plus(lostOn, 3)); await one("select open_guarantee_issue($1,'gone',$2)", [lost.id, JSON.stringify({ http: 404 })]);
  await watch(plus(lostOn, 17.1)); await db.query("update placements set live_url = $2 where id = $1", [lost.id, "https://example.com/khaleej-times/story"]);
  await q(1, 3, "Forbes Middle East", "The CFO's view: profitable growth in Gulf fintech.");
  await at(months(1, 16));
  await one("select refund_live_placement($1,$2,$3)", [pulled.id, "The article was taken down by the publication", uid.admin]);
  const arabic = await secured(months(1, 8), qirsh, uid.qirsh!, "Al Khaleej", "كيف يصنع الادخار الصغير عادة كبيرة لدى الشباب.");
  const arabicOn = plus(months(1, 8), 9); await publish(arabicOn, arabic, "small-savings-big-habit-ar", [{ kind: "key_message", text: "الادخار اليومي الصغير أفضل من الادخار الكبير المتقطع" }, { kind: "spokesperson", text: "سامي رحمن" }], { B2: { met: "الادخار اليومي الصغير أفضل من الادخار الكبير المتقطع" }, B5: { met: "وقال سامي رحمن، الرئيس التنفيذي للشركة" } });
  for (const n of [1, 2]) if (plus(arabicOn, n) < ago(1)) await look(plus(arabicOn, n), arabic); await look(ago(0, 5), arabic);
  await at(months(1, 18));
  await one("select manual_adjustment($1,$2,'credit',$3,null,null,$4)", [qirsh, aed(500), "Goodwill credit for the delayed Gulf Business story", uid.admin]);

  // Maha & Moss: exactly AED 2,900 from Silver. Requests sit in this calendar month so the volume discount is live.
  const monthStart = new Date(new Date(now.getTime() + 4 * 36e5).toISOString().slice(0, 8) + "01T00:00:00+04:00");
  const recent = (d: number) => new Date(Math.max(ago(d).getTime(), monthStart.getTime() + (30 - d) * 6e4));
  const maha = await client("maha", "Maha & Moss", "مها آند موس", "beauty", ["UAE"], "Dubai Design District, Dubai, UAE", ago(35));
  await press(maha, ["Maha and Moss", "Maha&Moss"], ["Saba Skin", "Oud & Olive"], "https://mahaandmoss.example");
  await topup(ago(33), maha, uid.maha!, "growth");
  const receipts = [];
  for (const [d, name, cost, brief, slug, order, quotes] of [
    [12, "Forbes Middle East", 7500, "Clean beauty made for Gulf humidity: a founder interview.", "clean-beauty-for-gulf-humidity", [{ kind: "key_message", text: "The first Emirati-made clean skincare line" }, { kind: "spokesperson", text: "Maha Al Suwaidi" }, { kind: "link", text: "https://mahaandmoss.example/collection" }], { B2: { met: "the first Emirati-made clean skincare line, formulated and bottled in a small laboratory in Dubai Design District" }, B5: { met: "founder Maha Al Suwaidi said" } }],
    [8, "Al Bayan", 4600, "الجمال النظيف المصنوع في الإمارات", "clean-beauty-made-in-the-emirates-ar", [{ kind: "key_message", text: "أول علامة إماراتية للعناية النظيفة بالبشرة" }, { kind: "spokesperson", text: "مها السويدي" }], { B2: { met: "أول علامة إماراتية للعناية النظيفة بالبشرة" }, B5: { met: "وقالت المؤسسة مها السويدي" } }]] as [number, string, number, string, string, Order, Record<string, Quote>][]) {
    await at(recent(d)); const p = await one("select * from log_placement($1,$2,$3,'secured',null,$4,null,$5)", [maha, await pub(name), aed(cost), brief, uid.admin]);
    receipts.push({ p, name, ...(await publish(new Date(recent(d).getTime() + 6e5), p, slug, order, quotes)) }); for (const n of [d - 1, d - 3, 2]) if (recent(n) > recent(d)) await look(recent(n), p); await look(ago(0, 3), p);
  }
  const p = await request(recent(3), maha, uid.maha!, "Time Out Dubai", "The desert-botanical facial everyone is booking.");
  await advance(recent(1), p, "pitching");
  // The article came out without the key message, so it waits for a decision and nothing is deducted.
  const missing = await request(new Date(recent(3).getTime() + 6e4), maha, uid.maha!, "Entrepreneur Middle East", "UAE beauty start-ups to watch: how Maha & Moss grew without outside money."); await advance(new Date(recent(1).getTime() + 6e4), missing, "pitching");
  const held = await publish(new Date(recent(1).getTime() + 12e4), missing, "uae-beauty-startups-to-watch", [{ kind: "key_message", text: "The first Emirati-made clean skincare line" }, { kind: "spokesperson", text: "Maha Al Suwaidi" }], { B2: { met: null, note: "The article describes the brand as Dubai-based, but never says it is the first Emirati-made clean skincare line." }, B5: { met: "Founder Maha Al Suwaidi said the company has grown without outside investment." } });
  if (held.outcome !== "review") throw new Error("The demo review placement should have been sent to review");

  // Today: the offer, the saved placement, and a fresh nudge run.
  await at(now);
  await one("select upsert_offer($1,$2)", [JSON.stringify({ title: "Arabic Media Week: 5% off Arabic-language publications", title_ar: "أسبوع الإعلام العربي: خصم 5% على المنشورات العربية", language: "ar", value_bp: 500, starts_at: now, ends_at: plus(now, 3) }), uid.owner]);
  await one("select save_for_later($1,$2)", [dune, await pub("Gulf Business")]);
  await one("select expire_lots()"); await one("select run_nudges()");
  // Two earlier conversations, with cards built from this wallet's real figures, and one question passed to the account lead.
  const talk = async (d: Date, title: string, turns: [string, string, { name: string; args: object; card: Card }?][]) => { await at(d); const { id } = await one("insert into assistant_conversations (user_id, client_id, title) values ($1,$2,$3) returning id", [uid.maha, maha, title]); for (const [role, content, call] of turns) await db.query("insert into assistant_messages (conversation_id, role, content, tool_calls) values ($1,$2,$3,$4)", [id, role, content, JSON.stringify(call ? [call] : [])]); return id as string; };
  const forbes = receipts[0]!; const story = await one("select p.*, u.name, u.name_ar, e.created_at charged_at, e.id entry from placements p join publications u on u.id = p.publication_id join ledger_entries e on e.placement_id = p.id and e.type = 'deduction' where p.id = $1", [forbes.p.id]); const lots = (await db.query("select source, sum(amount_fils)::bigint amount from entry_lots($1) group by 1", [story.entry])).rows;
  await talk(ago(1, 2), "Why was I charged for Forbes Middle East?", [["user", "Why was I charged for Forbes Middle East?"], ["assistant", "Your Forbes Middle East story was verified and went live, so the reserved credit was deducted. The price breakdown is on the card, along with the receipt.", { name: "explain_transaction", args: { publication: "Forbes Middle East" }, card: { kind: "breakdown", type: "deduction", pub: { name: story.name, name_ar: story.name_ar }, quote: story.discount_breakdown, charged: story.charged_fils, lowered: story.cost_reduction_fils, date: story.charged_at.toISOString(), placement: story.id, verified: story.verified_at.toISOString(), returned: 0, lots } }]]);
  const check = await one("select id, placement_id, snapshot_id, trigger, receipt, outcome, created_at from coverage_checks where id = $1", [forbes.check]);
  const second = await talk(ago(0, 4), "Did the Forbes article quote our founder?", [["user", "Did the Forbes article quote our founder?"], ["assistant", "Yes. The article quotes Maha Al Suwaidi by name. The passage is on the receipt.", { name: "get_coverage_receipt", args: { publication: "Forbes Middle East" }, card: { kind: "receipt", pub: { name: story.name, name_ar: story.name_ar }, placement: { id: story.id, status: "live", review_note: null, total_refunded_fils: 0, refunded: false, verified_at: story.verified_at.toISOString() }, check: { ...check, created_at: check.created_at.toISOString() } } }], ["user", "Can we reuse the quote on our website?"], ["assistant", "That depends on the publication, so it's one for your account lead. I can pass your question on."]]);
  await db.query("insert into support_messages (client_id, user_id, conversation_id, transcript, body, created_at) select $1,$2,$3,(select jsonb_agg(jsonb_build_object('role', role, 'content', content) order by seq) from assistant_messages where conversation_id = $3),$4,$5", [maha, uid.maha, second, "Can we reuse the founder quote from the Forbes article on our website? We'd like it on the product page next week.", ago(0, 3.5)]);
  await at(now);
  await db.query("update notifications set read_at = created_at + interval '1 hour' where channel = 'in_app' and created_at < $1", [ago(7)]);
  await db.query("delete from notifications where channel = 'email'"); // demo history must not send mail

  const drift = (await db.query("select * from check_balances()")).rows;
  if (drift.length) throw new Error("Balance check failed: " + JSON.stringify(drift));
  await db.query("commit");
  for (const [n, id] of [["Maha & Moss", maha], ["Qirsh", qirsh], ["Dune Roastery", dune]]) {
    const s = (await one("select wallet_summary($1) s", [id])).s;
    console.log(`${n!.padEnd(14)} ${s.tier.padEnd(8)} spend ${s.progress / 100}  total ${s.total / 100}  reserved ${s.reserved / 100}  available ${s.available / 100}  to next tier ${s.to_go === null ? "-" : s.to_go / 100}`);
  }
  console.log("Logins:", Object.values(emails).join(", "), "(passwords are in .env.local)");
}
main().then(() => db.end(), async (e) => { console.error(e); await db.end(); process.exit(1); });
