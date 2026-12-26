import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aed, DB_URL, Tx } from "./db";

let t: Tx; let c: { id: string; user: string };
beforeEach(async () => { t = await Tx.open(); c = await t.client(); });
afterEach(async () => { await t.invariants(c.id); await t.close(); });
const why = "Because the test says so";

describe("top-ups", () => {
  it.each([["starter", null, 10500], ["growth", null, 27500], ["scale", null, 57500], ["custom", 2000, 2000], ["custom", 9999.99, 9999.99], ["custom", 10000, 10500], ["custom", 25000, 27500], ["custom", 60000, 69000]] as const)("%s %s", async (p, a, credit) => {
    await t.topup(c.id, p, a === null ? null : aed(a));
    expect((await t.bal(c.id))[0]).toBe(aed(credit));
  });
  it("rejects a custom amount under the minimum", async () => expect((await t.fails("select create_topup($1,'custom',$2)", [c.id, aed(1999.99)])).code).toBe("below_minimum"));
  it("credits once however often the webhook replays", async () => {
    const top = await t.topup(c.id);
    for (let i = 0; i < 3; i++) await t.one("select * from credit_topup($1)", [top.id]);
    expect((await t.bal(c.id))[0]).toBe(aed(27500));
  });
  it("numbers invoices without gaps", async () => {
    const a = await t.topup(c.id, "starter"); await t.one("select * from create_topup($1,'starter')", [c.id]); const b = await t.topup(c.id, "starter");
    expect(Number(b.invoice_number.slice(-6)) - Number(a.invoice_number.slice(-6))).toBe(1);
  });
  it("GROW5 adds 5% on Starter only", async () => {
    await t.one(`select upsert_promo('{"code":"GROWX","kind":"topup_bonus_pct","value_bp":500,"allowed_packages":["starter"]}')`);
    await t.topup(c.id, "starter", null, "growx");
    expect((await t.bal(c.id))[0]).toBe(aed(11000));
    expect((await t.fails("select create_topup($1,'growth',null,'GROWX')", [c.id])).code).toBe("promo_package");
  });
});

describe("top-up refunds", () => {
  it("claws the bonus back and refunds the VAT", async () => {
    const top = await t.topup(c.id);
    const n = await t.one("select * from refund_topup($1,$2)", [top.id, why]);
    expect(n).toMatchObject({ amount_fils: aed(25000), vat_fils: aed(1250), clawback_fils: aed(2500) });
    expect(n.number).toMatch(/^CIQ-CN-2026-\d{6}$/);
    expect(await t.bal(c.id)).toEqual([0, 0, 0]);
  });
  it("takes used bonus off the cash refund", async () => {
    const top = await t.topup(c.id);
    await t.q("select manual_adjustment($1,$2,'debit',$3)", [c.id, aed(1000), why]);
    expect(await t.one("select * from refund_topup($1,$2)", [top.id, why])).toMatchObject({ amount_fils: aed(24000), vat_fils: aed(1200), clawback_fils: aed(1500), bonus_used_fils: aed(1000) });
    expect((await t.bal(c.id))[0]).toBe(0);
  });
  it("refuses after a live placement, while on hold, and after 14 days", async () => {
    const top = await t.topup(c.id);
    const p = await t.request(c.id, "Gulf News");
    expect((await t.fails("select refund_topup($1,$2)", [top.id, why])).code).toBe("credit_on_hold");
    await t.live(p.id);
    expect((await t.fails("select refund_topup($1,$2)", [top.id, why])).code).toBe("topup_already_spent");
    const b = await t.client(); const old = await t.topup(b.id);
    await t.at("2026-06-25T10:00:00+04");
    expect((await t.fails("select refund_topup($1,$2)", [old.id, why])).code).toBe("topup_refund_window");
  });
});

