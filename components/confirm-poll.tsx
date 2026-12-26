"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
export function ConfirmPoll({ id }: { id: string }) {
  const t = useTranslations("topup"); const router = useRouter(); const [slow, setSlow] = useState(false);
  useEffect(() => {
    let n = 0; let stop = false; let timer: ReturnType<typeof setTimeout>;
    const tick = async () => { try { const r = await (await fetch(`/api/topups/${id}`)).json(); if (stop) return; if (r.status !== "pending") router.refresh(); /* keep going until the refreshed page replaces this one */ } catch { /* keep trying */ } if (++n === 15) setSlow(true); if (!stop && n < 60) timer = setTimeout(tick, n < 15 ? 2000 : 5000); };
    timer = setTimeout(tick, 1000); return () => { stop = true; clearTimeout(timer); };
  }, [id, router]);
  return <section className="card mx-auto grid max-w-md justify-items-center gap-4 py-12 text-center" role="status"><span className="size-14 animate-pulse rounded-full bg-gradient-to-br from-accent to-[#7CC0FF]" /><h1 className="text-xl font-semibold">{t("confirming")}</h1><p className="text-muted">{t(slow ? "confirmingSlow" : "confirmingBody")}</p>{slow && <Button variant="soft" onClick={() => router.refresh()}>{t("checkAgain")}</Button>}</section>;
}
