// Work tab (2026-12-01): next lessons + a clean training log. Replaces
// the chart-heavy Sessions tab and the right-hand schedule rail.

import Link from "next/link";
import type { SessionWithLabels } from "@/services/sessions.types";
import type { UpcomingLesson } from "@/services/horseProfile";

const TZ = "Europe/Vilnius";
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const TYPE: Record<string, string> = {
  flat: "Flatwork", dressage: "Dressage", jumping: "Jumping", cross_country: "Cross-country", lunging: "Lunge",
  groundwork: "Groundwork", hack: "Hack", western: "Western", vaulting: "Vaulting", rehab: "Rehab", other: "Ride",
};

export function NextLessons({ lessons }: { lessons: UpcomingLesson[] }) {
  const upcoming = lessons.filter((l) => l.status === "scheduled").slice(0, 5);
  return (
    <section className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
      <div className="px-4 pt-3 pb-1.5 text-[11px] font-bold tracking-wider text-ink-400">NEXT LESSONS</div>
      {upcoming.length === 0 ? (
        <div className="px-4 pb-3 text-[13px] text-ink-500">Nothing booked in the next two weeks.</div>
      ) : upcoming.map((l) => (
        <Link key={l.id} href={`/dashboard/calendar?view=day&date=${keyFmt.format(new Date(l.starts_at))}`}
          className="flex items-center gap-3 px-4 py-2.5 border-t border-ink-50 hover:bg-ink-50/50">
          <span className="w-[86px] shrink-0 text-[12.5px] font-semibold text-brand-700">{dayFmt.format(new Date(l.starts_at))}</span>
          <span className="font-mono text-[12.5px] font-semibold text-ink-700 w-11">{timeFmt.format(new Date(l.starts_at))}</span>
          <span className="flex-1 min-w-0 text-[13.5px] text-ink-900 truncate">{l.client?.full_name ?? "Lesson"}</span>
        </Link>
      ))}
    </section>
  );
}

export function TrainingLog({ sessions, action }: { sessions: SessionWithLabels[]; action?: React.ReactNode }) {
  const rows = sessions.slice(0, 40);
  return (
    <section className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
        <div className="text-[11px] font-bold tracking-wider text-ink-400">TRAINING LOG</div>
        {action}
      </div>
      {rows.length === 0 ? (
        <div className="px-4 pb-4 text-[13px] text-ink-500">No rides logged yet. Lessons marked done appear here automatically; log your own training with “+ Log ride”.</div>
      ) : rows.map((s) => {
        const r = s as unknown as {
          id: string; started_at: string; duration_minutes: number | null; type: string; notes: string | null;
          lesson_id: string | null; rider_client?: { full_name?: string } | null; rider_name_freeform?: string | null;
          trainer?: { full_name?: string | null } | null;
        };
        const who = r.rider_client?.full_name ?? r.rider_name_freeform ?? r.trainer?.full_name ?? null;
        return (
          <Link key={r.id} href={`/dashboard/sessions/${r.id}`} className="flex gap-3 px-4 py-2.5 border-t border-ink-50 hover:bg-ink-50/50">
            <span className="w-[86px] shrink-0 text-[12.5px] font-semibold text-brand-700">{dayFmt.format(new Date(r.started_at))}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-[13.5px] font-semibold text-ink-900">
                {TYPE[r.type] ?? "Ride"}{r.duration_minutes ? ` · ${r.duration_minutes} min` : ""}
                {r.lesson_id && <span className="ml-1.5 text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 align-middle">LESSON</span>}
              </span>
              {(who || r.notes) && (
                <span className="block text-[12px] text-ink-500 truncate">{[who, r.notes].filter(Boolean).join(" · ")}</span>
              )}
            </span>
          </Link>
        );
      })}
    </section>
  );
}
