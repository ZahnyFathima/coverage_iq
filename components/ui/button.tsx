import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";
const styles = cva("inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition hover:-translate-y-0.5 disabled:pointer-events-none disabled:opacity-50", {
  variants: { variant: { ink: "bg-surface-ink text-white hover:bg-black", soft: "border border-line bg-white/70 hover:bg-white", ghost: "hover:bg-black/5", danger: "bg-accent-ink text-white" } },
  defaultVariants: { variant: "ink" },
});
export function Button({ className, variant, asChild, ...p }: React.ComponentProps<"button"> & VariantProps<typeof styles> & { asChild?: boolean }) {
  const C = asChild ? Slot.Root : "button";
  return <C className={cn(styles({ variant }), className)} {...p} />;
}
