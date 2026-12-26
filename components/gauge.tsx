/** Half-circle dial. The value is also given in words beside it. */
export function Gauge({ pct, label, className }: { pct: number; label: string; className?: string }) {
  const a = Math.PI * (1 - pct / 100); const at = (r: number) => [100 + r * Math.cos(a), 100 - r * Math.sin(a)] as const; const [x, y] = at(84), [i, j] = at(70);
  return <svg viewBox="0 0 200 112" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className={className}>
    <path d="M12 100A88 88 0 0 1 188 100" fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="14" /><path d="M12 100A88 88 0 0 1 188 100" fill="none" stroke="currentColor" strokeWidth="3" pathLength={100} strokeDasharray={`${pct} 100`} />
    <path d={`M100 100L${i.toFixed(1)} ${j.toFixed(1)}`} stroke="currentColor" strokeWidth="1.5" /><circle cx="100" cy="100" r="3" fill="currentColor" /><circle cx={x.toFixed(1)} cy={y.toFixed(1)} r="4" fill="var(--color-accent)" /></svg>;
}
