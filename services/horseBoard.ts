// Horses board (2026-12-01) — one read for the merged Horses screen
// (roster + welfare + sessions + care due). Everything is computed here
// in Europe/Vilnius day keys so the client renders plain strings.

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSession, requireRole } from "@/lib/auth/session";
import { buildCarePlan, sanitizeIntervals, sanitizeManual, type CareVisitIn, type CareRecordIn } from "@/lib/care/plan";

export type DayMark = "L" | "T" | "LT" | "R" | "";

export type BoardHorse = {
  id: string;
  name: string;
  breed: string | null;
  active: boolean;
  departed: boolean;
  boarder: boolean;
  ownerName: string | null;
  inLessons: boolean;
  workGoal: string | null;
  weeklyTarget: number | null;
  weeklyLimit: number | null;
  week: DayMark[];          // Mon..Sun of the current week
  rides: number;            // lessons + own sessions this week
  lessons: number;          // lessons this week (welfare cap counts these)
  idleDays: number | null;  // days since last work (null = never)
  care: { label: string; due: string; inDays: number } | null;   // nearest due care
  booked: { label: string; when: string } | null;                 // next booked farrier/vet visit
  status: "care" | "cap" | "idle" | "behind" | "ok" | "boarder" | "inactive";
  statusLabel: string;
  attention: boolean;
};

export type CareDueItem = { label: string; horses: string[]; inDays: number; when: string };

export type HorseBoard = {
  todayIdx: number;
  weekLabel: string;
  horses: BoardHorse[];
  careDue: CareDueItem[];
  stats: { canWork: number; atCap: number; careSoon: number };
};

