import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

/** Pages come from URLs people paste, so nothing here may reach the server's own network. */
const blocked = new net.BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) blocked.addSubnet(a, n, "ipv4");
for (const [a, n] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["2001:db8::", 32], ["2001::", 32], ["2002::", 16]] as const) blocked.addSubnet(a, n, "ipv6");
export function privateAddress(ip: string) {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1] ?? ip;
  return net.isIPv4(v4) ? blocked.check(v4, "ipv4") : !net.isIPv6(v4) || /^::ffff:/i.test(v4) || blocked.check(v4, "ipv6");
}
/** The app's own demo articles are the one exception. */
const ours = (u: URL) => { try { return u.origin === new URL(process.env.APP_URL ?? "").origin && u.pathname.startsWith("/demo-press/"); } catch { return false; } };
const guarded: net.LookupFunction = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (e, list) => {
  if (e) return cb(e, "", 0);
  const bad = !list.length || list.some((x) => privateAddress(x.address));
  if (bad) return cb(Object.assign(new Error("blocked address"), { code: "BLOCKED" }), "", 0);
  if ((opts as dns.LookupAllOptions).all) (cb as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, list); else cb(null, list[0]!.address, list[0]!.family);
});

export type Page = { status: number; finalUrl: string; html: string };
const MAX = 4 * 1024 * 1024;
function get(url: URL, ms: number): Promise<{ status: number; location?: string; body: Buffer; type: string }> {
  return new Promise((ok, no) => {
    const own = ours(url), host = url.hostname.replace(/^\[|\]$/g, "");
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || (!own && ((url.port && !["80", "443"].includes(url.port)) || (net.isIP(host) && privateAddress(host))))) return no(new Error("blocked address"));
    const req = (url.protocol === "https:" ? https : http).get(url, { lookup: own ? undefined : guarded, signal: AbortSignal.timeout(ms), headers: { "user-agent": "CoverageIQ-Verifier/1.0 (checks published coverage; +https://coverage-iq.vercel.app/how-it-works)", accept: "text/html,application/xhtml+xml", "accept-encoding": "gzip, deflate, br", "accept-language": "en,ar" } }, (res) => {
      const enc = res.headers["content-encoding"]; const out = enc === "gzip" || enc === "deflate" ? res.pipe(zlib.createUnzip()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : res;
      const parts: Buffer[] = []; let size = 0;
      out.on("data", (c: Buffer) => { size += c.length; if (size > MAX) { req.destroy(); no(new Error("page too large")); } else parts.push(c); });
      out.on("end", () => ok({ status: res.statusCode ?? 0, location: res.headers.location, body: Buffer.concat(parts), type: res.headers["content-type"] ?? "" }));
      out.on("error", no); res.on("error", no);
    });
    req.on("error", no);
  });
}
/** Follows up to five redirects, checking every hop. */
export async function fetchPage(address: string, ms = 15_000): Promise<Page> {
  let url = new URL(address);
  for (let hop = 0; hop < 6; hop++) {
    const r = await get(url, ms);
    if (r.status >= 300 && r.status < 400 && r.location) { url = new URL(r.location, url); continue; }
    const cs = /charset=["']?([\w-]+)/i.exec(r.type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(r.body.subarray(0, 2048).toString("latin1"))?.[1] ?? "utf-8";
    let html; try { html = new TextDecoder(cs).decode(r.body); } catch { html = r.body.toString("utf8"); }
    return { status: r.status, finalUrl: url.href, html };
  }
  throw new Error("too many redirects");
}

export type Article = { title: string; text: string; links: string[]; paywalled: boolean };
const parse = (html: string) => parseHTML(/<body[\s>]/i.test(html) ? html : `<!doctype html><html><head></head><body>${html}</body></html>`).document; // scripts never run
const absolute = (href: string, base: string) => { try { return new URL(href, base).href; } catch { return href; } };
export function extract(html: string, url: string): Article {
  const doc = parse(html); const base = absolute(doc.querySelector("base[href]")?.getAttribute("href") ?? "", url);
  const free = /"isAccessibleForFree"\s*:\s*"?false/i.test(html);
  const title = doc.querySelector("h1")?.textContent?.trim() || doc.title;
  const a = new Readability(doc as unknown as Document).parse();
  const box = parse(a?.content ?? ""); box.querySelectorAll("p,li,h1,h2,h3,h4,blockquote,div,br").forEach((n) => n.append("\n"));
  const text = (box.body.textContent ?? "").replace(/[ \t\u00a0]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  const words = text.split(/\s+/).length;
  return { title: (title || a?.title || "").replace(/\s+/g, " ").trim(), text, links: [...new Set([...box.querySelectorAll("a[href]")].map((x) => absolute(x.getAttribute("href")!, base)))].slice(0, 500),
    paywalled: words < 250 && (free || /subscribe (now )?to (continue|read)|subscribers? only|to continue reading|already a subscriber|للمشتركين فقط|اشترك لمواصلة/i.test(html)) };
}
/** Sites often answer a removed article with their front page or a section page instead of a 404. */
export function sentElsewhere(asked: string, got: string) {
  const a = new URL(asked).pathname.replace(/\/+$/, ""), b = new URL(got).pathname.replace(/\/+$/, "");
  if (a === b || !a) return false;
  const parts = b.split("/").filter(Boolean); return !parts.length || /^(404|not-?found|error)$/i.test(parts.at(-1)!) || (parts.length === 1 && parts[0]!.length <= 20 && !/\d|.*-.*-/.test(parts[0]!) && a.split("/").length > 2);
}
