import { formatAED, formatNumber, formatPct, toDigits, type Digits, type Locale } from "@/lib/money";
export type Named = { name: string; name_ar: string };
/** One place for how amounts, dates and names look for a given person. Works on server and client. */
export function makeFormat(locale: Locale, digits: Digits) {
  const ar = locale === "ar"; const tag = ar ? "ar-AE-u-nu-latn" : "en-GB"; const tz = "Asia/Dubai";
  const d = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat(tag, { timeZone: tz, ...o }); return (v: string | Date) => toDigits(f.format(new Date(v)), digits); };
  const int = new Intl.NumberFormat("en-US");
  return {
    locale, digits, ar,
    money: (fils: number, short = false) => formatAED(fils, { locale, digits, short }),
    num: (fils: number) => formatNumber(fils, { digits }),
    pct: (bp: number) => formatPct(bp, digits),
    int: (n: number) => toDigits(int.format(n), digits),
    date: d({ day: "numeric", month: "short", year: "numeric" }), day: d({ day: "numeric", month: "short" }), month: d({ month: "short", year: "2-digit" }),
    time: d({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
    ago: (v: string | Date) => { const m = Math.max(0, Math.round((Date.now() - +new Date(v)) / 6e4)); const r = new Intl.RelativeTimeFormat(ar ? "ar-AE-u-nu-latn" : "en-GB", { numeric: "auto" }); return toDigits(m < 60 ? r.format(-Math.max(1, m), "minute") : m < 1440 ? r.format(-Math.round(m / 60), "hour") : r.format(-Math.round(m / 1440), "day"), digits); },
    name: (p: Named) => (ar ? p.name_ar : p.name), text: (s: string) => toDigits(s, digits),
  };
}
export type Format = ReturnType<typeof makeFormat>;
