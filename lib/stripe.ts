import "server-only";
import Stripe from "stripe";
let cached: Stripe | null = null;
/** Null until STRIPE_SECRET_KEY is set, so screens can say so instead of crashing. STRIPE_API_BASE points tests at stripe-mock. */
export function stripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!cached) { const base = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
    cached = new Stripe(key, base ? { host: base.hostname, port: Number(base.port), protocol: base.protocol.replace(":", "") as "http" } : {}); }
  return cached;
}
export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
