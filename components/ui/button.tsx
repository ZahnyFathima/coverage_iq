import { cloneElement, isValidElement } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const styles = cva("inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition hover:-translate-y-0.5 disabled:pointer-events-none disabled:opacity-50", {
  variants: { variant: { ink: "bg-surface-ink text-white hover:bg-black", soft: "border border-line bg-white/70 hover:bg-white", ghost: "hover:bg-black/5", danger: "bg-accent-ink text-white" } },
  defaultVariants: { variant: "ink" },
});
/** `asChild` styles the link inside directly. A Slot would run in the browser and could start before a server-rendered link has arrived. */
export function Button({ className, variant, asChild, children, ...p }: React.ComponentProps<"button"> & VariantProps<typeof styles> & { asChild?: boolean }) {
  const look = cn(styles({ variant }), className);
  if (asChild && isValidElement<{ className?: string }>(children)) return cloneElement(children, { ...p, ...children.props, className: cn(look, children.props.className) });
  return <button className={look} {...p}>{children}</button>;
}
