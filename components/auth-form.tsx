"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { requestReset, sendMagicLink, signIn, signUp, updatePassword } from "@/lib/auth-actions";

type Mode = "signin" | "magic" | "signup" | "reset" | "update";
const actions = { signin: signIn, magic: sendMagicLink, signup: signUp, reset: requestReset, update: updatePassword };

export function AuthForm({ mode: initial, next, problem }: { mode: Mode; next?: string; problem?: boolean }) {
  const [mode, setMode] = useState<Mode>(initial);
  return <Form key={mode} mode={mode} setMode={setMode} next={next} problem={problem} />;
}

function Form({ mode, setMode, next, problem }: { mode: Mode; setMode: (m: Mode) => void; next?: string; problem?: boolean }) {
  const t = useTranslations("auth"); const te = useTranslations("errors");
  const [state, action, busy] = useActionState(actions[mode], null);
  if (state?.sent) return (
    <section className="card grid gap-3" role="status"><h1 className="text-4xl font-medium tracking-tight md:text-5xl">{t("checkEmail")}</h1>
      <p className="text-muted">{t(`sent.${mode as "signup" | "reset" | "magic"}`, { email: state.sent })}</p>
      <Link href="/sign-in" className="font-medium underline underline-offset-4">{t("backToSignIn")}</Link></section>
  );
  const error = state?.error ? te(state.error) : problem ? te("link_invalid") : null;
  return (
    <section className="card grid gap-5">
      <div className="grid gap-1"><h1 className="text-4xl font-medium tracking-tight md:text-5xl">{t(`title.${mode}`)}</h1><p className="text-muted">{t(`lead.${mode}`)}</p></div>
      {error && <p role="alert" className="rounded-2xl bg-danger/10 px-4 py-3 text-danger">{error}</p>}
      <form action={action} className="grid gap-4">
        {next && <input type="hidden" name="next" value={next} />}
        {mode === "signup" && <Field label={t("name")} name="full_name" autoComplete="name" required defaultValue={state?.fields?.full_name} />}
        {mode !== "update" && <Field label={t("email")} name="email" type="email" autoComplete="email" dir="ltr" required defaultValue={state?.fields?.email} />}
        {(mode === "signin" || mode === "signup" || mode === "update") && <Field label={t(mode === "update" ? "newPassword" : "password")} name="password" type="password" dir="ltr" required minLength={mode === "signin" ? undefined : 8} autoComplete={mode === "signin" ? "current-password" : "new-password"} hint={mode === "signin" ? undefined : t("passwordHint")} />}
        {mode === "update" && <Field label={t("confirmPassword")} name="confirm" type="password" dir="ltr" required autoComplete="new-password" />}
        <Button disabled={busy}>{busy ? t("working") : t(`cta.${mode}`)}</Button>
      </form>
      {(mode === "signin" || mode === "magic") && (
        <div className="grid gap-1 text-center">
          <button type="button" className="min-h-11 font-medium underline underline-offset-4" onClick={() => setMode(mode === "signin" ? "magic" : "signin")}>{t(mode === "signin" ? "useLink" : "usePassword")}</button>
          <Link href="/reset" className="py-2 text-muted underline underline-offset-4">{t("forgot")}</Link>
          <p className="text-muted">{t("newHere")} <Link href="/sign-up" className="font-medium text-ink underline underline-offset-4">{t("cta.signup")}</Link></p>
        </div>
      )}
      {(mode === "signup" || mode === "reset") && <p className="text-center text-muted">{t("haveAccount")} <Link href="/sign-in" className="font-medium text-ink underline underline-offset-4">{t("cta.signin")}</Link></p>}
    </section>
  );
}
