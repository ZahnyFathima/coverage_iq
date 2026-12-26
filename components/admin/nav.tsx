"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
const GROUPS = [["Work", [["", "Overview"], ["/review", "Review queue"], ["/placements", "Placements"], ["/guarantee", "Guarantee"], ["/support", "Support"]]], ["Clients and money", [["/clients", "Clients"], ["/refunds", "Refunds & adjustments"]]], ["Setup", [["/rate-card", "Rate card"], ["/rules", "Rules"], ["/audit-log", "Audit log"]]]] as const;
/** A grouped side menu on wide screens, one scrolling row on small ones. */
export function AdminNav({ counts }: { counts: Record<string, number> }) {
  const path = usePathname();
  return <nav aria-label="Admin" className="-mx-1 flex gap-1.5 overflow-x-auto p-1 lg:mx-0 lg:grid lg:gap-6 lg:p-0">{GROUPS.map(([g, items]) => <div key={g} className="flex gap-1.5 lg:grid lg:gap-1"><p className="px-4 pb-1 text-xs text-muted max-lg:hidden">{g}</p>{items.map(([h, l]) => { const on = h ? path.startsWith(`/admin${h}`) : path === "/admin"; return <Link key={h} href={`/admin${h}`} aria-current={on ? "page" : undefined} className={cn("flex min-h-11 items-center gap-2 rounded-full px-4 font-medium whitespace-nowrap transition", on ? "bg-surface-ink text-white" : "hover:bg-white/80 max-lg:bg-white/75")}>{l}{!!counts[h] && <span className="ms-auto rounded-full bg-accent-ink px-2 text-xs text-white">{counts[h]}</span>}</Link>; })}</div>)}</nav>;
}