const TZ = "Europe/Vilnius";
const keyOf = (d: Date | string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(typeof d === "string" ? new Date(d) : d);
const shift = (k: string, n: number) => new Date(Date.parse(`${k}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);
const short = (k: string) =>
  new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function whenLabel(inDays: number, key: string): string {
  if (inDays < 0) return `Overdue ${-inDays} d`;
  if (inDays === 0) return "Today";
  if (inDays === 1) return "Tomorrow";
  if (inDays <= 14) return `In ${inDays} days`;
  return short(key) + (key.slice(0, 4) !== new Date().toISOString().slice(0, 4) ? ` ${key.slice(0, 4)}` : "");
}


export async function getHorseBoard(): Promise<HorseBoard> {
  const session = await getSession();
  requireRole(session, "owner", "employee");
  const supabase = createSupabaseServerClient();

  const today = keyOf(new Date());
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; // Mon=0
  const monday = shift(today, -dow);
  const weekKeys = Array.from({ length: 7 }, (_, i) => shift(monday, i));
  const fromISO = new Date(Date.parse(`${shift(today, -30)}T00:00:00Z`) - 86400000).toISOString();
  const toISO = new Date(Date.parse(`${shift(monday, 7)}T00:00:00Z`) + 86400000).toISOString();

  const [horsesRes, lessonsRes, sessionsRes, healthRes, visitsRes, stableRes] = await Promise.all([
    supabase.from("horses").select("*, owner:clients!horses_owner_client_id_fkey(full_name)").order("name"),
    supabase.from("lessons").select("horse_id, starts_at, status")
      .gte("starts_at", fromISO).lt("starts_at", toISO).in("status", ["scheduled", "completed"]),
    supabase.from("sessions").select("horse_id, started_at, lesson_id")
      .gte("started_at", fromISO).lt("started_at", toISO).is("lesson_id", null),
    supabase.from("horse_health_records").select("horse_id, kind, title, occurred_on, next_due_on"),
    supabase.from("farrier_visits").select("kind, starts_at, next_due_on, farrier_visit_horses(horse_id)")
      .gte("starts_at", new Date(Date.now() - 800 * 86400000).toISOString()).lt("starts_at", new Date(Date.now() + 60 * 86400000).toISOString())
      .order("starts_at"),
    supabase.from("stables").select("care_defaults").eq("id", session.stableId).maybeSingle(),
  ]);
  const careDefaults = sanitizeIntervals((stableRes.data as { care_defaults?: unknown } | null)?.care_defaults ?? {});
  if (horsesRes.error) throw horsesRes.error;

  // Work per horse per day.
  const lessonDays = new Map<string, Map<string, number>>();
  const sessionDays = new Map<string, Set<string>>();
  const bump = (m: Map<string, Map<string, number>>, h: string, k: string) => {
    const x = m.get(h) ?? new Map<string, number>(); x.set(k, (x.get(k) ?? 0) + 1); m.set(h, x);
  };
  for (const l of (lessonsRes.data ?? []) as Array<{ horse_id: string | null; starts_at: string }>) {
    if (l.horse_id) bump(lessonDays, l.horse_id, keyOf(l.starts_at));
  }
  for (const s of (sessionsRes.data ?? []) as Array<{ horse_id: string | null; started_at: string }>) {
    if (!s.horse_id) continue;
    const set = sessionDays.get(s.horse_id) ?? new Set<string>(); set.add(keyOf(s.started_at)); sessionDays.set(s.horse_id, set);
  }

  // Care: per horse, the shared care-plan maths (records + visits +
  // stable default intervals + this horse's overrides / hand-set dates).
  const recByHorse = new Map<string, CareRecordIn[]>();
  for (const r of (healthRes.data ?? []) as Array<CareRecordIn & { horse_id: string }>) {
    const a = recByHorse.get(r.horse_id) ?? []; a.push(r); recByHorse.set(r.horse_id, a);
  }
  const visByHorse = new Map<string, CareVisitIn[]>();
  for (const v of (visitsRes.data ?? []) as Array<{ kind: string; starts_at: string; next_due_on: string | null; farrier_visit_horses: Array<{ horse_id: string }> }>) {
    const d = keyOf(v.starts_at);
    for (const fh of v.farrier_visit_horses ?? []) {
      const a = visByHorse.get(fh.horse_id) ?? []; a.push({ kind: v.kind, date: d, next_due_on: v.next_due_on }); visByHorse.set(fh.horse_id, a);
    }
  }
  const dueByHorse = new Map<string, { label: string; due: string; inDays: number }>();
  const bookedByHorse = new Map<string, { label: string; when: string }>();
  const dueRows: Array<{ horse_id: string; label: string; due: string; inDays: number }> = [];
  for (const h of (horsesRes.data ?? []) as any[]) {
    const plan = buildCarePlan({
      today,
      records: recByHorse.get(h.id) ?? [],
      visits: visByHorse.get(h.id) ?? [],
      defaults: careDefaults,
      overrides: sanitizeIntervals(h.care_overrides),
      manual: sanitizeManual(h.care_next),
    });
    for (const row of plan) {
      if (row.booked) {
        const cur = bookedByHorse.get(h.id);
        if (!cur) bookedByHorse.set(h.id, { label: row.label, when: whenLabel(diffDays(row.booked, today), row.booked) });
        continue; // booked = handled, not "due"
      }
      if (!row.next) continue;
      const inDays = diffDays(row.next, today);
      dueRows.push({ horse_id: h.id, label: row.label, due: row.next, inDays });
      const cur = dueByHorse.get(h.id);
      if (!cur || row.next < cur.due) dueByHorse.set(h.id, { label: row.label, due: row.next, inDays });
    }
  }

  const horses: BoardHorse[] = (horsesRes.data ?? []).map((h: any) => {
    const departed = !!h.boarding_end_date && h.boarding_end_date < today;
    const boarder = !!h.owner_client_id;
    const inLessons = boarder ? !!h.available_for_lessons : !h.exclude_from_lessons;
    const ld = lessonDays.get(h.id) ?? new Map<string, number>();
    const sd = sessionDays.get(h.id) ?? new Set<string>();
    let rides = 0, lessons = 0;
    const week: DayMark[] = weekKeys.map((k) => {
      const L = (ld.get(k) ?? 0) > 0, T = sd.has(k);
      lessons += ld.get(k) ?? 0;
      rides += (ld.get(k) ?? 0) + (T ? 1 : 0);
      if (L && T) return "LT";
      if (L) return "L";
      if (T) return "T";
      return k <= today ? "R" : "";
    });
    // Days since last work (lesson that's already happened or a session).
    let idleDays: number | null = null;
    for (let i = 0; i <= 30; i++) {
      const k = shift(today, -i);
      if ((ld.get(k) ?? 0) > 0 || sd.has(k)) { idleDays = i; break; }
    }
    const care = dueByHorse.get(h.id) ?? null;
    const booked = bookedByHorse.get(h.id) ?? null;
    const limit = h.weekly_lesson_limit != null ? Number(h.weekly_lesson_limit) : null;
    const target = h.weekly_target != null ? Number(h.weekly_target) : null;
    const daysLeft = 6 - dow; // after today
    const workHorse = h.active && !departed && (inLessons || target != null);

    let status: BoardHorse["status"] = "ok";
    let statusLabel = "On track";
    if (!h.active || departed) { status = "inactive"; statusLabel = departed ? "Departed" : "Inactive"; }
    else if (care && care.inDays < 0) { status = "care"; statusLabel = `${care.label} overdue`; }
    else if (inLessons && limit != null && limit > 0 && lessons >= limit) { status = "cap"; statusLabel = "At weekly cap"; }
    else if (target != null && target > 0 && rides + daysLeft < target) { status = "behind"; statusLabel = "Behind goal"; }
    else if (workHorse && (idleDays == null || idleDays >= 4)) { status = "idle"; statusLabel = idleDays == null ? "No work yet" : `Idle ${idleDays} d`; }
    else if (!inLessons && target == null) { status = "boarder"; statusLabel = "Boarder"; }

    const attention = status === "care" || status === "cap" || status === "behind" || status === "idle" || (!!care && care.inDays <= 7 && h.active && !departed);
    return {
      id: h.id, name: h.name, breed: h.breed ?? null, active: !!h.active, departed, boarder,
      ownerName: h.owner?.full_name ?? null, inLessons,
      workGoal: h.work_goal ?? null, weeklyTarget: target, weeklyLimit: limit,
      week, rides, lessons, idleDays, care, booked, status, statusLabel, attention,
    };
  });

  // Top "Care due" card: next 30 days + overdue, grouped by type + date.
  const live = new Map(horses.filter((h) => h.active && !h.departed).map((h) => [h.id, h.name]));
  const groups = new Map<string, CareDueItem>();
  for (const r of dueRows) {
    if (!live.has(r.horse_id) || r.inDays > 30) continue;
    const g = `${r.label}|${r.due}`;
    const item = groups.get(g) ?? { label: r.label, horses: [], inDays: r.inDays, when: whenLabel(r.inDays, r.due) };
    item.horses.push(live.get(r.horse_id)!);
    groups.set(g, item);
  }
  const careDue = Array.from(groups.values()).sort((a, b) => a.inDays - b.inDays).slice(0, 6);

  const working = horses.filter((h) => h.active && !h.departed && h.inLessons);
  return {
    todayIdx: dow,
    weekLabel: `${short(weekKeys[0])} – ${short(weekKeys[6])}`,
    horses,
    careDue,
    stats: {
      canWork: working.filter((h) => h.status !== "cap").length,
      atCap: working.filter((h) => h.status === "cap").length,
      careSoon: careDue.filter((c) => c.inDays <= 7).reduce((s, c) => s + c.horses.length, 0),
    },
  };
}
