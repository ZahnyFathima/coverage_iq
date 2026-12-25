import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aed, Tx } from "./db";

let t: Tx; let c: { id: string; user: string };
beforeEach(async () => { t = await Tx.open(); c = await t.client(); });
afterEach(async () => { await t.invariants(c.id); await t.close(); });

async function scenario1() {
  await t.topup(c.id);
  const ab = await t.request(c.id, "Arabian Business");
  const gn = await t.request(c.id, "Gulf News");
  const ld = await t.request(c.id, "Lovin Dubai");
  return { ab, gn, ld };
}

describe("Scenario 1: top up 25,000, get the bonus, book 3", () => {
  it("is correct to the dirham at every step", async () => {
    const top = await t.topup(c.id);
    expect(top).toMatchObject({ amount_fils: aed(25000), vat_fils: aed(1250), bonus_fils: aed(2500), status: "paid" });
    expect(top.invoice_number).toMatch(/^CIQ-2026-\d{6}$/);
    expect((await t.q("select kind, remaining_fils r from credit_lots where client_id=$1 order by kind", [c.id])).map((l) => [l.kind, l.r])).toEqual([["bonus", aed(2500)], ["paid", aed(25000)]]);
    expect(await t.bal(c.id)).toEqual([aed(27500), 0, aed(27500)]);

    const ab = await t.request(c.id, "Arabian Business");
    expect(ab.charged_fils).toBe(aed(4500));
    expect(await t.bal(c.id)).toEqual([aed(27500), aed(4500), aed(23000)]);
    const gn = await t.request(c.id, "Gulf News");
    expect(gn.charged_fils).toBe(aed(6000));
    expect(await t.bal(c.id)).toEqual([aed(27500), aed(10500), aed(17000)]);
    const ld = await t.request(c.id, "Lovin Dubai");
    expect(ld).toMatchObject({ charged_fils: aed(1710), discount_fils: aed(90), applied_discount_bp: 500 });
    expect(await t.bal(c.id)).toEqual([aed(27500), aed(12210), aed(15290)]);

    await t.live(ab.id);
    expect((await t.one("select remaining_fils r from credit_lots where client_id=$1 and kind='bonus'", [c.id])).r).toBe(0);
    await t.live(gn.id); await t.live(ld.id);
    expect(await t.bal(c.id)).toEqual([aed(15290), 0, aed(15290)]);
    expect((await t.one("select remaining_fils r from credit_lots where client_id=$1 and kind='paid'", [c.id])).r).toBe(aed(15290));

    expect(await t.summary(c.id)).toMatchObject({ tier: "member", progress: aed(12210), to_go: aed(2790) });
    expect((await t.notes(c.id, "tier_almost")).map((n) => n.body)).toEqual(["Spend another AED 2,790 to unlock a free digital feature placement."]);
    const counts = Object.fromEntries((await t.q("select type, count(*)::int n from ledger_entries where client_id=$1 group by 1", [c.id])).map((r) => [r.type, r.n]));
    expect(counts).toEqual({ topup_paid: 1, topup_bonus: 1, hold: 3, deduction: 3 });
    const line = await t.one("select breakdown b from ledger_entries where placement_id=$1 and type='deduction'", [ld.id]);
    expect(line.b.items).toEqual([expect.objectContaining({ kind: "volume", bp: 500, amount: aed(90) })]);
  });
});

