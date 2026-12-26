import { createHash } from "node:crypto";
/** Text matching shared by the checks, the quote verifier and the snapshot highlighter. No AI in here. */
const SAME: Record<string, string> = { "‘": "'", "’": "'", "‚": "'", "‛": "'", "`": "'", "´": "'", "“": '"', "”": '"', "„": '"', "«": '"', "»": '"', "–": "-", "—": "-", "‐": "-", "‑": "-", "−": "-", "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ی": "ي", "ک": "ك" };
const DROP = /[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00AD]/;

/** Folds text for comparison and remembers where each folded character came from in the original. */
export function fold(text: string) {
  let s = ""; const at: number[] = []; let i = 0;
  for (const ch of text) {
    const n = DROP.test(ch) ? "" : [...ch.normalize("NFKC")].map((c) => SAME[c] ?? c).join("").toLowerCase();
    for (const c of n) {
      if (DROP.test(c)) continue;
      if (/\s/.test(c)) { if (s && !s.endsWith(" ")) { s += " "; at.push(i); } }
      else { for (let k = 0; k < c.length; k++) at.push(i); s += c; }
    }
    i += ch.length;
  }
  return { s, at };
}
export const normalise = (t: string) => fold(t).s.trim();
export const hash = (t: string) => createHash("sha256").update(normalise(t)).digest("hex");

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isArabic = (s: string) => /[\u0600-\u06FF]/.test(s);
/** Finds a name as whole words. Arabic names may carry an attached و/ف/ب/ل/ك and ال. */
export function findName(text: string, name: string): [number, number] | null {
  const n = normalise(name); if (!n) return null;
  const f = fold(text); const m = new RegExp(`(?<![\\p{L}\\p{N}])(?:${isArabic(n) ? "[وفبلك]{0,2}(?:ال)?" : ""})${esc(n)}(?![\\p{L}\\p{N}])`, "u").exec(f.s);
  return m ? [f.at[m.index]!, f.at[m.index + m[0].length - 1]! + 1] : null;
}
/** Where a quote sits in the original text, or null if the article never says it. */
export function findQuote(text: string, quote: string): [number, number] | null {
  const q = normalise(quote).replace(/^[\s."'…]+|[\s."'…]+$/g, ""); if (q.length < 3) return null;
  const f = fold(text); const i = f.s.indexOf(q);
  return i < 0 ? null : [f.at[i]!, f.at[i + q.length - 1]! + 1];
}
export function around(text: string, [a, b]: [number, number], pad = 80) {
  const from = Math.max(0, text.lastIndexOf(" ", Math.max(0, a - pad)) + (a > pad ? 1 : 0)), end = text.indexOf(" ", Math.min(text.length, b + pad)), to = end < 0 ? text.length : end;
  return `${from > 0 ? "…" : ""}${text.slice(from, to).replace(/\s+/g, " ").trim()}${to < text.length ? "…" : ""}`;
}
export const brandNames = (c: { brand_name: string; brand_name_ar?: string | null; brand_aliases?: string[] | null }) =>
  [...new Set([c.brand_name, c.brand_name_ar, ...(c.brand_aliases ?? [])].filter((x): x is string => !!x?.trim()).flatMap((x) => x.includes("&") ? [x, x.replace(/\s*&\s*/g, " and ")] : [x]))];
export function findAny(text: string, names: string[]) { for (const n of names) { const r = findName(text, n); if (r) return r; } return null; }

export function language(text: string): "ar" | "en" | null {
  const ar = (text.match(/[\u0621-\u064A]/g) ?? []).length, en = (text.match(/[A-Za-z]/g) ?? []).length;
  return ar + en < 40 ? null : ar > en ? "ar" : "en";
}
const TRACK = /^(utm_|fbclid|gclid|mc_|ref$|source$)/i;
export function linkKey(url: string) {
  try {
    const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return null;
    const q = [...u.searchParams].filter(([k]) => !TRACK.test(k)).sort().map(([k, v]) => `${k}=${v}`).join("&");
    return u.hostname.toLowerCase().replace(/^www\./, "") + u.pathname.replace(/\/+$/, "").toLowerCase() + (q ? `?${q}` : "");
  } catch { return null; }
}
export const findLink = (links: string[], want: string) => { const k = linkKey(want); return k ? links.find((l) => linkKey(l) === k) ?? null : null; };
