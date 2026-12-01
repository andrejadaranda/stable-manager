"use server";

// Care intervals: stable defaults (owner) and per-horse overrides /
// hand-set next dates (staff).

import { revalidatePath } from "next/cache";
import { getSession, requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeIntervals, sanitizeManual, type CareKey } from "@/lib/care/plan";

type Res = { ok: boolean; error: string | null };
const KEYS: CareKey[] = ["farrier", "deworming", "vaccination", "dentist", "vet", "physio"];

export async function saveCareDefaultsAction(intervals: Record<string, number | null>): Promise<Res> {
  try {
    const session = await getSession();
    requireRole(session, "owner");
    const clean = sanitizeIntervals(intervals);
    // 0 means "not tracked" at stable level — store only positive values.
    for (const k of KEYS) if (!clean[k]) delete clean[k];
    const supabase = createSupabaseServerClient();
    const { error } = await supabase.from("stables").update({ care_defaults: clean }).eq("id", session.stableId);
    if (error) throw error;
    revalidatePath("/dashboard/horses", "layout");
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save." };
  }
}

/** interval: null = use stable default, 0 = not needed, >0 = own interval (days).
 *  manual: YYYY-MM-DD next date set by hand, or null to go automatic. */
export async function saveHorseCareAction(
  horseId: string,
  key: CareKey,
  interval: number | null,
  manual: string | null,
): Promise<Res> {
  try {
    const session = await getSession();
    requireRole(session, "owner", "employee");
    if (!KEYS.includes(key)) return { ok: false, error: "Unknown care type." };
    const supabase = createSupabaseServerClient();
    const { data: h, error: e1 } = await supabase.from("horses").select("care_overrides, care_next").eq("id", horseId).maybeSingle();
    if (e1) throw e1;
    if (!h) return { ok: false, error: "Horse not found." };
    const overrides = sanitizeIntervals((h as { care_overrides: unknown }).care_overrides) as Record<string, number>;
    const next = sanitizeManual((h as { care_next: unknown }).care_next) as Record<string, string>;
    if (interval == null) delete overrides[key];
    else overrides[key] = Math.max(0, Math.min(3650, Math.round(interval)));
    if (manual && /^\d{4}-\d{2}-\d{2}$/.test(manual)) next[key] = manual;
    else delete next[key];
    const { error } = await supabase.from("horses").update({ care_overrides: overrides, care_next: next }).eq("id", horseId);
    if (error) throw error;
    revalidatePath(`/dashboard/horses/${horseId}`);
    revalidatePath("/dashboard/horses");
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save." };
  }
}
