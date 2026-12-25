import { describe, expect, it } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { csvCell, filterTxns, monthOf } from "@/lib/transactions";
import { diffRules } from "@/lib/rules/diff";
import type { Txn } from "@/lib/types";
type T = { [k: string]: string | T };
const flat = (o: T, p = ""): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [[p + k, v] as [string, string]] : flat(v, `${p}${k}.`)));
const vars = (s: string) => [...new Set([...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort();
describe("translations", () => {
  const e = new Map(flat(en as T)), a = new Map(flat(ar as T));
  it("has every string in both languages", () => expect([...a.keys()].sort()).toEqual([...e.keys()].sort()));
  it("uses the same variables in both", () => { for (const [k, v] of e) expect([k, vars(a.get(k)!)]).toEqual([k, vars(v)]); });
});
describe("transactions", () => {
  const row = (created_at: string, type = "hold") => ({ created_at, type, publication_id: null }) as Txn;
  it("filters by Dubai calendar day", () => { const r = [row("2026-06-30T19:59:00Z"), row("2026-06-30T20:01:00Z", "deduction")]; expect(filterTxns(r, { from: "2026-07-01" })).toEqual([r[1]]); expect(filterTxns(r, { to: "2026-06-30" })).toEqual([r[0]]); expect(filterTxns(r, { type: "deductions" })).toEqual([r[1]]); expect(monthOf(r[1]!.created_at)).toBe("2026-07"); });
  it("keeps CSV cells inert", () => { expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`); expect(csvCell("-1710.00")).toBe('"-1710.00"'); });
});
it("describes rule changes in words", () => expect(diffRules({ packages: [{ key: "growth", bonus_bp: 1000 }] }, { packages: [{ key: "growth", bonus_bp: 1200 }] })).toEqual([{ path: "packages › growth › bonus", before: "10%", after: "12%" }]));
