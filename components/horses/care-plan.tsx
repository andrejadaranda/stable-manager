// Care plan (2026-12-01): one row per care type — when it was last done
// and when it's due next (or booked). Replaces the scattered status cards.

import type { HealthRecord } from "@/services/horseHealth";
import type { HorseCareVisit } from "@/services/farrierVisits.pure";

type Key = "farrier" | "deworming" | "vaccination" | "dentist" | "vet" | "physio";
const ROWS: Array<[Key, string]> = [
  ["farrier", "Farrier"], ["deworming", "Deworming"], ["vaccination", "Vaccination"],
  ["dentist", "Dentist"], ["vet", "Vet check"], ["physio", "Physio / osteo"],
];
const TZ = "Europe/Vilnius";
const keyOf = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const fmt = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const days = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);

function recordKey(r: HealthRecord): Key | null {
  const t = (r.title ?? "").toLowerCase();
  if (r.kind === "farrier" || r.kind === "deworming" || r.kind === "vaccination") return r.kind;
  if (r.kind === "vet") return /dent/.test(t) ? "dentist" : /physio|osteo/.test(t) ? "physio" : "vet";
  return null;
}

export function CarePlan({ records, visits }: { records: HealthRecord[]; visits: HorseCareVisit[] }) {
  const today = keyOf(new Date().toISOString());
  const rows = ROWS.map(([k, label]) => {
    let last: string | null = null;
    let nextDue: string | null = null;
    let lastRecDate = "";
    for (const r of records) {
      if (recordKey(r) !== k) continue;
      if (r.occurred_on && r.occurred_on <= today && (!last || r.occurred_on > last)) last = r.occurred_on;
      if ((r.occurred_on ?? "") >= lastRecDate) { lastRecDate = r.occurred_on ?? ""; nextDue = r.next_due_on ?? nextDue; }
    }
    let booked: string | null = null;
    for (const v of visits) {
      if (v.kind !== k) continue;
      const d = keyOf(v.starts_at);
      if (d <= today) { if (!last || d > last) last = d; }
      else if (!booked || d < booked) booked = d;
      if (!nextDue && v.next_due_on) nextDue = v.next_due_on;
    }
    return { k, label, last, nextDue, booked };
  });

  return (
    <section className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
      <div className="px-4 pt-3 pb-1.5 text-[11px] font-bold tracking-wider text-ink-400">CARE PLAN</div>
      {rows.map((r) => {
        const d = r.nextDue ? days(r.nextDue, today) : null;
        const tone = r.booked ? "text-brand-700" : d == null ? "text-ink-400" : d < 0 ? "text-alert-700" : d <= 14 ? "text-saddle-700" : "text-ink-700";
        const dot = r.booked ? "bg-brand-500" : d == null ? "bg-ink-200" : d < 0 ? "bg-alert-600" : d <= 14 ? "bg-saddle-500" : "bg-brand-400";
        const next = r.booked
          ? `Booked ${fmt(r.booked)}`
          : d == null ? "Not set"
          : d < 0 ? `Overdue ${-d} d`
          : d === 0 ? "Due today"
          : d <= 14 ? `Due in ${d} d`
          : `Due ${fmt(r.nextDue!)}`;
        return (
          <div key={r.k} className="flex items-center gap-3 px-4 py-2.5 border-t border-ink-50">
            <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
            <div className="flex-1 min-w-0">
              <div className="text-[14px] font-semibold text-ink-900">{r.label}</div>
              <div className="text-[12px] text-ink-500">{r.last ? `Last ${fmt(r.last)}` : "No record yet"}</div>
            </div>
            <span className={`text-[12.5px] font-bold shrink-0 ${tone}`}>{next}</span>
          </div>
        );
      })}
      <div className="px-4 py-2.5 border-t border-ink-50 text-[12px] text-ink-500">
        Book farrier, vet or dentist from the calendar (+ → Horse care) and set “Due again” — the date lands here.
      </div>
    </section>
  );
}
