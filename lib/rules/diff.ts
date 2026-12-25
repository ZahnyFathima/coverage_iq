import { formatAED, formatPct } from "@/lib/money";
type J = unknown;
const show = (key: string, v: J): string => typeof v === "number" ? (key.endsWith("_fils") ? formatAED(v) : key.endsWith("_bp") || key === "bp" ? formatPct(v) : String(v)) : typeof v === "boolean" ? (v ? "on" : "off") : Array.isArray(v) ? v.join(", ") : v === undefined ? "none" : String(v);
/** Every changed value between two rulebooks, in words an admin can check. */
export function diffRules(a: J, b: J, path: string[] = []): { path: string; before: string; after: string }[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  const obj = (x: J): x is Record<string, J> => !!x && typeof x === "object" && !(Array.isArray(x) && x.every((y) => typeof y !== "object"));
  if (obj(a) && obj(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => { const x = a[k] as { key?: string } | undefined, y = b[k] as { key?: string } | undefined; return diffRules(a[k], b[k], [...path, x?.key ?? y?.key ?? (/^\d+$/.test(k) ? `#${Number(k) + 1}` : k)]); });
  const key = path.at(-1) ?? ""; return [{ path: path.map((p) => p.replace(/_(fils|bp)$/, "").replace(/_/g, " ")).join(" › "), before: obj(a) ? "present" : show(key, a), after: obj(b) ? "added" : b === undefined ? "removed" : show(key, b) }];
}
