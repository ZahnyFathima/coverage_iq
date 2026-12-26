// Lets a page start before all its data has arrived; without it a slow connection could draw the page twice.
export default function Loading() { return <div aria-busy="true" className="min-h-dvh" />; }
