"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
/** The top bar keeps its balance and tier between pages, so it is updated whenever someone comes back to this window. */
export function Fresh() {
  const router = useRouter();
  useEffect(() => {
    let last = 0;
    const update = () => { if (document.visibilityState !== "visible" || Date.now() - last < 2000) return; last = Date.now(); router.refresh(); };
    window.addEventListener("focus", update); document.addEventListener("visibilitychange", update);
    return () => { window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update); };
  }, [router]);
  return null;
}