describe("Scenario 2: cancellations, refunds and tiers", () => {
  it("refunds a live placement to its original lots", async () => {
    const p = await scenario1();
    for (const x of [p.ab, p.gn, p.ld]) await t.live(x.id);
    const admin = await t.user("admin");
    const expiry = await t.q("select id, expires_at from credit_lots where client_id=$1 order by id", [c.id]);
    await t.one("select * from refund_live_placement($1,'Article was pulled by the editor',$2)", [p.gn.id, admin]);
    expect(await t.bal(c.id)).toEqual([aed(21290), 0, aed(21290)]);
    expect(await t.summary(c.id)).toMatchObject({ tier: "member", progress: aed(6210) });
    expect(await t.q("select id, expires_at from credit_lots where client_id=$1 order by id", [c.id])).toEqual(expiry);
    const log = await t.one("select * from audit_log where entity_id=$1 and action='placement.refund'", [p.gn.id]);
    expect(log).toMatchObject({ actor_id: admin, reason: "Article was pulled by the editor" });
    expect([log.before.status, log.after.status, log.before.net_live_spend_fils, log.after.net_live_spend_fils]).toEqual(["live", "cancelled", aed(12210), aed(6210)]);
    expect((await t.notes(c.id, "refund_issued"))[0]!.body).toBe("AED 6,000.00 returned to your wallet. Reason: Article was pulled by the editor.");
    expect((await t.one("select charged_fils c from placements where id=$1", [p.ld.id])).c).toBe(aed(1710));
    expect(await t.notes(c.id, "tier_almost")).toHaveLength(0);
    await t.one("select * from refund_live_placement($1,'Article was pulled by the editor',$2)", [p.gn.id, admin]); // replay
    expect((await t.bal(c.id))[0]).toBe(aed(21290));
  });

  async function silverAt15500() {
    await t.topup(c.id, "growth");
    const ids: string[] = [];
    // 4,500 + 6,000 + 3,800×0.95 + ... built with admin-lowered prices to land on exactly 15,500
    for (const [pub, cost] of [["The National", 6500], ["Gulf News", 5700], ["Arabian Business", 1500], ["Lovin Dubai", null]] as const) {
      await t.at(`2026-0${2 + ids.length}-10T10:00:00+04`);
      const p = await t.one("select * from log_placement($1,$2,$3,'live','https://x.ae/a')", [c.id, await t.pub(pub), cost === null ? aed(1800) : aed(cost)]);
      ids.push(p.id);
    }
    return ids;
  }
  it("drops the tier, revokes the unused voucher", async () => {
    await t.at("2026-01-05T10:00:00+04");
    const ids = await silverAt15500();
    expect(await t.summary(c.id)).toMatchObject({ tier: "silver", progress: aed(15500) });
    expect(await t.q("select status, granted_by_tier from vouchers where client_id=$1", [c.id])).toEqual([{ status: "available", granted_by_tier: "silver" }]);
    expect(await t.notes(c.id, "tier_reached")).toHaveLength(1);
    await t.one("select * from refund_live_placement($1,'Story was taken down')", [ids[3]]);
    expect(await t.summary(c.id)).toMatchObject({ tier: "member", progress: aed(13700) });
    expect((await t.one("select status from vouchers where client_id=$1", [c.id])).status).toBe("revoked");
    expect(await t.notes(c.id, "tier_lost")).toHaveLength(1);
  });
  it("keeps a used voucher used, and regaining the tier grants no second one", async () => {
    await t.at("2026-01-05T10:00:00+04");
    const ids = await silverAt15500();
    const v = await t.one("select id from vouchers where client_id=$1", [c.id]);
    const free = await t.request(c.id, "What's On", { voucher: v.id });
    expect(free.charged_fils).toBe(0);
    await t.live(free.id);
    expect(await t.one("select amount_fils, breakdown->>'list' list from ledger_entries where type='perk' and client_id=$1", [c.id])).toEqual({ amount_fils: 0, list: "160000" });
    await t.one("select * from refund_live_placement($1,'Story was taken down')", [ids[3]]);
    expect((await t.summary(c.id)).tier).toBe("member");
    expect((await t.one("select status from vouchers where id=$1", [v.id])).status).toBe("used");
    const again = await t.request(c.id, "Lovin Dubai"); await t.live(again.id);
    expect((await t.summary(c.id)).tier).toBe("silver");
    expect(await t.q("select status from vouchers where client_id=$1", [c.id])).toEqual([{ status: "used" }]);
    // Cancelling the voucher placement while Silver hands the voucher back.
    await t.one("select * from refund_live_placement($1,'Story was taken down')", [free.id]);
    expect((await t.one("select status from vouchers where id=$1", [v.id])).status).toBe("available");
  });
  it("releases the hold in full when a client cancels before it is live", async () => {
    await t.topup(c.id);
    const p = await t.request(c.id, "Gulf News");
    await t.asUser(c.user, () => t.one("select * from cancel_placement($1)", [p.id]));
    expect(await t.bal(c.id)).toEqual([aed(27500), 0, aed(27500)]);
    expect(await t.q("select type from ledger_entries where client_id=$1 and placement_id=$2 order by seq", [c.id, p.id])).toEqual([{ type: "hold" }, { type: "hold_release" }]);
  });
});

describe("Scenario 3: AED 2,900 from a perk", () => {
  it("nudges with the live amount, then unlocks Silver", async () => {
    await t.topup(c.id, "growth");
    await t.at("2026-05-02T10:00:00+04");
    await t.one("select * from log_placement($1,$2,$3,'live','https://x.ae/a')", [c.id, await t.pub("Forbes Middle East"), aed(7500)]);
    await t.one("select * from log_placement($1,$2,$3,'live','https://x.ae/b')", [c.id, await t.pub("Al Bayan"), aed(4600)]);
    const text = async () => (await t.notes(c.id, "tier_almost")).map((n) => n.body);
    expect(await t.summary(c.id)).toMatchObject({ progress: aed(12100), to_go: aed(2900), near: true });
    expect(await text()).toEqual(["Spend another AED 2,900 to unlock a free digital feature placement."]);
    await t.live((await t.request(c.id, "Lovin Dubai")).id); // third this month: 1,710
    expect(await text()).toEqual(["Spend another AED 1,190 to unlock a free digital feature placement."]);
    await t.live((await t.request(c.id, "Time Out Dubai")).id);
    expect((await t.summary(c.id)).tier).toBe("silver");
    expect(await t.q("select kind, status from vouchers where client_id=$1", [c.id])).toEqual([{ kind: "digital_feature", status: "available" }]);
    expect((await t.notes(c.id, "tier_reached"))[0]!.body).toBe("Welcome to Silver. You've unlocked a free digital feature placement.");
  });
});

describe("Scenario 4: cannot afford it", () => {
  it("blocks, explains, changes nothing, then notifies once funded", async () => {
    await t.one("select manual_adjustment($1,$2,'credit','Opening balance for test')", [c.id, aed(1200)]);
    const gb = await t.pub("Gulf Business");
    const before = await t.q("select id from ledger_entries where client_id=$1", [c.id]);
    const q = (await t.one("select quote_placement($1,$2) q", [c.id, gb])).q;
    expect(q).toMatchObject({ shortfall: aed(2600), available: aed(1200), alternatives: [] });
    const err = await t.fails("select request_placement($1,$2)", [c.id, gb]);
    expect(err).toEqual({ code: "insufficient_funds", detail: { charged: aed(3800), available: aed(1200), shortfall: aed(2600) } });
    expect(await t.q("select id from ledger_entries where client_id=$1", [c.id])).toEqual(before);
    expect(await t.q("select id from holds where client_id=$1", [c.id])).toEqual([]);
    expect(await t.bal(c.id)).toEqual([aed(1200), 0, aed(1200)]);
    await t.q("select save_for_later($1,$2)", [c.id, gb]);
    await t.topup(c.id, "custom", aed(3000));
    expect((await t.notes(c.id, "funds_now_cover")).map((n) => n.body)).toEqual(["You can now book Gulf Business."]);
  });
});
