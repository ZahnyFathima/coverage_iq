import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aed, Tx, type Row } from "./db";
let t: Tx; let c: { id: string; user: string }; let admin: string;
const J = JSON.stringify; const why = "Agreed with the client by email";
const flags = (o: object) => t.q("update rules set data = jsonb_set(data, '{features}', $1) where is_current", [J({ coverage_match: true, guarantee: true, assistant: true, ...o })]);
beforeEach(async () => { t = await Tx.open(); await flags({}); c = await t.client(); admin = await t.user("admin"); await t.topup(c.id); });
afterEach(async () => { await t.invariants(c.id); await t.close(); });
const ITEMS = [{ kind: "key_message", text: "first Emirati-made clean skincare line" }, { kind: "spokesperson", text: "The founder" }];
const ask = async (pub: string, items: object[] = ITEMS, client = c.id) => t.one("select * from request_placement($1,$2,null,null,'angle',null,null,$3)", [client, await t.pub(pub), J(items)]);
const publish = (id: string) => t.one("select * from mark_published($1,'https://example.com/a/story')", [id]);
async function check(id: string, bad: string[] = [], outcome = bad.length ? "review" : "pass") {
  const items = (await t.q("select code, kind, text, required from brief_items where placement_id=$1 order by code", [id])).map((i) => ({ ...i, status: bad.includes(i.code) ? "not_met" : "met" }));
  return (await t.one("insert into coverage_checks (client_id, placement_id, trigger, receipt, outcome) select client_id, id, 'golive', $2, $3 from placements where id=$1 returning id", [id, J({ items }), outcome])).id;
}
const verified = async (pub: string) => { const p = await ask(pub); await publish(p.id); return t.one("select * from confirm_live($1,$2)", [p.id, await check(p.id)]); };
const review = async (pub: string) => { const p = await ask(pub); await publish(p.id); await check(p.id, ["B2"]); await t.q("select send_to_review($1,'items')", [p.id]); return p; };
const pl = (id: string) => t.one("select * from placements where id=$1", [id]);
const spend = async () => (await t.summary(c.id)).progress;
const ledger = async (id: string) => (await t.q("select type, amount_fils a from ledger_entries where placement_id=$1 and type not in ('hold','hold_release') order by seq", [id])).map((e) => [e.type, e.a]);

describe("brief", () => {
  it("becomes a checklist with codes and required flags set by the server", async () => {
    const p = await ask("Arabian Business", [...ITEMS, { kind: "key_message", text: "second" }, { kind: "link", text: "https://brand.example" }, { kind: "product", text: " " }]);
    expect((await t.q("select code, required r from brief_items where placement_id=$1 order by code", [p.id])).map((i) => [i.code, i.r])).toEqual([["B1", true], ["B2", true], ["B3", false], ["B5", true], ["B7", true], ["B8", true]]);
    expect((await pl(p.id)).story_angle).toBe("angle");
  });
  it("refuses extra messages, bad links and unknown kinds", async () => {
    for (const items of [Array(4).fill(ITEMS[0]), [{ kind: "link", text: "javascript:x" }], [{ kind: "price", text: "0" }], [ITEMS[1], ITEMS[1]], [{ kind: "language", text: "fr" }]]) expect((await t.fails("select request_placement($1,$2,null,null,'',null,null,$3)", [c.id, await t.pub("Gulf News"), J(items)])).code).toBe("invalid_brief");
  });
  it("can be edited by staff until it's secured, and the client sees the change", async () => {
    const p = await ask("Arabian Business"); await t.q("select edit_brief($1,$2)", [p.id, J([{ kind: "key_message", text: "a better message" }])]);
    expect((await t.one("select details d from guarantee_events where placement_id=$1 and type='brief_edited'", [p.id])).d.after.B2).toBe("a better message");
    await t.q("select advance_placement($1,'secured')", [p.id]); expect((await t.fails("select edit_brief($1,'[]')", [p.id])).code).toBe("wrong_status");
    await t.asUser(c.user, async () => expect((await t.fails("select edit_brief($1,'[]')", [p.id])).code).toBe("forbidden"));
  });
});

