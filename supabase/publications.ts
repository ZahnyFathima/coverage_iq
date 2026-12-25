// Placeholder rate card (prices, turnaround and audience are assumptions until Coverage IQ supplies real figures).
type P = [string, string, "tier1" | "business" | "digital", string[], string, number, number, number, number, string[]];
const all = ["beauty", "fintech", "fnb", "retail", "real_estate", "tech", "lifestyle"];
const rows: P[] = [
  ["Gulf News", "جلف نيوز", "tier1", ["en"], "UAE", 6000, 7, 14, 5200000, all],
  ["Khaleej Times", "خليج تايمز", "tier1", ["en"], "UAE", 5500, 7, 14, 4600000, all],
  ["The National", "ذا ناشيونال", "tier1", ["en"], "UAE", 6500, 10, 21, 3900000, all],
  ["Al Khaleej", "الخليج", "tier1", ["ar"], "UAE", 5000, 7, 14, 3100000, all],
  ["Al Bayan", "البيان", "tier1", ["ar"], "UAE", 4800, 7, 14, 2800000, all],
  ["Arab News", "عرب نيوز", "tier1", ["en"], "KSA", 6500, 10, 21, 4100000, all],
  ["Arabian Business", "أريبيان بزنس", "business", ["en"], "GCC", 4500, 7, 10, 1200000, ["fintech", "real_estate", "tech", "retail", "fnb", "beauty"]],
  ["Gulf Business", "جلف بزنس", "business", ["en"], "GCC", 3800, 7, 10, 850000, ["fintech", "real_estate", "tech", "retail", "fnb"]],
  ["Forbes Middle East", "فوربس الشرق الأوسط", "business", ["en", "ar"], "GCC", 7500, 14, 28, 1600000, ["fintech", "real_estate", "tech", "retail"]],
  ["Entrepreneur Middle East", "أنتربرونور الشرق الأوسط", "business", ["en"], "GCC", 3500, 7, 14, 600000, ["fintech", "tech", "fnb", "retail", "beauty"]],
  ["Campaign Middle East", "كامبين الشرق الأوسط", "business", ["en"], "GCC", 3200, 7, 14, 240000, ["retail", "tech", "fnb", "beauty", "lifestyle"]],
  ["Lovin Dubai", "لوفن دبي", "digital", ["en"], "UAE", 1800, 3, 7, 2100000, ["fnb", "lifestyle", "retail", "beauty", "real_estate"]],
  ["Time Out Dubai", "تايم آوت دبي", "digital", ["en"], "UAE", 2200, 5, 10, 1500000, ["fnb", "lifestyle", "retail", "beauty"]],
  ["What's On", "واتس أون", "digital", ["en"], "UAE", 1600, 3, 7, 1300000, ["fnb", "lifestyle", "retail", "beauty"]],
  ["Esquire Middle East", "إسكواير الشرق الأوسط", "digital", ["en"], "GCC", 2500, 7, 14, 700000, ["lifestyle", "retail", "beauty", "tech"]],
  ["Sayidaty (digital)", "سيدتي (رقمي)", "digital", ["ar"], "GCC", 2000, 5, 10, 3400000, ["beauty", "lifestyle", "fnb", "retail"]],
];
export const publications = rows.map(([name, name_ar, tier, languages, market, price, min, max, audience, sectors]) => ({
  name, name_ar, tier, languages, sectors,
  markets: market === "GCC" ? ["UAE", "KSA", "GCC"] : [market],
  list_price_fils: price * 100, turnaround_days_min: min, turnaround_days_max: max, audience_monthly: audience,
  audience_note: "Illustrative estimate", active: true,
}));
