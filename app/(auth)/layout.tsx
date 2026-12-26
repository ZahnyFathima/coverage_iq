import Link from "next/link";
import { Logo } from "@/components/logo";
import { LanguageToggle } from "@/components/language-toggle";
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 py-6">
      <header className="flex items-center justify-between"><Link href="/sign-in" aria-label="Coverage IQ"><Logo /></Link><LanguageToggle /></header>
      <main className="mx-auto my-auto w-full max-w-md py-10">{children}</main>
    </div>
  );
}
