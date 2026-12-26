import "server-only";
import { after } from "next/server";
import { supabaseService } from "@/lib/supabase/server";
import { processJobs } from "@/lib/verification/run";
/** Reads the article right after the click that asked for it. The scheduled job picks up anything this misses. */
export const kick = (placement: string) => after(async () => { try { await processJobs(3, placement); } catch (e) { console.error("Check failed to start", e); } });
/** Called when someone opens a page that shows waiting checks, so a lost one never waits for the daily run. */
export const nudgeJobs = () => after(async () => {
  try { const { count } = await supabaseService().from("jobs").select("id", { count: "exact", head: true }).in("status", ["queued", "running"]).lte("run_after", new Date().toISOString()).lt("created_at", new Date(Date.now() - 90_000).toISOString()); if (count) await processJobs(5); } catch (e) { console.error("Waiting checks", e); }
});
