"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { LETTERS } from "./lettering";

/** The opening: the poster draws itself, the camera dives into the blue "I", and the page opens out of it.
 *  It lives in the root layout, so it plays each time the site is opened or refreshed, but not when moving between pages.
 *  Timing lives in CSS, so it runs and clears itself even before (or without) React. */
export function Intro({ play }: { play: boolean }) {
  const t = useTranslations("intro"); const path = usePathname();
  const [show, setShow] = useState(play && !path.startsWith("/demo-press") && path !== "/top-up/success");
  useEffect(() => {
    if (!show) return;
    const end = () => setShow(false); addEventListener("keydown", end);
    return () => removeEventListener("keydown", end);
  }, [show]);
  if (!show) return null;
  return (
    <div className="intro" dir="ltr" onClick={() => setShow(false)} onAnimationEnd={(e) => e.animationName === "intro-open" && setShow(false)}>
      <svg viewBox="0 0 579 520" role="img" aria-label="Coverage IQ">
        {LETTERS.map((l, i) => <g key={i}>
          <clipPath id={`intro-${i}`}><path d={l.d} clipRule="nonzero" /></clipPath>
          <path className="intro-pen" clipPath={`url(#intro-${i})`} d={l.s} pathLength={1} strokeWidth={l.w} style={{ animationDelay: `${l.at}s`, animationDuration: `${l.for}s` }} />
          <path className="intro-ink" d={l.d} style={{ animationDelay: `${l.at + l.for}s` }} />
        </g>)}
      </svg>
      <button type="button" className="intro-skip">{t("skip")}</button>
    </div>
  );
}