describe("credit expiry", () => {
  it("expires after 12 months at the end of the Dubai day", async () => {
    await t.topup(c.id);
    await t.at("2027-06-10T23:59:00+04"); await t.q("select expire_lots()");
    expect((await t.bal(c.id))[0]).toBe(aed(27500));
    await t.at("2027-06-11T00:05:00+04");
    expect(await t.bal(c.id)).toEqual([0, 0, 0]);  // unspendable even before the job runs
    expect((await t.one("select expire_lots() r")).r.expired_fils).toBe(aed(27500));
    expect((await t.q("select type from ledger_entries where client_id=$1 and type='expiry'", [c.id])).length).toBe(2);
  });
  it("protects held credit, then gives 30 days' grace on release", async () => {
    await t.topup(c.id, "starter");
    await t.at("2027-06-09T10:00:00+04");
    const p = await t.request(c.id, "Gulf News");
    await t.at("2027-06-11T00:05:00+04"); await t.q("select expire_lots()");
    expect(await t.bal(c.id)).toEqual([aed(6000), aed(6000), 0]);
    await t.one("select * from cancel_placement($1,$2)", [p.id, why]);
    expect(await t.bal(c.id)).toEqual([aed(6000), 0, aed(6000)]);
    const g = await t.q("select expires_at, sum(remaining_fils)::bigint s from credit_lots where client_id=$1 and kind='grace' group by 1", [c.id]);
    expect(g).toHaveLength(1); expect(g[0]!.expires_at.toISOString()).toBe("2027-07-11T19:59:59.000Z");
  });
  it("refunds into a grace lot when the original has lapsed", async () => {
    await t.topup(c.id, "starter"); const p = await t.request(c.id, "Gulf News"); await t.live(p.id);
    await t.at("2027-07-01T10:00:00+04"); await t.q("select expire_lots()");
    await t.one("select * from refund_live_placement($1,$2)", [p.id, why]);
    expect(await t.bal(c.id)).toEqual([aed(6000), 0, aed(6000)]);
  });
  it("spends the oldest top-up first, bonus before paid", async () => {
    await t.topup(c.id, "starter"); await t.at("2026-06-20T10:00:00+04"); await t.topup(c.id, "starter");
    await t.live((await t.request(c.id, "Forbes Middle East")).id); await t.live((await t.request(c.id, "Entrepreneur Middle East")).id);
    expect((await t.q("select remaining_fils r from credit_lots where client_id=$1 order by source_at, kind", [c.id])).map((x) => x.r)).toEqual([0, 0, 0, aed(10000)]);
  });
  it("warns once per bracket", async () => {
    await t.topup(c.id, "starter");
    for (const d of ["2027-04-20", "2027-04-21", "2027-05-20", "2027-06-05"]) { await t.at(d + "T10:00:00+04"); await t.q("select run_nudges()"); }
    expect((await t.notes(c.id, "credit_expiring")).map((n) => n.body)).toEqual(Array(3).fill("AED 10,500.00 of credit expires on 10/06/2027."));
  });
});

describe("discounts", () => {
  it("counts volume by Dubai month and ignores cancelled placements", async () => {
    await t.topup(c.id, "scale");
    await t.at("2026-06-30T23:30:00+04");
    const a = await t.request(c.id, "What's On"); await t.request(c.id, "What's On");
    await t.at("2026-07-01T00:30:00+04");
    for (const want of [0, 0, 500]) expect((await t.request(c.id, "What's On")).applied_discount_bp).toBe(want);
    await t.at("2026-06-30T23:40:00+04"); await t.q("select cancel_placement($1,$2)", [a.id, why]);
  });
  it("adds discounts then caps at 10%, and records the clip", async () => {
    await t.one(`select upsert_promo('{"code":"BIG8","kind":"placement_pct","value_bp":800,"max_uses":1}')`);
    await t.topup(c.id, "scale"); await t.request(c.id, "What's On"); await t.request(c.id, "What's On");
    const p = await t.request(c.id, "Gulf News", { promo: "big8" });
    expect(p.charged_fils).toBe(aed(5400)); expect(p.discount_breakdown).toMatchObject({ raw_bp: 1300, applied_bp: 1000, capped: true });
    expect((await t.fails("select request_placement($1,$2,'BIG8')", [c.id, await t.pub("Gulf News")])).code).toBe("promo_used_up");
    await t.q("select cancel_placement($1,$2)", [p.id, why]);
    expect((await t.one("select uses from promo_codes where code='BIG8'")).uses).toBe(0);
  });
  it("applies an Arabic-language offer only to Arabic titles", async () => {
    await t.one("select upsert_offer($1)", [JSON.stringify({ title: "Arabic Media Week", title_ar: "أسبوع الإعلام العربي", language: "ar", value_bp: 500, starts_at: "2026-06-01", ends_at: "2026-06-12T09:00:00+04" })]);
    await t.topup(c.id);
    expect((await t.request(c.id, "Al Bayan")).charged_fils).toBe(aed(4560)); expect((await t.request(c.id, "Gulf News")).charged_fils).toBe(aed(6000));
    expect((await t.notes(c.id, "promo_expiring"))[0]!.body).toBe("Arabic Media Week ends in 47 hours.");
  });
});

