// Lets a page start before all its data has arrived; without it a slow connection could draw the page twice.
export default function Loading() { return <div aria-busy="true" className="grid animate-pulse gap-6"><div className="h-8 w-48 rounded-full bg-black/5" /><div className="h-64 rounded-card bg-black/5" /><div className="h-64 rounded-card bg-black/5" /></div>; }
