import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const dev = process.env.NODE_ENV !== "production";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase}`,
  "font-src 'self'",
  `connect-src 'self' ${supabase}${dev ? " ws:" : ""}`,
  "form-action 'self' https://checkout.stripe.com",
  "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@react-pdf/renderer"],
  outputFileTracingIncludes: { "/**": ["./node_modules/@fontsource/ibm-plex-sans-arabic/files/*-{arabic,latin}-{400,600}-normal.woff", "./node_modules/pdfkit/js/standard-fonts/**/*"] },
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  headers: async () => [{ source: "/(.*)", headers: [
    { key: "Content-Security-Policy", value: csp },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ] }],
};
export default createNextIntlPlugin("./lib/i18n/request.ts")(config);