describe("rules manager", () => {
  const rules = async () => (await t.one("select data, version from rules where is_current")) as { data: any; version: number };
  it("refuses to break the 25% ceiling, from either side", async () => {
    const r = await rules();
    const bad = await t.fails("select save_rules($1,$2)", [{ ...r.data, deduction_cap_bp: 1500 }, r.version]);
    expect(bad).toMatchObject({ code: "margin_guardrail", detail: { effective_bp: 2609, ceiling_bp: 2500 } });
    expect((await t.fails(`select upsert_promo('{"code":"TOOMUCH","kind":"topup_bonus_pct","value_bp":501}')`)).code).toBe("margin_guardrail");
  });
  it("versions changes, keeps locked prices, and rolls back", async () => {
    await t.topup(c.id); const p = await t.request(c.id, "Gulf News"); const r = await rules();
    const v = (await t.one("select save_rules($1,$2,'Lower cap') v", [{ ...r.data, deduction_cap_bp: 200 }, r.version])).v;
    expect(await t.one("select charged_fils, rules_version from placements where id=$1", [p.id])).toEqual({ charged_fils: aed(6000), rules_version: r.version });
    expect((await t.fails("select save_rules($1,$2)", [r.data, r.version])).code).toBe("rules_changed");
    await t.q("select rollback_rules($1)", [r.version]);
    expect((await rules()).data).toEqual(r.data); expect((await rules()).version).toBeGreaterThan(v);
  });
  it("lets only the owner move the ceiling", async () => {
    const r = await rules(); const d = { ...r.data, margin_ceiling_bp: 3000 };
    const admin = await t.user("admin"), owner = await t.user("owner");
    expect((await t.asUser(admin, () => t.fails("select save_rules($1,$2)", [d, r.version]))).code).toBe("owner_only");
    await t.asUser(owner, () => t.one("select save_rules($1,$2)", [d, r.version]));
    expect((await rules()).data.margin_ceiling_bp).toBe(3000);
  });
});

describe("placement edge cases", () => {
  it("ignores a double click", async () => {
    await t.topup(c.id); const key = randomUUID();
    const a = await t.request(c.id, "Gulf News", { key }), b = await t.request(c.id, "Gulf News", { key });
    expect(b.id).toBe(a.id); expect((await t.bal(c.id))[1]).toBe(aed(6000));
  });
  it("lets an admin lower but never raise a cost", async () => {
    await t.topup(c.id); const p = await t.request(c.id, "Gulf News");
    await t.q("select lower_placement_cost($1,$2,$3)", [p.id, aed(5000), why]);
    expect(await t.bal(c.id)).toEqual([aed(27500), aed(5000), aed(22500)]);
    expect((await t.fails("select lower_placement_cost($1,$2,$3)", [p.id, aed(5500), why])).code).toBe("cannot_raise_price");
    await t.live(p.id); expect((await t.bal(c.id))[0]).toBe(aed(22500));
  });
  it("lets clients save their own profile, auto top-up, preferences and invites", async () => {
    await t.asUser(c.user, async () => {
      expect(await t.q("update profiles set digits='arabic' where id=$1 returning digits", [c.user])).toEqual([{ digits: "arabic" }]);
      expect(await t.q("update clients set auto_topup_threshold_fils=100000 where id=$1 returning id", [c.id])).toHaveLength(1);
      await t.q("insert into notification_prefs (user_id, kind, email) values ($1,'low_balance',false)", [c.user]);
      await t.q("update notification_prefs set email=true where user_id=$1", [c.user]);
      await t.q("insert into invites (client_id, email, invited_by) values ($1,'mate@t.test',$2)", [c.id, c.user]);
    });
  });
  it("makes clients ask once pitching has started", async () => {
    await t.topup(c.id); const p = await t.request(c.id, "Gulf News"); await t.q("select advance_placement($1,'pitching')", [p.id]);
    await t.asUser(c.user, async () => {
      expect((await t.fails("select cancel_placement($1)", [p.id])).code).toBe("cancel_needs_approval");
      await t.q("select request_cancellation($1,$2)", [p.id, why]);
    });
    await t.q("select resolve_cancellation($1,true,$2)", [p.id, why]);
    expect((await t.bal(c.id))[1]).toBe(0);
  });
  it("needs a live link, and keeps going if the publication is deactivated", async () => {
    await t.topup(c.id); const p = await t.request(c.id, "Gulf News");
    await t.q("update publications set active=false where name='Gulf News'");
    expect((await t.fails("select advance_placement($1,'live',null)", [p.id])).code).toBe("live_url_required");
    await t.live(p.id); expect((await t.bal(c.id))[0]).toBe(aed(21500));
  });
  it("suggests affordable alternatives when a publication declines", async () => {
    await t.topup(c.id, "starter"); const p = await t.request(c.id, "Gulf News");
    await t.q("select cancel_placement($1,$2,true)", [p.id, why]);
    const [n] = await t.notes(c.id, "placement_declined"); expect(n!.data.alternatives).toHaveLength(3); expect(n!.body).toContain("You could try");
  });
  it("saves a placement as awaiting funds, reserving nothing, until the client confirms", async () => {
    const p = await t.one("select * from save_awaiting_funds($1,$2)", [c.id, await t.pub("Gulf News")]);
    expect(await t.bal(c.id)).toEqual([0, 0, 0]); expect((await t.notes(c.id, "awaiting_funds"))[0]!.body).toContain("AED 6,000.00 more");
    await t.topup(c.id, "starter"); expect(await t.notes(c.id, "funds_now_cover")).toHaveLength(1);
    await t.q("select confirm_awaiting_placement($1)", [p.id]); expect((await t.bal(c.id))[1]).toBe(aed(6000));
  });
  it("requires a real reason and enough credit for adjustments", async () => {
    expect((await t.fails("select manual_adjustment($1,100,'credit','short')", [c.id])).code).toBe("reason_required");
    expect((await t.fails("select manual_adjustment($1,100,'debit',$2)", [c.id, why])).code).toBe("insufficient_funds");
  });
  it("refuses to rewrite the ledger", async () => {
    await t.topup(c.id);
    for (const s of ["update ledger_entries set amount_fils=1", "delete from ledger_entries", "delete from lot_movements"]) expect((await t.fails(s)).code).toBe("append_only");
  });
});

