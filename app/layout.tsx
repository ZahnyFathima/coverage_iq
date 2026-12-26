import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Anton, Urbanist, IBM_Plex_Sans_Arabic } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { Toaster } from "sonner";
import { Intro } from "@/components/intro/intro";
import { Ombre } from "@/components/ombre";
import "./globals.css";

const urbanist = Urbanist({ subsets: ["latin"], variable: "--font-urbanist" });
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton" });
const arabic = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--font-arabic" });
export const metadata: Metadata = { title: { default: "Coverage IQ Media Wallet", template: "%s · Coverage IQ" }, description: "Pre-load your PR budget. Watch coverage land. Get more for committing more." };
export const viewport: Viewport = { themeColor: "#E6E8EB" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className={`${urbanist.variable} ${anton.variable} ${arabic.variable}`}>
      <body><NextIntlClientProvider><Ombre />{children}<Intro play={!(await cookies()).has("nointro")} /><Toaster position="top-center" dir={locale === "ar" ? "rtl" : "ltr"} /></NextIntlClientProvider></body>
    </html>
  );
}
