"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";

export async function setLocale(value: string) {
  const locale = value === "ar" ? "ar" : "en";
  (await cookies()).set("locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  if (data.user) await db.from("profiles").update({ locale }).eq("id", data.user.id);
  revalidatePath("/", "layout");
}
