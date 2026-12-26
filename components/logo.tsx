import { LETTERS } from "./intro/lettering";
/** The poster from the opening, small. */
export const Poster = ({ className = "h-12" }: { className?: string }) => <svg viewBox="28 20 524 480" aria-hidden className={`w-auto shrink-0 ${className}`}>{LETTERS.map((l, i) => <path key={i} d={l.d} fill="#0047F1" />)}</svg>;
export function Mark({ size = 40 }: { size?: number }) {
  return (
    <span aria-hidden className="inline-grid shrink-0 place-items-center rounded-full bg-surface-ink" style={{ width: size, height: size }}>
      <span className="rounded-full bg-gradient-to-br from-accent to-[#7CC0FF]" style={{ width: size * 0.42, height: size * 0.42 }} />
    </span>
  );
}
export const Logo = () => <span className="inline-flex items-center"><Poster /><span className="sr-only">Coverage IQ</span></span>;