describe("Scenario 5: a key message is missing", () => {
  it("holds the money, then takes 3,600 net after a 900 partial credit", async () => {
    const p = await ask("Arabian Business"); expect(p.charged_fils).toBe(aed(4500));
    await publish(p.id); expect((await publish(p.id)).status).toBe("verifying"); expect((await t.q("select 1 from jobs where placement_id=$1", [p.id])).length).toBe(1);
    const k = await check(p.id, ["B2"]); expect((await t.fails("select confirm_live($1,$2)", [p.id, k])).code).toBe("not_verified");
    await t.q("select send_to_review($1,'items')", [p.id]);
    expect(await t.bal(c.id)).toEqual([aed(27500), aed(4500), aed(23000)]); expect((await t.notes(c.id, "placement_in_review"))[0]!.body).toContain("Nothing has been deducted yet");
    expect((await t.fails("select resolve_review($1,'accept_partial',$2,$3)", [p.id, aed(2250) + 1, why])).code).toBe("partial_too_high"); expect((await t.fails("select resolve_review($1,'accept_partial',0,$2)", [p.id, why])).code).toBe("invalid_amount"); expect((await t.fails("select resolve_review($1,'accept',null,'short')", [p.id])).code).toBe("reason_required");
    const r = await t.one("select * from resolve_review($1,'accept_partial',$2,'Key message missing; publication declined to amend')", [p.id, aed(900)]);
    expect(r).toMatchObject({ status: "live", guarantee_status: "guaranteed", review_note: "Key message missing; publication declined to amend", total_refunded_fils: aed(900) });
    expect(await ledger(p.id)).toEqual([["deduction", -aed(4500)], ["partial_credit", aed(900)]]); expect(await t.bal(c.id)).toEqual([aed(23900), 0, aed(23900)]); expect(await spend()).toBe(aed(3600));
    expect((await t.fails("select resolve_review($1,'accept_partial',$2,$3)", [p.id, aed(900), why])).code).toBe("wrong_status");
  });
  it("a later refund only returns what is left", async () => {
    const p = await review("Arabian Business"); await t.q("select resolve_review($1,'accept_partial',$2,$3)", [p.id, aed(900), why]);
    await t.q("select refund_live_placement($1,$2)", [p.id, why]); expect((await ledger(p.id)).at(-1)).toEqual(["refund", aed(3600)]); expect(await t.bal(c.id)).toEqual([aed(27500), 0, aed(27500)]); expect(await spend()).toBe(0);
    expect((await t.q("select kind, remaining_fils r, original_fils o from credit_lots where client_id=$1", [c.id])).every((l) => l.r === l.o)).toBe(true);
    await t.q("select refund_live_placement($1,$2)", [p.id, why]); expect((await ledger(p.id)).length).toBe(3); expect((await t.fails("update placements set total_refunded_fils = charged_fils + 1 where id=$1", [p.id])).code).toMatch(/refund_ceiling/);
  });
  it("can be sent for a correction, re-read, or cancelled with everything released", async () => {
    const p = await review("Gulf News"); await t.q("select resolve_review($1,'request_fix',null,'Please add the founder quote')", [p.id]); expect(await pl(p.id)).toMatchObject({ status: "needs_review", fix_note: "Please add the founder quote" }); expect((await t.notes(c.id, "placement_fix")).length).toBe(1);
    expect((await t.fails("select supply_article($1,'short')", [p.id])).code).toBe("article_too_short"); await t.q("update jobs set status='done'"); await t.q("select supply_article($1,$2)", [p.id, "word ".repeat(80)]); expect((await pl(p.id)).status).toBe("verifying"); expect((await t.one("select payload p from jobs where status='queued' and placement_id=$1", [p.id])).p.snapshot_id).toBeTruthy();
    await t.q("select send_to_review($1,'items')", [p.id]); await t.q("select resolve_review($1,'cancel',null,$2)", [p.id, why]); expect(await t.bal(c.id)).toEqual([aed(27500), 0, aed(27500)]);
  });
});

