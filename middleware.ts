import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/", "/sign-in", "/sign-up", "/reset", "/auth/confirm", "/how-it-works"];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await db.auth.getUser();
  const path = request.nextUrl.pathname;
  const go = (to: string) => {
    const r = NextResponse.redirect(new URL(to, request.url));
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };
  if (!user) {
    if (PUBLIC.includes(path) || path.startsWith("/demo-press/")) return response;
    return go(`/sign-in?next=${encodeURIComponent(path + request.nextUrl.search)}`);
  }
  if (path.startsWith("/admin")) {
    const { data } = await db.from("profiles").select("role").eq("id", user.id).single();
    if (data?.role !== "admin" && data?.role !== "owner") return go("/wallet");
  }
  if (path === "/sign-in" || path === "/sign-up") return go("/wallet");
  return response;
}
export const config = { matcher: ["/((?!_next/|api/|favicon|icon|.*\\.(?:png|jpg|svg|webp|ico|txt)$).*)"] };
