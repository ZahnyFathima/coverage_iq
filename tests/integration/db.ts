import { randomUUID } from "node:crypto";
import pg from "pg";
import { publications } from "../../supabase/publications";

pg.types.setTypeParser(20, Number); // bigint fils are always inside the safe integer range
export const DB_URL = process.env.TEST_DATABASE_URL ?? "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres";
export type Row = Record<string, any>;
export const aed = (n: number) => Math.round(n * 100);

/** One connection inside a transaction that is always rolled back, so tests never touch real local data. */
export class Tx {
  constructor(public c: pg.Client) {}
  static async open() {
    const c = new pg.Client(DB_URL);
    await c.connect();
    await c.query("begin");
    const t = new Tx(c);
    await t.at("2026-06-10T10:00:00+04");
    await c.query("update offers set active = false");
    await t.q("update publications set name = name || ' (old ' || id || ')', active = false");
    for (const p of publications) await t.one("select upsert_publication($1) id", [JSON.stringify(p)]);
    return t;
  }
  async close() { await this.c.query("rollback"); await this.c.end(); }
  async q(sql: string, v: unknown[] = []): Promise<Row[]> { return (await this.c.query(sql, v)).rows; }
  async one(sql: string, v: unknown[] = []): Promise<Row> { return (await this.q(sql, v))[0]!; }
  at(ts: string) { return this.q("select set_config('app.now', $1, true)", [ts]); }
  /** Runs something that must fail, and returns its error code and detail. */
  async fails(sql: string, v: unknown[] = []): Promise<{ code: string; detail: Row }> {
    await this.c.query("savepoint s");
    try { await this.c.query(sql, v); } catch (e: any) {
      await this.c.query("rollback to s");
      let detail = {}; try { detail = JSON.parse(e.detail); } catch {}
      return { code: e.message, detail };
    }
    throw new Error("Expected this to fail: " + sql);
  }
  async user(role = "client", client: string | null = null, email = `${randomUUID()}@t.test`) {
    const id = randomUUID();
    await this.q("insert into auth.users (id, email, aud, role, email_confirmed_at) values ($1,$2,'authenticated','authenticated',now())", [id, email]);
    await this.q("update profiles set role=$2, client_id=$3 where id=$1", [id, role, client]);
    return id;
  }
  async client(name = "Test Brand", sector = "beauty") {
    const { id } = await this.one("insert into clients (brand_name, sector, market) values ($1,$2,'{UAE}') returning id", [name, sector]);
    return { id: id as string, user: await this.user("client", id) };
  }
  async pub(name: string) { return (await this.one("select id from publications where name=$1", [name])).id as string; }
  async topup(client: string, pack = "growth", amount: number | null = null, promo: string | null = null) {
    const t = await this.one("select * from create_topup($1,$2,$3,$4)", [client, pack, amount, promo]);
    return this.one("select * from credit_topup($1,'pi_test')", [t.id]);
  }
  async request(client: string, pub: string, o: { promo?: string; voucher?: string; key?: string } = {}) {
    return this.one("select * from request_placement($1,$2,$3,$4,'brief',$5)", [client, await this.pub(pub), o.promo ?? null, o.voucher ?? null, o.key ?? null]);
  }
  live(id: string) { return this.one("select * from advance_placement($1,'live','https://example.com/story')", [id]); }
  async bal(client: string) { const s = (await this.one("select wallet_summary($1) s", [client])).s; return [s.total, s.reserved, s.available]; }
  async summary(client: string) { return (await this.one("select wallet_summary($1) s", [client])).s as Row; }
  notes(client: string, kind: string) { return this.q("select * from notifications where client_id=$1 and kind=$2 and channel='in_app' and superseded_at is null order by created_at", [client, kind]); }
  async asUser<T>(uid: string, fn: () => Promise<T>): Promise<T> {
    // Same identity switch PostgREST performs, including the session user that must not count as trusted.
    await this.q("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
    await this.c.query("set local session authorization authenticator; set local role authenticated");
    try { return await fn(); } finally {
      await this.c.query("reset role; reset session authorization");
      await this.q("select set_config('request.jwt.claims','',true)");
    }
  }
  /** Invariants that must hold after every scenario. */
  async invariants(client: string) {
    const bad = await this.q("select * from check_balances() where client_id=$1", [client]);
    if (bad.length) throw new Error("Balance drift: " + JSON.stringify(bad));
    const neg = await this.q("select id from credit_lots where client_id=$1 and remaining_fils<0", [client]);
    if (neg.length) throw new Error("Negative lot");
    const [t, r, a] = await this.bal(client);
    if (a !== t - r || a < 0) throw new Error("available != total - reserved");
  }
}
