import { sentElsewhere, type Page } from "@/lib/verification/fetch";
import { findQuote } from "@/lib/verification/text";
import { checkByCode, needsAi, type Brand, type ItemResult, type Source } from "@/lib/verification/decide";
export type Reading = { page: Page } | { error: string };
export type Signal = "ok" | "gone" | "unreachable";
/** 404 and 410, or a redirect to the front page, mean gone. Anything else that isn't a page is only "didn't answer". */
export function classify(asked: string, r: Reading): Signal {
  if ("error" in r) return "unreachable";
  if (r.page.status === 404 || r.page.status === 410) return "gone";
  if (r.page.status < 200 || r.page.status >= 300) return "unreachable";
  return sentElsewhere(asked, r.page.finalUrl) ? "gone" : "ok";
}
/** Three failures in a row spread over at least 12 hours. `earlier` holds the failures since the last good check. */
export function longOutage(earlier: Date[], now: Date) { const all = [...earlier, now].sort((a, b) => +a - +b); return all.length >= 3 && +now - +all[0]! >= 12 * 36e5; }
/** Compares a changed article with what was verified. A quote that is still there settles the item without asking a model. */
export function compare(before: ItemResult[], now: Source, brand: Brand) {
  const lost: { code: string; signal: "brand_removed" | "link_removed" | "changed" }[] = [], ask: ItemResult[] = [];
  for (const i of before.filter((x) => x.status === "met")) {
    if (needsAi(i)) { if (!i.evidence || !findQuote(`${now.title}\n${now.text}`, i.evidence)) ask.push(i); }
    else if (checkByCode(i, now, brand).status === "not_met") lost.push({ code: i.code, signal: i.kind === "brand" ? "brand_removed" : i.kind === "link" ? "link_removed" : "changed" });
  }
  return { lost, ask };
}