describe("security", () => {
  it("keeps clients inside their own data", async () => {
    await t.topup(c.id); const other = await t.client("Other"); await t.topup(other.id);
    await t.asUser(c.user, async () => {
      for (const tb of ["clients", "topups", "ledger_entries", "credit_lots", "notifications", "profiles"]) {
        const col = tb === "clients" ? "id" : "client_id"; const rows = await t.q(`select distinct ${col} v from ${tb}`);
        expect(rows).toEqual([{ v: c.id }]);
      }
      for (const tb of ["rules", "promo_codes", "audit_log"]) expect(await t.q(`select 1 from ${tb}`)).toEqual([]);
      for (const f of ["wallet_summary($1)", "create_topup($1,'growth')", "monthly_flow($1)"]) expect((await t.fails(`select ${f}`, [other.id])).code).toBe("forbidden");
      expect((await t.fails("select request_placement($1,$2)", [other.id, await t.pub("Gulf News")])).code).toBe("forbidden");
    });
  });
  it("blocks direct writes, self-promotion and staff functions", async () => {
    const top = await t.one("select * from create_topup($1,'growth')", [c.id]);
    await t.asUser(c.user, async () => {
      for (const s of ["update profiles set role='owner'", "update clients set tier='platinum'", "insert into holds(client_id,placement_id,amount_fils) values (null,null,0)", "update credit_lots set remaining_fils=1", "update notifications set body='x'"])
        expect((await t.fails(s)).code).toMatch(/permission denied/);
      expect((await t.fails("select credit_topup($1)", [top.id])).code).toMatch(/permission denied/);
      expect((await t.fails("select expire_lots()")).code).toMatch(/permission denied/);
      expect((await t.fails("select app.entry($1,'topup_paid',100,null)", [c.id])).code).toMatch(/permission denied/);
      for (const s of ["admin_overview()", "admin_clients()", "check_balances()", `manual_adjustment('${c.id}',100,'credit','${why}')`, "monthly_flow()"]) expect((await t.fails("select " + s)).code).toBe("forbidden");
      expect(Object.keys((await t.one("select public_rules() r")).r)).not.toContain("margin_ceiling_bp");
    });
  });
});

describe("concurrency", () => {
  it("lets exactly one of two simultaneous requests win", async () => {
    // Needs committed rows, so it builds and removes its own client on separate connections.
    const conn = async () => { const x = new pg.Client(DB_URL); await x.connect(); return x; };
    const [s, a, b] = [await conn(), await conn(), await conn()];
    const id = randomUUID(), pub = randomUUID();
    try {
      await s.query("insert into clients(id,brand_name,sector) values ($1,'Race','tech')", [id]);
      await s.query("insert into publications(id,name,name_ar,tier,list_price_fils,turnaround_days_min,turnaround_days_max) values ($1,$2,'x','digital',300000,1,2)", [pub, "Race " + pub]);
      await s.query("select manual_adjustment($1,500000,'credit','Concurrency test credit')", [id]);
      const r = await Promise.allSettled([a, b].map((x) => x.query("select request_placement($1,$2)", [id, pub])));
      expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason.message).toBe("insufficient_funds");
      expect((await s.query("select wallet_summary($1) w", [id])).rows[0].w).toMatchObject({ total: 500000, reserved: 300000, available: 200000 });
    } finally {
      await s.query("set session_replication_role = replica");
      await s.query("delete from lot_movements where lot_id in (select id from credit_lots where client_id=$1)", [id]);
      for (const x of ["brief_items", "holds", "ledger_entries", "credit_lots", "placements", "notifications", "audit_log"]) await s.query(`delete from ${x} where client_id=$1`, [id]);
      await s.query("delete from clients where id=$1", [id]); await s.query("delete from publications where id=$1", [pub]);
      await Promise.all([s, a, b].map((x) => x.end()));
    }
  });
});
