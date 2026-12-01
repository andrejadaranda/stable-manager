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
