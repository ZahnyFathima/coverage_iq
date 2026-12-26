import { NextResponse } from "next/server";
import { cronAllowed } from "@/lib/api";
import { processJobs } from "@/lib/verification/run";
export const maxDuration = 60;
export async function GET(req: Request) {
  if (!cronAllowed(req)) return NextResponse.json({ error: "forbidden" }, { status: 401 });
  try { return NextResponse.json({ jobs: await processJobs(20) }); } catch (e) { console.error(e); return NextResponse.json({ error: "failed" }, { status: 500 }); }
}
