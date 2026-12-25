"use client";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
/** Side drawer on desktop, bottom sheet on phones. Focus is trapped and Escape closes it. */
export function Sheet({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: React.ReactNode; wide?: boolean }) {
  const t = useTranslations("common");
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 data-[state=open]:animate-[fade_.2s]" />
      <Dialog.Content aria-describedby={description ? undefined : ""} className={cn("fixed z-50 overflow-y-auto bg-surface p-6 shadow-float outline-none data-[state=open]:animate-[rise_.25s_ease-out] max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[92dvh] max-md:rounded-t-card md:inset-y-4 md:end-4 md:rounded-card", wide ? "md:w-[680px]" : "md:w-[460px]")}>
        <div className="mb-5 flex items-start gap-3"><div className="grid gap-1"><Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title>{description && <Dialog.Description className="text-muted">{description}</Dialog.Description>}</div>
          <Dialog.Close aria-label={t("close")} className="-me-2 -mt-2 ms-auto grid size-11 shrink-0 place-items-center rounded-full hover:bg-black/5"><X className="size-4" /></Dialog.Close></div>
        {children}
      </Dialog.Content></Dialog.Portal></Dialog.Root>
  );
}
