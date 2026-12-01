"use server";

// One-tap lesson actions for the mobile agenda sheet (Done / Cancel).
// Status-only updates — times, price and package stay as they are.

import { revalidatePath } from "next/cache";
import { updateLesson } from "@/services/lessons";
import { createSessionFromLesson } from "@/services/sessions";

export async function setLessonStatusAction(
  lessonId: string,
  status: "completed" | "cancelled" | "scheduled" | "no_show",
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!lessonId) return { ok: false, error: "Missing lesson." };
  try {
    await updateLesson(lessonId, { status });
    if (status === "completed") {
      await createSessionFromLesson(lessonId).catch(() => {});
      revalidatePath("/dashboard/sessions");
    }
  } catch (err: unknown) {
    const m = err instanceof Error ? err.message : "";
    if (m === "FORBIDDEN") return { ok: false, error: "You don't have permission to change lessons." };
    return { ok: false, error: `Could not update: ${m || "unknown error"}.` };
  }
  revalidatePath("/dashboard/calendar");
  revalidatePath("/dashboard");
  return { ok: true };
}
