import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
export default getRequestConfig(async () => {
  const locale = (await cookies()).get("locale")?.value === "ar" ? "ar" : "en";
  return { locale, timeZone: "Asia/Dubai", messages: (await import(`../../messages/${locale}.json`)).default };
});
