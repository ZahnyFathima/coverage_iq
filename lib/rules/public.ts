import "server-only";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import type { PublicRules } from "@/lib/types";
export const getPublicRules = cache(async () => { const { data, error } = await (await supabaseServer()).rpc("public_rules"); if (error) throw new Error("rules"); return data as PublicRules; });
