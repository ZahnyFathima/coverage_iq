import { around, brandNames, findAny, findLink, findName, findQuote, language } from "./text";
import type { AiFinding } from "@/lib/ai/prompts/coverage-v1";

export type ItemStatus = "met" | "not_met" | "unclear";
export type BriefItem = { code: string; kind: "brand" | "key_message" | "spokesperson" | "product" | "link" | "language"; text: string; required: boolean };
export type ItemResult = BriefItem & { status: ItemStatus; evidence: string | null; note: string | null; by: "code" | "ai" };
export type Receipt = { items: ItemResult[]; headline: string; language: "en" | "ar" | null; sentiment: { value: "positive" | "neutral" | "negative"; quote: string | null } | null; competitors: string[]; sponsored: boolean | null; summary: string | null; manual: boolean };
export type Brand = { brand_name: string; brand_name_ar: string | null; brand_aliases: string[]; competitors: string[] };
export type Source = { title: string; text: string; links: string[] };
export const AI_KINDS = ["key_message", "spokesperson", "product"];
export const needsAi = (i: BriefItem) => AI_KINDS.includes(i.kind);

/** Brand, link and language are facts, so code answers them. */
export function checkByCode(i: BriefItem, a: Source, brand: Brand): ItemResult {
  const done = (ok: boolean | null, evidence: string | null, note: string | null = null): ItemResult => ({ ...i, by: "code", status: ok === null ? "unclear" : ok ? "met" : "not_met", evidence, note });
  const all = `${a.title}\n${a.text}`;
  if (i.kind === "brand") { const at = findAny(a.text, brandNames(brand)) ?? null; if (at) return done(true, around(a.text, at)); const t = findAny(all, brandNames(brand)); return done(!!t, t ? a.title : null); }
  if (i.kind === "link") { const l = findLink(a.links, i.text); return done(!!l, l); }
  const l = language(all); return done(l === null ? null : l === i.text, null, l === null ? "too_short" : l);
}
/** An item counts as met only when every run says so and its quote is really in the article. */
export function mergeRuns(i: BriefItem, runs: AiFinding[], text: string, log: string[] = []): ItemResult {
  const said = runs.map((r) => r.items.find((x) => x.code === i.code)); const base = { ...i, by: "ai" as const };
  if (!runs.length) return { ...base, status: "unclear", evidence: null, note: "not_checked" };
  const note = said.find((x) => x?.note)?.note ?? null;
  if (said.every((x) => x?.status === "not_met")) return { ...base, status: "not_met", evidence: null, note };
  if (!said.every((x) => x?.status === "met")) return { ...base, status: "unclear", evidence: null, note: note ?? "disagreed" };
  const quotes = said.map((x) => x!.evidence && x!.evidence.length <= 600 ? findQuote(text, x!.evidence) : null);
  if (quotes.some((q) => !q)) { log.push(`quote_not_found:${i.code}`); return { ...base, status: "unclear", evidence: null, note: "quote_not_found" }; }
  return { ...base, status: "met", evidence: text.slice(...quotes[0]!).replace(/\s+/g, " ").slice(0, 320), note };
}
export function buildReceipt(items: BriefItem[], a: Source, brand: Brand, runs: AiFinding[], manual = false) {
  const log: string[] = []; const text = `${a.title}\n${a.text}`;
  const results = [...items].sort((x, y) => x.code.localeCompare(y.code)).map((i) => needsAi(i) ? mergeRuns(i, runs, text, log) : checkByCode(i, a, brand));
  const first = runs[0]; const agree = first && runs.every((r) => r.sentiment === first.sentiment); const own = brandNames(brand).map((x) => x.toLowerCase());
  const quote = first?.sentiment_quote && findQuote(text, first.sentiment_quote);
  const competitors = [...new Set([...brand.competitors, ...runs.flatMap((r) => r.competitors)].map((x) => x.trim()))].filter((n) => n && !own.includes(n.toLowerCase()) && findName(text, n)).slice(0, 10);
  const receipt: Receipt = { items: results, headline: a.title, language: language(text), sentiment: first ? { value: agree ? first.sentiment : "neutral", quote: agree && quote ? text.slice(...quote).replace(/\s+/g, " ") : null } : null,
    competitors, sponsored: first ? runs.some((r) => r.sponsored) : null, summary: first?.summary ?? null, manual };
  return { receipt, log, outcome: passes(results) ? "pass" as const : "review" as const };
}
/** The whole decision. No model takes part in it. */
export const passes = (items: ItemResult[]) => items.length > 0 && items.every((i) => !i.required || i.status === "met");
