import "server-only";
import { getLocale } from "next-intl/server";
import { makeFormat } from "@/lib/format";
import { getProfile } from "@/lib/session";
export const getFormat = async () => makeFormat((await getLocale()) as "en" | "ar", (await getProfile()).digits);
