"use client";

// "Move to package" — shown under an un-billed lesson in the client's
// lesson log when the client has an active package with lessons left.
// One tap attaches the lesson to that package (price → 0).

import { useFormState, useFormStatus } from "react-dom";
import {
  moveLessonToPackageAction,
  type PackageActionState,
} from "@/app/dashboard/clients/[id]/package-actions";

const initialState: PackageActionState = { error: null, success: false };

function Submit({ remaining, total }: { remaining: number; total: number }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="text-[12.5px] font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full px-3 py-1.5 disabled:opacity-60 transition-colors"
    >
      {pending ? "Moving…" : `Move to package · ${remaining} of ${total} left`}
    </button>
  );
}

export function MoveToPackageButton({
  lessonId,
  clientId,
  remaining,
  total,
}: {
  lessonId: string;
  clientId: string;
  remaining: number;
  total: number;
}) {
  const [state, formAction] = useFormState(moveLessonToPackageAction, initialState);
  return (
    <form action={formAction} className="flex items-center gap-2 flex-wrap">
      <input type="hidden" name="lesson_id" value={lessonId} />
      <input type="hidden" name="client_id" value={clientId} />
      <Submit remaining={remaining} total={total} />
      {state.error && <span className="text-[12px] text-alert-700">{state.error}</span>}
    </form>
  );
}