describe("going live", () => {
  it("needs a passing check and happens once", async () => {
    const p = await verified("Arabian Business"); expect(p).toMatchObject({ status: "live", guarantee_status: "guaranteed" }); expect((await t.notes(c.id, "placement_verified"))[0]!.body).toBe("Verified: 4/4 brief points met in Arabian Business. AED 4,500.00 deducted."); expect((await t.notes(c.id, "placement_live")).length).toBe(0);
    const k = (await t.one("select id from coverage_checks where placement_id=$1", [p.id])).id; expect((await t.fails("select confirm_live($1,$2)", [p.id, k])).code).toBe("wrong_status");
    const q = await ask("Gulf News"); await publish(q.id); expect((await t.fails("select confirm_live($1,$2)", [q.id, k])).code).toBe("not_verified");
    expect((await t.fails("select confirm_live($1,$2)", [q.id, await check(q.id, ["B2"], "pass")])).code).toBe("not_verified");   // a check that claims to pass but doesn't
  });
  it("staff can't skip verification, and clients can't touch any of it", async () => {
    const p = await ask("Arabian Business");
    await t.asUser(admin, async () => { expect((await t.fails("select advance_placement($1,'live','https://example.com/x')", [p.id])).code).toBe("use_publish"); expect((await t.fails("select log_placement($1,$2,100000,'live','https://example.com/x')", [c.id, await t.pub("Gulf News")])).code).toBe("use_publish"); expect((await t.fails("select confirm_live($1,$1)", [p.id])).code).toMatch(/forbidden|permission denied/); expect((await t.fails("select guarantee_refund($1)", [p.id])).code).toMatch(/forbidden|permission denied/); });
    await t.asUser(c.user, async () => { for (const f of ["mark_published($1,'https://example.com/x')", "resolve_review($1,'accept',null,'long enough reason')", "check_now($1)", "expire_deadline_now($1)", "mark_restored($1)", "verify_now($1)", "answer_support($1,'hello')", "set_demo_article($1,false)", "send_to_review($1,'x')", "guarantee_ok($1)"]) expect((await t.fails(`select ${f}`, [p.id])).code, f).toMatch(/forbidden|permission denied/); });
  });
  it("works as before while the feature is off", async () => { await flags({ coverage_match: false }); const p = await ask("Arabian Business"); expect((await t.fails("select mark_published($1,'https://example.com/x')", [p.id])).code).toBe("feature_off"); await t.asUser(admin, async () => { expect((await t.one("select * from advance_placement($1,'live','https://example.com/x')", [p.id])).status).toBe("live"); }); });
  it("starts no guarantee while that feature is off", async () => { await flags({ guarantee: false }); expect((await verified("Arabian Business")).guarantee_status).toBe("none"); });
});

