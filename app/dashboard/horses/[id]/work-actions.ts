"use server";

import { revalidatePath } from "next/cache";
import { getSession, requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function saveWorkGoalAction(
  horseId: string,
  goal: string,
  weeklyTarget: number | null,
): Promise<{ ok: boolean; error: string | null }> {
  try {
    const session = await getSession();
    requireRole(session, "owner", "employee");
    const t = weeklyTarget == null || Number.isNaN(weeklyTarget) ? null : Math.max(0, Math.min(21, Math.round(weeklyTarget)));
    const supabase = createSupabaseServerClient();
    const { error } = await supabase
      .from("horses")
      .update({ work_goal: goal.trim() || null, weekly_target: t })
      .eq("id", horseId);
    if (error) throw error;
    revalidatePath(`/dashboard/horses/${horseId}`);
    revalidatePath("/dashboard/horses");
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save." };
  }
}

/** One switch for "used in stable lessons". Boarders: owner's opt-in
 *  (available_for_lessons). Stable horses: exclude_from_lessons. */
export async function setLessonUseAction(
  horseId: string,
  on: boolean,
): Promise<{ ok: boolean; error: string | null }> {
  try {
    const session = await getSession();
    requireRole(session, "owner", "employee");
    const supabase = createSupabaseServerClient();
    const { data: h, error: e1 } = await supabase.from("horses").select("owner_client_id").eq("id", horseId).maybeSingle();
    if (e1) throw e1;
    if (!h) return { ok: false, error: "Horse not found." };
    const patch = (h as { owner_client_id: string | null }).owner_client_id
      ? { available_for_lessons: on }
      : { exclude_from_lessons: !on };
    const { error } = await supabase.from("horses").update(patch).eq("id", horseId);
    if (error) throw error;
    revalidatePath(`/dashboard/horses/${horseId}`);
    revalidatePath("/dashboard/horses");
    revalidatePath("/dashboard/calendar");
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save." };
  }
}
