"use client";
import { createContext, useContext, useMemo } from "react";
import { useLocale } from "next-intl";
import { makeFormat } from "@/lib/format";
import type { Digits } from "@/lib/money";
const Ctx = createContext<Digits>("latin");
export const FormatProvider = ({ digits, children }: { digits: Digits; children: React.ReactNode }) => <Ctx value={digits}>{children}</Ctx>;
export function useFormat() { const l = useLocale() as "en" | "ar"; const d = useContext(Ctx); return useMemo(() => makeFormat(l, d), [l, d]); }
