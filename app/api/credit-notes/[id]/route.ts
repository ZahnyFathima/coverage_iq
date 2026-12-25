import { NextResponse } from "next/server";
import { apiUser, fileResponse, goSignIn } from "@/lib/api";
import { creditNotePdf } from "@/lib/pdf/documents";
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await apiUser(); if (!u) return goSignIn(req);
  const f = await creditNotePdf(u.db, (await params).id); // the id is the top-up's; RLS hides other clients'
  return f ? fileResponse(f) : NextResponse.json({ error: "We couldn't find that document." }, { status: 404 });
}
