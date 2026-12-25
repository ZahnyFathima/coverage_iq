export default function Loading() {
  return <div aria-busy="true" className="grid animate-pulse gap-6 xl:grid-cols-[1fr_340px]"><div className="grid gap-6"><div className="h-64 rounded-card bg-black/5" /><div className="h-40 rounded-card bg-black/5" /><div className="h-56 rounded-card bg-black/5" /></div><div className="hidden h-96 rounded-card bg-black/5 xl:block" /></div>;
}
