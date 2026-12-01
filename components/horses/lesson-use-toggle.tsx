"use client";

// Big, obvious switch on the horse profile: is this horse used in the
// stable's lessons? Saves on tap.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setLessonUseAction } from "@/app/dashboard/horses/[id]/work-actions";

export function LessonUseToggle({ horseId, initial, boarder }: { horseId: string; initial: boolean; boarder: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function flip() {
    const next = !on;
    setOn(next);
    setErr(null);
    start(async () => {
      const r = await setLessonUseAction(horseId, next);
      if (!r.ok) { setOn(!next); setErr(r.error); return; }
      router.refresh();
    });
  }

  return (
    <div className="mt-3">
      <button type="button" role="switch" aria-checked={on} disabled={busy} onClick={flip}
        className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${on ? "bg-white/15" : "bg-black/15"} disabled:opacity-70`}>
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-semibold">{on ? "Used in stable lessons" : "Not used in lessons"}</span>
          <span className="block text-[11.5px] text-brand-200">
            {on ? "Shows up when you book a lesson." : boarder ? "Owner's horse — hidden from lesson booking." : "Hidden from lesson booking (e.g. resting, young, for sale)."}
          </span>
        </span>
        <span className={`relative shrink-0 w-12 h-7 rounded-full transition-colors ${on ? "bg-saddle-300" : "bg-white/25"}`}>
          <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
        </span>
      </button>
      {err && <p className="mt-1 text-[12px] text-alert-200">{err}</p>}
    </div>
  );
}
