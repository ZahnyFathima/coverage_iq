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
    name: (p: Named) => (ar ? p.name_ar : p.name), text: (s: string) => toDigits(s, digits),
  };
}
export type Format = ReturnType<typeof makeFormat>;