describe("Scenario 6: the guarantee refunds a removed article", () => {
  async function setup() { await verified("Arabian Business"); const gn = await verified("Gulf News"); const ld = await verified("Lovin Dubai"); expect(await t.bal(c.id)).toEqual([aed(15290), 0, aed(15290)]); return { gn, ld }; }
  it("refunds 6,000 at the deadline, once", async () => {
    const { gn } = await setup(); await t.at("2026-06-11T09:00:00+04"); // a Thursday
    const o = await t.one("select * from open_guarantee_issue($1,'gone','{\"http\":404}')", [gn.id]); expect(o.guarantee_status).toBe("issue_detected"); expect(new Date(o.issue_deadline).toISOString()).toBe("2026-06-25T05:00:00.000Z");
    expect((await t.notes(c.id, "guarantee_issue"))[0]!.body).toBe("Your Gulf News article is no longer available. We're on it. If it isn't put right by 25 June, AED 6,000.00 is returned to your wallet automatically.");
    await t.q("select open_guarantee_issue($1,'gone')", [gn.id]); expect((await t.notes(c.id, "guarantee_issue")).length).toBe(1); expect((await t.fails("select guarantee_refund($1)", [gn.id])).code).toBe("not_due"); expect((await t.one("select run_watchdog() r")).r.refunded).toBe(0);
    await t.at("2026-06-25T09:00:01+04"); expect((await t.one("select run_watchdog() r")).r.refunded).toBe(1);
    expect(await t.bal(c.id)).toEqual([aed(21290), 0, aed(21290)]); expect(await spend()).toBe(aed(6210)); expect(await pl(gn.id)).toMatchObject({ status: "cancelled", refunded: true, guarantee_status: "refunded", total_refunded_fils: aed(6000) });
    await t.q("select guarantee_refund($1)", [gn.id]); expect((await t.one("select run_watchdog() r")).r.refunded).toBe(0); expect(await ledger(gn.id)).toEqual([["deduction", -aed(6000)], ["guarantee_refund", aed(6000)]]);
    expect((await t.notes(c.id, "guarantee_refund"))[0]!.body).toContain("so AED 6,000.00 is returned to your wallet"); expect((await t.q("select 1 from audit_log where action='guarantee.refund' and entity_id=$1", [gn.id])).length).toBe(1);
  });
  it("restores without a refund, and the window carries on", async () => {
    const { gn } = await setup(); await t.q("select open_guarantee_issue($1,'gone')", [gn.id]); const r = await t.one("select * from mark_restored($1,'https://example.com/moved/story')", [gn.id]); expect(r).toMatchObject({ guarantee_status: "restoring", live_url: "https://example.com/moved/story" }); expect(r.issue_deadline).not.toBeNull();
    const ok = await t.one("select * from guarantee_ok($1)", [gn.id]); expect(ok).toMatchObject({ guarantee_status: "restored", issue_deadline: null }); expect(+new Date(ok.guarantee_until)).toBe(+new Date(gn.guarantee_until)); expect((await t.notes(c.id, "guarantee_restored")).length).toBe(1);
    await t.at("2026-07-01T10:00:00+04"); await t.q("select run_watchdog()"); expect(await t.bal(c.id)).toEqual([aed(15290), 0, aed(15290)]); expect((await t.one("select * from guarantee_ok($1)", [gn.id])).guarantee_status).toBe("guaranteed");
  });
  it("a manual refund closes the open issue, with no second refund", async () => { const { gn } = await setup(); await t.q("select open_guarantee_issue($1,'gone')", [gn.id]); await t.q("select refund_live_placement($1,$2)", [gn.id, why]); await t.at("2026-08-01T10:00:00+04"); await t.q("select run_watchdog()"); expect(await t.bal(c.id)).toEqual([aed(21290), 0, aed(21290)]); expect((await pl(gn.id)).guarantee_status).toBe("refunded"); });
  it("a guarantee refund after a partial credit returns only the rest", async () => { const p = await review("Arabian Business"); await t.q("select resolve_review($1,'accept_partial',$2,$3)", [p.id, aed(900), why]); await t.q("select open_guarantee_issue($1,'gone')", [p.id]); await t.at("2026-08-01T10:00:00+04"); await t.q("select run_watchdog()"); expect(await t.bal(c.id)).toEqual([aed(27500), 0, aed(27500)]); expect((await ledger(p.id)).at(-1)).toEqual(["guarantee_refund", aed(3600)]); });
  it("ends quietly after 60 days, in the app only", async () => { const { ld } = await setup(); await t.at("2026-08-09T10:00:01+04"); expect((await t.one("select run_watchdog() r")).r.ended).toBe(3); expect((await pl(ld.id)).guarantee_status).toBe("ended"); expect((await t.q("select channel from notifications where client_id=$1 and kind='guarantee_ended'", [c.id])).every((n) => n.channel === "in_app")).toBe(true); });
  it("checks every 6 hours, then daily, then every 3 days", async () => { const { gn } = await setup(); const gap = async (at: string) => { await t.at(at); const r = await t.one("select * from guarantee_ok($1)", [gn.id]); return (+new Date(r.next_check_at) - +new Date(at)) / 36e5; }; expect([await gap("2026-06-11T10:00:00+04:00"), await gap("2026-06-20T10:00:00+04:00"), await gap("2026-07-20T10:00:00+04:00")]).toEqual([6, 24, 72]); });
  it("the demo shortcut works on demo articles only", async () => { const { gn } = await setup(); await t.q("select open_guarantee_issue($1,'gone')", [gn.id]); expect((await t.fails("select expire_deadline_now($1)", [gn.id])).code).toBe("demo_only"); await t.q("update placements set live_url='https://coverage-iq.vercel.app/demo-press/x-y-z' where id=$1", [gn.id]); await t.q("select expire_deadline_now($1)", [gn.id]); expect((await t.one("select run_watchdog() r")).r.refunded).toBe(1); });
  it("gives a voucher back as a voucher", async () => {
    await t.q("select manual_adjustment($1,$2,'credit','Extra test credit')", [c.id, aed(50000)]); for (const p of ["Forbes Middle East", "Gulf News"]) await verified(p); await t.q("select recompute_tier($1)", [c.id]);
    const v = (await t.q("select * from vouchers where client_id=$1 and status='available' and kind='digital_feature'", [c.id]))[0]; if (!v) { await t.topup(c.id, "scale"); for (const p of ["Forbes Middle East", "Forbes Middle East"]) await verified(p); }
    const w = (await t.q("select * from vouchers where client_id=$1 and status='available' and kind='digital_feature'", [c.id]))[0]!; const p = await t.one("select * from request_placement($1,$2,null,$3,'x')", [c.id, await t.pub("Lovin Dubai"), w.id]); await publish(p.id); await t.q("select confirm_live($1,$2)", [p.id, await check(p.id)]); const before = await t.bal(c.id);
    await t.q("select open_guarantee_issue($1,'gone')", [p.id]); expect((await t.notes(c.id, "guarantee_issue")).at(-1)!.body).toContain("your voucher is returned"); await t.at("2026-06-30T10:00:00+04"); await t.q("select run_watchdog()");
    expect(await t.bal(c.id)).toEqual(before); expect((await t.one("select status from vouchers where id=$1", [w.id])).status).toBe("available");
  });
});
it("counts business days across a weekend and a month end", async () => { const d = async (a: string, n: number) => new Date((await t.one("select app.add_business_days($1,$2) d", [a, n])).d).toISOString().slice(0, 10); expect([await d("2026-02-26T12:00:00+04", 10), await d("2026-02-27T12:00:00+04", 1), await d("2026-02-28T12:00:00+04", 1), await d("2026-12-30T12:00:00+04", 3)]).toEqual(["2026-03-12", "2026-03-02", "2026-03-02", "2027-01-04"]); });
it("one worker gets each job, and failures back off", async () => { const p = await ask("Gulf News"); await publish(p.id); const [j] = await t.q("select * from claim_jobs(50,$1)", [p.id]); expect(j).toMatchObject({ status: "running", attempts: 1 }); expect((await t.q("select * from claim_jobs(50,$1)", [p.id])).length).toBe(0); await t.q("select finish_job($1,'boom')", [j!.id]); expect((await t.q("select * from claim_jobs(50,$1)", [p.id])).length).toBe(0); await t.at("2026-06-10T10:02:00+04"); expect((await t.q("select * from claim_jobs(50,$1)", [p.id])).length).toBe(1); });
it("keeps each client's briefs, receipts and messages private, and hides model cost", async () => {
  const p = await verified("Arabian Business"); await t.q("insert into article_snapshots (client_id, placement_id, url) values ($1,$2,'x')", [c.id, p.id]); const other = await t.client("Other");
  const conv = (await t.one("insert into assistant_conversations (user_id, client_id) values ($1,$2) returning id", [c.user, c.id])).id; await t.q("insert into assistant_messages (conversation_id, role, content) values ($1,'user','hello')", [conv]);
  const see = async (): Promise<Row> => Object.fromEntries(await Promise.all(["brief_items", "article_snapshots", "guarantee_events", "assistant_conversations", "assistant_messages", "support_messages", "jobs", "demo_articles"].map(async (x) => [x, (await t.q(`select 1 from ${x}`)).length]).concat([(async () => ["checks", (await t.q("select receipt from coverage_checks")).length])()])));
  await t.asUser(c.user, async () => { await t.q("select ask_account_lead('Please call me',$1)", [conv]); expect(await see()).toMatchObject({ brief_items: 4, article_snapshots: 1, checks: 1, assistant_conversations: 1, assistant_messages: 1, support_messages: 1, jobs: 0, demo_articles: 0 }); expect((await t.fails("select cost_usd from coverage_checks")).code).toMatch(/permission denied/); expect((await t.fails("insert into assistant_messages (conversation_id, role) values ($1,'assistant')", [conv])).code).toMatch(/permission denied/); expect((await t.fails("select public.ai_spend_this_month()")).code).toBe("forbidden"); });
  await t.asUser(other.user, async () => { expect(Object.values(await see()).every((n) => n === 0)).toBe(true); expect((await t.fails("select ask_account_lead('hi',$1)", [conv])).code).toBe("forbidden"); });
  const m = await t.one("select * from support_messages where client_id=$1", [c.id]); expect(m.transcript).toEqual([{ role: "user", content: "hello" }]); await t.asUser(admin, async () => { await t.q("select answer_support($1,'I will call at 3pm.')", [m.id]); }); expect((await t.notes(c.id, "support_reply"))[0]!.body).toBe("Your account lead replied: I will call at 3pm.");
});
it("rolls back to rules saved before this update without losing the new settings", async () => { const v = (await t.one("select min(version) v from rules")).v; const n = (await t.one("select rollback_rules($1) v", [v])).v; expect((await t.one("select data d from rules where version=$1", [n])).d).toMatchObject({ guarantee: { window_days: 60 }, features: { coverage_match: true }, nudges: { guarantee_issue: { enabled: true } } }); });
