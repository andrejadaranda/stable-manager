// Stable-level care intervals (stables.care_defaults).

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth/session";
import { sanitizeIntervals, type CareIntervals } from "@/lib/care/plan";

export async function getCareDefaults(): Promise<CareIntervals> {
  const session = await getSession();
  const supabase = createSupabaseServerClient();
  const { data } = await supabase.from("stables").select("care_defaults").eq("id", session.stableId).maybeSingle();
  return sanitizeIntervals((data as { care_defaults?: unknown } | null)?.care_defaults ?? {});
}
