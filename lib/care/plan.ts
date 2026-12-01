// Care plan maths (2026-12-01) — pure, safe for client + server.
//
// Next due for a care type, in priority order:
//   1. a date set by hand on this horse (horses.care_next[type]) if it is
//      after the last time it was done,
//   2. the "Due again" date of the latest record / visit,
//   3. last done + interval — the horse's own interval
//      (horses.care_overrides[type]) or the stable default
//      (stables.care_defaults[type]).
// An interval of 0 on the horse means "not needed for this horse".

export type CareKey = "farrier" | "deworming" | "vaccination" | "dentist" | "vet" | "physio";

export const CARE_TYPES: Array<{ key: CareKey; label: string; suggestDays: number | null }> = [
  { key: "farrier", label: "Farrier", suggestDays: 42 },
  { key: "deworming", label: "Deworming", suggestDays: 90 },
  { key: "vaccination", label: "Vaccination", suggestDays: 365 },
  { key: "dentist", label: "Dentist", suggestDays: 365 },
  { key: "vet", label: "Vet check", suggestDays: null },
  { key: "physio", label: "Physio / osteo", suggestDays: null },
];
export const CARE_LABEL: Record<CareKey, string> = Object.fromEntries(CARE_TYPES.map((t) => [t.key, t.label])) as Record<CareKey, string>;

export type CareIntervals = Partial<Record<CareKey, number>>;   // days
export type CareManual = Partial<Record<CareKey, string>>;      // YYYY-MM-DD

export type CareRecordIn = { kind: string; title: string | null; occurred_on: string | null; next_due_on: string | null };
export type CareVisitIn = { kind: string; date: string; next_due_on?: string | null };  // date = YYYY-MM-DD (Vilnius)

export type CarePlanRow = {
  key: CareKey;
  label: string;
  last: string | null;
  booked: string | null;
  next: string | null;
  nextSource: "manual" | "record" | "interval" | null;
  intervalDays: number | null;
  intervalSource: "horse" | "stable" | null;
  notNeeded: boolean;
  manual: string | null;
};

export function recordCareKey(kind: string, title: string | null): CareKey | null {
  const t = (title ?? "").toLowerCase();
  if (kind === "farrier" || kind === "deworming" || kind === "vaccination" || kind === "dentist" || kind === "physio") return kind;
  if (kind === "vet") return /dent/.test(t) ? "dentist" : /physio|osteo/.test(t) ? "physio" : "vet";
  return null;
}

const addDays = (k: string, n: number) => new Date(Date.parse(`${k}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export function sanitizeIntervals(v: unknown): CareIntervals {
  const out: CareIntervals = {};
  if (v && typeof v === "object") {
    for (const t of CARE_TYPES) {
      const raw = (v as Record<string, unknown>)[t.key];
      if (raw === null || raw === undefined || raw === "") continue;
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0 && n <= 3650) out[t.key] = Math.round(n);
    }
  }
  return out;
}
export function sanitizeManual(v: unknown): CareManual {
  const out: CareManual = {};
  if (v && typeof v === "object") {
    for (const t of CARE_TYPES) {
      const s = String((v as Record<string, unknown>)[t.key] ?? "");
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) out[t.key] = s;
    }
  }
  return out;
}

export function buildCarePlan(a: {
  today: string;
  records: CareRecordIn[];
  visits: CareVisitIn[];
  defaults: CareIntervals;
  overrides: CareIntervals;
  manual: CareManual;
}): CarePlanRow[] {
  return CARE_TYPES.map(({ key, label }) => {
    let last: string | null = null;
    let recDue: string | null = null;
    let recDueFrom = "";
    for (const r of a.records) {
      if (recordCareKey(r.kind, r.title) !== key) continue;
      const d = r.occurred_on ?? "";
      if (d && d <= a.today && (!last || d > last)) last = d;
      if (d >= recDueFrom) { recDueFrom = d; recDue = r.next_due_on ?? null; }
    }
    let booked: string | null = null;
    for (const v of a.visits) {
      if (v.kind !== key) continue;
      if (v.date <= a.today) {
        if (!last || v.date > last) last = v.date;
        if (v.date > recDueFrom) { recDueFrom = v.date; recDue = v.next_due_on ?? null; }
        else if (v.date === recDueFrom && v.next_due_on) recDue = v.next_due_on;
      } else if (!booked || v.date < booked) booked = v.date;
    }
    const own = a.overrides[key];
    const notNeeded = own === 0;
    const def = a.defaults[key];
    const intervalDays = notNeeded ? null : own != null && own > 0 ? own : def != null && def > 0 ? def : null;
    const intervalSource: CarePlanRow["intervalSource"] = notNeeded ? null : own != null && own > 0 ? "horse" : intervalDays != null ? "stable" : null;
    const manual = a.manual[key] ?? null;

    let next: string | null = null;
    let nextSource: CarePlanRow["nextSource"] = null;
    if (!notNeeded) {
      if (manual && (!last || manual > last)) { next = manual; nextSource = "manual"; }
      else if (recDue) { next = recDue; nextSource = "record"; }
      else if (last && intervalDays) { next = addDays(last, intervalDays); nextSource = "interval"; }
    }
    return { key, label, last, booked, next, nextSource, intervalDays, intervalSource, notNeeded, manual };
  });
}

export function intervalLabel(days: number | null): string {
  if (!days) return "not set";
  if (days % 365 === 0) return days === 365 ? "every year" : `every ${days / 365} years`;
  if (days % 7 === 0 && days < 84) return days === 7 ? "every week" : `every ${days / 7} weeks`;
  const m = Math.round(days / 30.4);
  if (Math.abs(m * 30.4 - days) <= 3) return m === 1 ? "every month" : `every ${m} months`;
  if (days % 7 === 0) return `every ${days / 7} weeks`;
  return `every ${days} days`;
}

/** Interval presets for pickers (days). */
export const INTERVAL_PRESETS: Array<[string, number]> = [
  ["4 wk", 28], ["5 wk", 35], ["6 wk", 42], ["8 wk", 56], ["3 mo", 91], ["4 mo", 122], ["6 mo", 183], ["1 yr", 365], ["1.5 yr", 548], ["2 yr", 730],
];
