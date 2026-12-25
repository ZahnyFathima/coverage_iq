/**
 * pnpm db:seed: resets the database and rebuilds the demo data through the same functions the app uses,
 * so every seeded balance has a real ledger behind it.
 */
import { config } from "dotenv";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { publications } from "./publications";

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
const at = (d: Date) => db.query("select set_config('app.now', $1, true)", [d.toISOString()]);
const emails = { maha: "client@coverageiq.test", qirsh: "qirsh@coverageiq.test", dune: "dune@coverageiq.test", admin: "admin@coverageiq.test", owner: "owner@coverageiq.test" };

async function main() {
  await db.connect();
  const { data } = await auth.listUsers({ perPage: 1000 });
  const old = data.users.filter((u) => u.email?.endsWith("@coverageiq.test"));

  await db.query("begin");
  const rules = (await one("select data from rules order by version limit 1")).data;
  const tables = ["ledger_entries", "lot_movements", "audit_log"];
  for (const t of tables) await db.query(`alter table ${t} disable trigger user`);
  await db.query("update profiles set client_id = null");
  await db.query(`truncate clients, topups, credit_notes, credit_lots, ledger_entries, lot_movements, holds, placements, vouchers, notifications, notification_prefs,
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
  const plus = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);
  const dune = await client("dune", "Dune Roastery", "محمصة ديون", "fnb", ["UAE"], "Al Maryah Island, Abu Dhabi, UAE", lastYear);
  await topup(lastYear, dune, uid.dune!, "starter");
  await live(plus(lastYear, 5), dune, uid.dune!, "Arabian Business", "How a local roaster is supplying the capital's best hotels.");
  await live(plus(lastYear, 16), dune, uid.dune!, "Al Bayan", "The return of Emirati coffee rituals, with our head roaster.");

  // Qirsh: Gold, months of history, one refund, one adjustment, one voucher used.
  const qirsh = await client("qirsh", "Qirsh", "قرش", "fintech", ["UAE", "KSA"], "DIFC Innovation Hub, Dubai, UAE", months(6, 2));
  const q = (m: number, day: number, name: string, brief: string, v: string | null = null) => live(months(m, day), qirsh, uid.qirsh!, name, brief, v);
  await topup(months(6, 3), qirsh, uid.qirsh!, "scale");
  await q(6, 4, "Forbes Middle East", "Founder profile: building a savings app for a generation that never had one.");
  await q(6, 15, "Arabian Business", "What our data says about how UAE residents really budget.");
  await q(5, 4, "The National", "The AED 20-a-day habit: first-time savers in the UAE.");
  const pulled = await q(5, 12, "Gulf Business", "Why fintechs are racing for a UAE stored-value licence.");
  await q(4, 4, "Arab News", "Qirsh opens its Riyadh waitlist.");
  await q(4, 14, "Entrepreneur Middle East", "Five lessons from a year of building in public.");
  const v = await one("select id from vouchers where client_id = $1 and status = 'available' limit 1", [qirsh]);
  await q(3, 4, "Lovin Dubai", "Seven Dubai days out for under AED 50.", v.id);
  await q(3, 15, "Gulf News", "Is your savings account beating inflation?");
  await topup(months(2, 2), qirsh, uid.qirsh!, "growth");
  await q(2, 5, "Arabian Business", "Qirsh passes 100,000 savers.");
  await q(1, 3, "Forbes Middle East", "The CFO's view: profitable growth in Gulf fintech.");
  await at(months(1, 16));
  await one("select refund_live_placement($1,$2,$3)", [pulled.id, "The article was taken down by the publication", uid.admin]);
  await at(months(1, 18));
  await one("select manual_adjustment($1,$2,'credit',$3,null,null,$4)", [qirsh, aed(500), "Goodwill credit for the delayed Gulf Business story", uid.admin]);

  // Maha & Moss: exactly AED 2,900 from Silver. Requests sit in this calendar month so the volume discount is live.
  const monthStart = new Date(new Date(now.getTime() + 4 * 36e5).toISOString().slice(0, 8) + "01T00:00:00+04:00");
  const recent = (d: number) => new Date(Math.max(ago(d).getTime(), monthStart.getTime() + (30 - d) * 6e4));
  const maha = await client("maha", "Maha & Moss", "مها آند موس", "beauty", ["UAE"], "Dubai Design District, Dubai, UAE", ago(35));
  await topup(ago(33), maha, uid.maha!, "growth");
  for (const [d, name, cost, brief] of [[12, "Forbes Middle East", 7500, "Clean beauty made for Gulf humidity: a founder interview."], [8, "Al Bayan", 4600, "الجمال النظيف المصنوع في الإمارات"]] as const) {
    await at(recent(d));
    await one("select log_placement($1,$2,$3,'live',$4,$5,null,$6)", [maha, await pub(name), aed(cost), `https://example.com/${slug(name)}/maha-and-moss`, brief, uid.admin]);
  }
  const p = await request(recent(3), maha, uid.maha!, "Time Out Dubai", "The desert-botanical facial everyone is booking.");
  await advance(recent(1), p, "pitching");

  // Today: the offer, the saved placement, and a fresh nudge run.
  await at(now);
  await one("select upsert_offer($1,$2)", [JSON.stringify({ title: "Arabic Media Week: 5% off Arabic-language publications", title_ar: "أسبوع الإعلام العربي: خصم 5% على المنشورات العربية", language: "ar", value_bp: 500, starts_at: now, ends_at: plus(now, 3) }), uid.owner]);
  await one("select save_for_later($1,$2)", [dune, await pub("Gulf Business")]);
  await one("select expire_lots()"); await one("select run_nudges()");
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
