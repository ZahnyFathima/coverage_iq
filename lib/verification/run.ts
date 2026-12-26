import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseService } from "@/lib/supabase/server";
import { dispatchEmails } from "@/lib/notifications/email";
import { classify, compare, longOutage, type Reading } from "@/lib/guarantee/signals";
import type { Rules } from "@/lib/types";
import { askModel, PROMPT_VERSION, type AiRun } from "./check";
import { buildReceipt, needsAi, type Brand, type BriefItem, type Receipt } from "./decide";
import { extract, fetchPage, type Article } from "./fetch";
import { hash } from "./text";

type Job = { id: string; type: "verify" | "watchdog"; placement_id: string; payload: { snapshot_id?: string; backfill?: boolean } };
type Pl = { id: string; client_id: string; status: string; live_url: string; guarantee_status: string; verified_at: string | null; clients: Brand };
const must = <T>(r: { data: T | null; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data as T; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function read(url: string, tries: number): Promise<Reading> {
  let last = ""; for (let i = 0; i < tries; i++) {
    if (i) await wait(1000 * i);
    try { const page = await fetchPage(url); if (page.status < 500 || i === tries - 1) return { page }; last = `HTTP ${page.status}`; }
    catch (e) { last = e instanceof Error ? e.message : String(e); if (/blocked|too large|redirects/.test(last)) break; }
  }
  return { error: last };
}
const snapRow = (p: Pl, r: Reading, a: Article | null) => ({ client_id: p.client_id, placement_id: p.id, url: p.live_url, final_url: "page" in r ? r.page.finalUrl : null, http_status: "page" in r ? r.page.status : null, title: a?.title ?? null, text: a?.text ?? "", links: a?.links ?? [], sha256: a ? hash(a.text) : null });
const checkRow = (p: Pl, trigger: string, ai: AiRun | null) => ({ client_id: p.client_id, placement_id: p.id, trigger, model: ai?.model ?? null, prompt_version: ai?.runs.length ? PROMPT_VERSION : null, runs: ai?.runs.length ?? 0, tokens_in: ai?.usage.in ?? 0, tokens_out: ai?.usage.out ?? 0, cost_usd: ai?.usage.cost ?? 0, latency_ms: ai?.ms ?? null, item_results: ai?.runs ?? null });

async function verify(db: SupabaseClient, job: Job, p: Pl, rules: Rules) {
  if (p.status !== "verifying" && !job.payload.backfill) return;
  const save = async (row: Record<string, unknown>) => must<{ id: string }>(await db.from("coverage_checks").insert(row).select("id").single()).id;
  const review = async (why: string) => { if (!job.payload.backfill) must(await db.rpc("send_to_review", { p_placement_id: p.id, p_reason: why })); };
  let a: Article, snap: string, manual = false;
  if (job.payload.snapshot_id) {
    const s = must<{ id: string; title: string | null; text: string; links: string[] }>(await db.from("article_snapshots").select("id,title,text,links").eq("id", job.payload.snapshot_id).single());
    a = { title: s.title ?? "", text: s.text, links: s.links, paywalled: false }; snap = s.id; manual = true;
    if (!s.links.length) a.links = s.text.match(/https?:\/\/[^\s)<>"']+/g) ?? [];
  } else {
    const r = await read(p.live_url, 3); const good = classify(p.live_url, r) === "ok" && "page" in r; const art = good ? extract(r.page.html, r.page.finalUrl) : null;
    snap = must<{ id: string }>(await db.from("article_snapshots").insert(snapRow(p, r, art)).select("id").single()).id;
    if (!art || !art.text) { await save({ ...checkRow(p, "golive", null), snapshot_id: snap, outcome: "review", error: "error" in r ? r.error : `fetch_failed: HTTP ${r.page.status}` }); return review("fetch_failed"); }
    a = art;
  }
  const items = must<BriefItem[]>(await db.from("brief_items").select("code,kind,text,required").eq("placement_id", p.id));
  const ai = a.paywalled ? null : await askModel(db, items.filter(needsAi), p.clients.brand_name, a, rules.verify.runs, rules.verify.monthly_cap_usd);
  const { receipt, log, outcome } = buildReceipt(items, a, p.clients, ai?.runs ?? [], manual);
  const pass = outcome === "pass" && !a.paywalled;
  const id = await save({ ...checkRow(p, job.payload.backfill ? "manual" : "golive", ai), snapshot_id: snap, receipt, outcome: pass ? "pass" : "review", error: [a.paywalled ? "paywall" : null, ai?.why, ai?.error, ...log].filter(Boolean).join("; ") || null });
  if (job.payload.backfill) { if (pass && !p.verified_at) must(await db.from("placements").update({ verified_at: new Date().toISOString() }).eq("id", p.id)); return; }
  if (pass) { const r = await db.rpc("confirm_live", { p_placement_id: p.id, p_check_id: id }); if (r.error && r.error.message !== "wrong_status") throw new Error(r.error.message); return; }
  const waiting = ai?.why && receipt.items.every((i) => !i.required || i.status === "met" || needsAi(i));
  await review(a.paywalled ? "paywall" : waiting ? ai.why! : "items");
}

async function watch(db: SupabaseClient, p: Pl, rules: Rules) {
  if (!["guaranteed", "restored", "issue_detected", "restoring"].includes(p.guarantee_status)) return;
  const base = must<{ receipt: Receipt; article_snapshots: { sha256: string | null; source: string } | null }[]>(await db.from("coverage_checks").select("receipt,article_snapshots(sha256,source)").eq("placement_id", p.id).not("receipt", "is", null).in("outcome", ["pass", "review", "ok"]).order("created_at", { ascending: false }).limit(1) as never)[0];
  const r = await read(p.live_url, 2); const sig = classify(p.live_url, r); const http = "page" in r ? { http: r.page.status, final_url: r.page.finalUrl } : { error: r.error };
  const issue = async (signal: string, details: object) => must(await db.rpc("open_guarantee_issue", { p_placement_id: p.id, p_signal: signal, p_details: details }));
  if (sig === "gone") return issue("gone", http);
  if (sig === "unreachable") {
    const { data: ok } = await db.from("guarantee_events").select("created_at").eq("placement_id", p.id).in("type", ["started", "check_ok", "edited", "restored"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const fails = must<{ created_at: string }[]>(await db.from("guarantee_events").select("created_at").eq("placement_id", p.id).eq("type", "check_failed").eq("signal", "unreachable").gt("created_at", ok?.created_at ?? "1970-01-01"));
    if (p.guarantee_status !== "issue_detected" && longOutage(fails.map((f) => new Date(f.created_at)), new Date())) return issue("unreachable", { ...http, failures: fails.length + 1 });
    return must(await db.rpc("guarantee_failed_check", { p_placement_id: p.id, p_signal: "unreachable", p_details: http }));
  }
  const good = async (signal: string | null, details: object) => must(await db.rpc("guarantee_ok", { p_placement_id: p.id, p_signal: signal, p_details: details }));
  // Text pasted by staff means the page couldn't be read, so only its presence can be checked.
  if (!base || base.article_snapshots?.source === "manual" || !("page" in r)) return good(null, http);
  const a = extract(r.page.html, r.page.finalUrl); if (a.paywalled || !a.text) return good(null, { ...http, note: "text_not_readable" });
  if (hash(a.text) === base.article_snapshots?.sha256) return good(null, http);
  const { lost, ask } = compare(base.receipt.items, a, p.clients);
  const ai = lost.length || !ask.length ? null : await askModel(db, ask, p.clients.brand_name, a, rules.verify.runs, rules.verify.monthly_cap_usd);
  const { receipt } = buildReceipt(base.receipt.items, a, p.clients, ai?.runs ?? []);
  // Items whose quote is still on the page keep their earlier result.
  const items = receipt.items.map((i) => ask.some((x) => x.code === i.code) && ai?.runs.length ? i : needsAi(i) ? base.receipt.items.find((x) => x.code === i.code)! : i);
  if (ai?.runs.length) for (const i of items) if (ask.some((x) => x.code === i.code) && i.status !== "met") lost.push({ code: i.code, signal: "changed" });
  const snap = must<{ id: string }>(await db.from("article_snapshots").insert(snapRow(p, r, a)).select("id").single()).id;
  // Don't move the baseline when nobody could check the changed items; the next run asks again.
  const unsure = ask.length > 0 && !lost.length && !ai?.runs.length;
  must(await db.from("coverage_checks").insert({ ...checkRow(p, "watchdog", ai), snapshot_id: snap, receipt: unsure ? null : { ...base.receipt, items }, outcome: lost.length ? "issue" : "ok", error: ai?.why ?? null }));
  if (lost.length) return issue(lost[0]!.signal, { ...http, items: lost.map((l) => l.code), snapshot_id: snap });
  return good("edited", { ...http, snapshot_id: snap, ...(unsure ? { note: "not_rechecked" } : {}) });
}

/** Works through waiting jobs. Safe to run from several places at once: each job is claimed by one worker. */
export async function processJobs(limit = 5, placement?: string) {
  const db = supabaseService(); const jobs = must<Job[]>(await db.rpc("claim_jobs", { p_limit: limit, p_placement: placement ?? null }));
  if (!jobs.length) return 0;
  const rules = must<{ data: Rules }>(await db.from("rules").select("data").eq("is_current", true).single()).data;
  await Promise.all(jobs.map(async (j) => {
    let err: string | null = null;
    try {
      const p = must<Pl>(await db.from("placements").select("id,client_id,status,live_url,guarantee_status,verified_at,clients(brand_name,brand_name_ar,brand_aliases,competitors)").eq("id", j.placement_id).single() as never);
      await (j.type === "verify" ? verify(db, j, p, rules) : watch(db, p, rules));
    } catch (e) { err = String(e instanceof Error ? e.message : e).slice(0, 500); console.error("Job failed", j.type, j.id, e); }
    await db.rpc("finish_job", { p_id: j.id, p_error: err });
  }));
  await dispatchEmails(); return jobs.length;
}
export async function runWatchdog() { const db = supabaseService(); const r = must(await db.rpc("run_watchdog")); return { ...(r as object), jobs: await processJobs(20) }; }
