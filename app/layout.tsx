import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Doto, IBM_Plex_Sans_Arabic } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { Toaster } from "sonner";
import "./globals.css";

const doto = Doto({ subsets: ["latin"], weight: ["800"], variable: "--font-doto" });
const arabic = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--font-arabic" });
export const metadata: Metadata = { title: { default: "Coverage IQ Media Wallet", template: "%s · Coverage IQ" }, description: "Pre-load your PR budget. Watch coverage land. Get more for committing more." };
export const viewport: Viewport = { themeColor: "#E8E8E8" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className={`${GeistSans.variable} ${GeistMono.variable} ${doto.variable} ${arabic.variable}`}>
      <body><NextIntlClientProvider>{children}<Toaster position="top-center" dir={locale === "ar" ? "rtl" : "ltr"} /></NextIntlClientProvider></body>
    </html>
  );
}
