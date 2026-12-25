import { useId } from "react";
import { cn } from "@/lib/utils";
export const inputStyle = "min-h-11 w-full rounded-2xl border border-line bg-white px-4 text-sm placeholder:text-muted aria-invalid:border-accent-ink";
export function Field({ label, hint, error, className, ...p }: React.ComponentProps<"input"> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  return (
    <div className={cn("grid gap-1.5", className)}>
      <label htmlFor={id} className="font-medium">{label}</label>
      <input id={id} className={inputStyle} aria-invalid={!!error || undefined} aria-describedby={hint || error ? `${id}-d` : undefined} {...p} />
      {(error || hint) && <p id={`${id}-d`} className={cn("text-xs", error ? "text-accent-ink" : "text-muted")}>{error ?? hint}</p>}
    </div>
  );
}
