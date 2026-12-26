import type { Named } from "@/lib/format";
import type { Mix } from "@/lib/money";
import type { GuaranteeStatus, LiveQuote, Placement, PubTier, Quote, Status, Tier } from "@/lib/types";
import type { Check } from "@/lib/coverage";
/** What a tool shows on screen. Every number here comes from the database, never from the model's text. */
export type PlacementLine = { id: string; pub: Named; status: Status; guarantee: GuaranteeStatus; until: string | null; charged: number; brand?: string };
export type Card =
  | { kind: "balance"; total: number; reserved: number; available: number; expiring: { expires_at: string; amount: number }[]; brand?: string }
  | { kind: "transactions"; rows: { id: string; type: string; pub: Named | null; amount: number; date: string }[] }
  | { kind: "breakdown"; type: string; pub: Named; quote: Quote; charged: number; lowered: number; date: string; placement: string; verified: string | null; returned: number; lots: { source: string; amount: number }[] }
  | { kind: "placements"; rows: PlacementLine[]; admin?: boolean }
  | { kind: "receipt"; pub: Named; placement: Pick<Placement, "id" | "status" | "review_note" | "total_refunded_fils" | "refunded" | "verified_at">; check: Check }
  | { kind: "publications"; rows: { id: string; pub: Named; tier: PubTier; price: number }[] }
  | { kind: "mixes"; amount: number; rows: Mix[] }
  | { kind: "price"; pub: Named; quote: LiveQuote }
  | { kind: "tier"; tier: Tier; next: Tier | null; toGo: number | null; progress: number; threshold: number | null; unlock: string | null; unlock_ar: string | null }
  | { kind: "proposal"; pub: Named; quote: LiveQuote; href: string; topup: number }
  | { kind: "lead"; message: string }
  | { kind: "clients"; rows: { id: string; brand: string; available: number; low: boolean; tier: Tier }[] };
export type Event = { t: "start"; conversation: string } | { t: "text"; v: string } | { t: "tool"; name: string } | { t: "card"; card: Card } | { t: "error"; code: "offline" | "limit" | "failed"; minutes?: number } | { t: "done" };
export type Saved = { role: "user" | "assistant"; content: string; cards: Card[] };
