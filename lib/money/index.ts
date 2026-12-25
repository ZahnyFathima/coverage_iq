/**
 * Money helpers. Every amount is an integer number of fils (1 AED = 100 fils); every rate is integer basis points.
 * Postgres is the authority for anything that moves credit. These functions format, parse and preview.
 */
export type Digits = "latin" | "arabic";
export type Locale = "en" | "ar";

const ARABIC = "٠١٢٣٤٥٦٧٨٩";

function assertFils(fils: number) {
  if (!Number.isSafeInteger(fils)) throw new RangeError("Amount must be a whole number of fils");
}

export function toDigits(text: string, digits: Digits): string {
  if (digits === "latin") return text;
  return text
    .replace(/(\d),(?=\d)/g, "$1٬")
    .replace(/(\d)\.(?=\d)/g, "$1٫")
    .replace(/\d/g, (d) => ARABIC[Number(d)]!);
}

/** 2750000 -> "27,500.00". Built from integer parts, never by dividing into a float. */
export function formatNumber(fils: number, opts: { digits?: Digits; short?: boolean } = {}): string {
  assertFils(fils);
  const abs = Math.abs(fils);
  const cents = abs % 100;
  const whole = String((abs - cents) / 100).replace(/\B(?=(\d{3})+$)/g, ",");
  const text = opts.short && cents === 0 ? whole : `${whole}.${String(cents).padStart(2, "0")}`;
  return toDigits((fils < 0 ? "-" : "") + text, opts.digits ?? "latin");
}

export function formatAED(fils: number, opts: { locale?: Locale; digits?: Digits; short?: boolean } = {}): string {
  const n = formatNumber(fils, opts);
  // The left-to-right mark keeps the minus in front of the number inside Arabic text.
  return opts.locale === "ar" ? `${fils < 0 ? "\u200E" : ""}${n} د.إ` : `AED ${n}`;
}

/** Plain decimal for CSV: 171000 -> "1710.00" */
export const toDecimal = (fils: number) => formatNumber(fils).replace(/,/g, "");

/** Reads what a person typed ("12,500.5", "١٢٥٠٠") into fils. Returns null for anything that isn't an amount. */
export function parseAED(input: string): number | null {
  const text = input
    .trim()
    .replace(/[٠-٩]/g, (d) => String(ARABIC.indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/[,٬\s]/g, "");
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(text);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

export const formatPct = (bp: number, digits: Digits = "latin") =>
  toDigits(`${Math.floor(bp / 100)}${bp % 100 ? "." + String(bp % 100).padStart(2, "0").replace(/0$/, "") : ""}%`, digits);

export type Band = { min_fils: number; bonus_bp: number };
export const bonusRate = (amount: number, bands: Band[]) =>
  bands.reduce((best, b) => (amount >= b.min_fils ? Math.max(best, b.bonus_bp) : best), 0);

/** Floors to the fils. */
export const bonusFor = (amount: number, bp: number) => mulBp(amount, bp);
/** Rounds half-up to the fils. */
export const vatFor = (amount: number, bp = 500) => Number((BigInt(amount) * BigInt(bp) + 5000n) / 10000n);
const mulBp = (amount: number, bp: number) => Number((BigInt(amount) * BigInt(bp)) / 10000n);

/** Discounts add together, then the cap applies, then the charge floors to the fils once. */
export function priceWithDiscounts(list: number, discountsBp: number[], capBp: number) {
  assertFils(list);
  const raw = discountsBp.reduce((a, b) => a + b, 0);
  const applied = Math.min(raw, capBp);
  const charged = mulBp(list, 10000 - applied);
  return { raw, applied, capped: raw > applied, charged, discount: list - charged };
}

/** 1 - (1 - cap) / (1 + bonus), in basis points, rounded up so it never understates the discount. */
export function effectiveDiscountBp(capBp: number, maxBonusBp: number) {
  return 10000 - Math.floor(((10000 - capBp) * 10000) / (10000 + maxBonusBp));
}
export const withinCeiling = (capBp: number, maxBonusBp: number, ceilingBp: number) =>
  (10000 - capBp) * 10000 >= (10000 - ceilingBp) * (10000 + maxBonusBp);

/** Shortfall rounded up to the next AED 500, never below the minimum top-up. */
export const suggestTopup = (shortfall: number, min = 200_000) => Math.max(min, Math.ceil(shortfall / 50_000) * 50_000);

export const tierGap = (threshold: number, spend: number) => Math.max(0, threshold - spend);
export const nearTier = (threshold: number, spend: number, withinFils = 300_000, withinBp = 1500) => {
  const gap = tierGap(threshold, spend);
  return gap > 0 && gap <= Math.max(withinFils, mulBp(threshold, withinBp));
};

export type Mix = { tier1: number; business: number; digital: number; cost: number };
/**
 * "What your balance buys": as many tier-1 placements as fit while leaving room for two digital ones, then fill with digital.
 * Prices are the cheapest the client can book in each tier. Up to three different example mixes.
 */
export function whatBalanceBuys(available: number, cheapest: { tier1?: number; business?: number; digital?: number }): Mix[] {
  const { tier1, business, digital } = cheapest;
  const out: Mix[] = [];
  const add = (lead: "tier1" | "business", price?: number) => {
    if (!price || !digital) return;
    let n = 0;
    while ((n + 1) * price + 2 * digital <= available) n++;
    if (!n) return;
    const d = Math.floor((available - n * price) / digital);
    out.push({ tier1: 0, business: 0, [lead]: n, digital: d, cost: n * price + d * digital } as Mix);
  };
  add("tier1", tier1);
  add("business", business);
  if (digital && available >= digital) {
    const d = Math.floor(available / digital);
    out.push({ tier1: 0, business: 0, digital: d, cost: d * digital });
  } else {
    // Nothing digital fits: show a single larger placement only if one does.
    if (business && available >= business) out.push({ tier1: 0, business: 1, digital: 0, cost: business });
    if (tier1 && available >= tier1) out.push({ tier1: 1, business: 0, digital: 0, cost: tier1 });
  }
  return out.slice(0, 3);
}
