"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
const ITEMS = [["", "Overview"], ["/clients", "Clients"], ["/placements", "Placements"], ["/review", "Review queue"], ["/guarantee", "Guarantee"], ["/support", "Support"], ["/refunds", "Refunds & adjustments"], ["/rate-card", "Rate card"], ["/rules", "Rules"], ["/audit-log", "Audit log"]] as const;
export function AdminNav({ counts }: { counts: Record<string, number> }) { const path = usePathname(); return <nav aria-label="Admin" className="-mx-1 flex gap-1.5 overflow-x-auto p-1">{ITEMS.map(([h, l]) => { const on = h ? path.startsWith(`/admin${h}`) : path === "/admin"; return <Link key={h} href={`/admin${h}`} aria-current={on ? "page" : undefined} className={cn("pill px-4", on && "border-ink bg-surface-ink text-white hover:bg-surface-ink")}>{l}{!!counts[h] && <span className="rounded-full bg-accent-ink px-2 text-xs text-white">{counts[h]}</span>}</Link>; })}</nav>; }
