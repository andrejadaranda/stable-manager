"use client";

// Work tab header: the horse's current goal + weekly ride target, with
// this week's progress. Inline edit, saves straight to the horse.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveWorkGoalAction } from "@/app/dashboard/horses/[id]/work-actions";

export function WorkGoalCard({
  horseId,
  goal,
  weeklyTarget,
  ridesThisWeek,
  weeklyLimit,
  lessonsThisWeek,
}: {
  horseId: string;
  goal: string | null;
  weeklyTarget: number | null;
  ridesThisWeek: number;
  weeklyLimit: number | null;
  lessonsThisWeek: number;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [g, setG] = useState(goal ?? "");
  const [t, setT] = useState(weeklyTarget != null ? String(weeklyTarget) : "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function save() {
    setErr(null);
    start(async () => {
      const r = await saveWorkGoalAction(horseId, g, t.trim() === "" ? null : Number(t));
      if (!r.ok) { setErr(r.error); return; }
      setEditing(false);
      router.refresh();
    });
  }

  const pct = weeklyTarget ? Math.min(100, Math.round((ridesThisWeek / weeklyTarget) * 100)) : 0;

  return (
    <section className="bg-white rounded-2xl border border-ink-100 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[11px] font-bold tracking-wider text-ink-400">GOAL</div>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="text-[12.5px] font-semibold text-brand-700">
            {goal || weeklyTarget ? "Edit" : "+ Set goal"}
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-col gap-2.5 mt-2">
          <input value={g} onChange={(e) => setG(e.target.value)} maxLength={140}
            placeholder="e.g. Jumping 90 cm courses, ready to sell by March"
            className="h-11 rounded-xl border border-ink-200 px-3 text-[15px]" />
          <label className="flex items-center gap-2 text-[13px] text-ink-700">
            Rides per week
            <input value={t} onChange={(e) => setT(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="4"
              className="h-10 w-20 rounded-xl border border-ink-200 px-3 text-[15px]" />
          </label>
          {err && <p className="text-[12.5px] text-alert-700">{err}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={save} className="h-10 px-4 rounded-xl bg-brand-700 text-white text-[14px] font-semibold disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
            <button type="button" onClick={() => { setEditing(false); setG(goal ?? ""); setT(weeklyTarget != null ? String(weeklyTarget) : ""); }} className="h-10 px-4 rounded-xl text-[14px] font-semibold text-ink-600">Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <div className="text-[16px] font-semibold text-ink-900 mt-1">{goal || <span className="text-ink-400 font-normal">No goal yet — what is this horse working towards?</span>}</div>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <div className="rounded-xl bg-ink-50 px-3 py-2">
              <div className="text-[18px] font-bold text-ink-900">{ridesThisWeek}{weeklyTarget ? <span className="text-[13px] text-ink-400">/{weeklyTarget}</span> : null}</div>
              <div className="text-[11px] text-ink-500">rides this week</div>
              {weeklyTarget ? <div className="h-1.5 rounded bg-ink-100 mt-1.5 overflow-hidden"><div className="h-1.5 bg-brand-600" style={{ width: `${pct}%` }} /></div> : null}
            </div>
            <div className="rounded-xl bg-ink-50 px-3 py-2">
              <div className={`text-[18px] font-bold ${weeklyLimit && lessonsThisWeek >= weeklyLimit ? "text-alert-700" : "text-ink-900"}`}>
                {lessonsThisWeek}{weeklyLimit ? <span className="text-[13px] text-ink-400">/{weeklyLimit}</span> : null}
              </div>
              <div className="text-[11px] text-ink-500">lessons · weekly limit</div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
