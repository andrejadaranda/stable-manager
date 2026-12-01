// Owner cockpit data for /dashboard (layout "A v2", 2026-12-01).
// One server read that answers "what needs me, what's coming, how's money,
// how are the horses" — everything stable-scoped by RLS.

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSession, requireRole } from "@/lib/auth/session";
import { startOfWeek, addDays } from "@/lib/utils/dates";

const TZ = "Europe/Vilnius";
const dayKey = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
const hhmm = (d: string) =>
  new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });

/** isVoucher = the package backs a gift voucher (not a bought package). */
export type OverviewPackage = {
  id: string; clientId: string; clientName: string; total: number; left: number; isVoucher: boolean;
  /** Days until the package expires (null = no expiry). */
  expiresInDays: number | null;
  /** Has a lesson booked in the next 7 days. */
  bookedNext7: boolean;
};
export type OverviewOwer = { clientId: string; name: string; amount: number; months: number; oldest: string; oldestDays: number };
export type OverviewHorse = { id: string; name: string; weeks: number[]; rides: number; idleDays: number | null; own: boolean };
export type OverviewLesson = {
  id: string; time: string; client: string; horse: string | null; status: string;
  badge: string; tone: "ok" | "due" | "muted";
};
export type OverviewDay = { key: string; weekday: string; day: string; isToday: boolean; lessons: OverviewLesson[] };
export type OverviewMonth = { label: string; received: number; packages: number; lessons: number; other: number; lessonCount: number };
export type OverviewActivity = { kind: "payment" | "agreement" | "client"; text: string; date: string; dateLabel: string };

export type OverviewData = {
  next7Booked: number;
  last7Lessons: number;
  packages: OverviewPackage[];
  packageLessonsLeft: number;
  boarding: { total: number; owners: OverviewOwer[] };
  noHorse: { missing: number; total: number };
  horses: OverviewHorse[];
  week: OverviewDay[];
  thisMonth: OverviewMonth;
  prevMonth: OverviewMonth;
  /** Previous month received up to the same day-of-month (fair pace compare). */
  prevToDate: number;
  recent: OverviewActivity[];
};

export async function getOverviewData(): Promise<OverviewData> {
  const session = await getSession();
  requireRole(session, "owner", "employee");
  const isOwner = session.role === "owner";
  const sb = createSupabaseServerClient();

  const now = new Date();
  const todayKey = dayKey(now);
  const weekStart = startOfWeek(now);
  const weekEnd = addDays(weekStart, 7);
  const since28 = addDays(now, -28);
  const since30 = addDays(now, -30);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const [weekRes, nextRes, lastRes, pkgRes, boardRes, horsesRes, rideRes, payRes, agRes, newClientsRes] =
    await Promise.all([
      sb.from("lessons")
        .select(`id, starts_at, status, package_id, price, lesson_type,
          horse:horses!lessons_horse_id_fkey(name),
          client:clients!lessons_client_id_fkey(full_name),
          payments(amount)`)
        .gte("starts_at", weekStart.toISOString())
        .lt("starts_at", weekEnd.toISOString())
        .neq("status", "cancelled")
        .order("starts_at", { ascending: true }),
      sb.from("lessons").select("id", { count: "exact", head: true })
        .gte("starts_at", now.toISOString()).lt("starts_at", addDays(now, 7).toISOString())
        .neq("status", "cancelled"),
      sb.from("lessons").select("id", { count: "exact", head: true })
        .gte("starts_at", addDays(now, -7).toISOString()).lt("starts_at", now.toISOString())
        .neq("status", "cancelled"),
      sb.from("lesson_package_summary")
        .select("id, client_id, total_lessons, lessons_remaining, is_expired, purchased_at, expires_at")
        .gt("lessons_remaining", 0)
        .order("purchased_at", { ascending: true }),
      isOwner
        ? sb.from("horse_boarding_summary")
            .select("owner_client_id, amount, paid_amount, payment_status, period_start")
            .neq("payment_status", "paid")
        : Promise.resolve({ data: [] as unknown[], error: null }),
      sb.from("horses").select("id, name, owner_client_id, boarding_end_date").eq("active", true).order("name"),
      sb.from("lessons").select("horse_id, starts_at")
        .gte("starts_at", since30.toISOString()).lt("starts_at", now.toISOString())
        .neq("status", "cancelled"),
      isOwner
        ? sb.from("payments").select("amount, paid_at, package_id, lesson_id, method, client_id")
            .neq("method", "credit")
            .gte("paid_at", prevStart.toISOString()).lt("paid_at", nextMonth.toISOString())
            .order("paid_at", { ascending: false })
        : Promise.resolve({ data: [] as unknown[], error: null }),
      sb.from("client_agreements").select("client_id, signed_at, created_at")
        .order("created_at", { ascending: false }).limit(3),
      sb.from("clients").select("id, full_name, created_at").gte("created_at", prevStart.toISOString())
        .order("created_at", { ascending: false }).limit(5),
    ]);

  // ---- client names (one read for every id we need) ----
  const pkgRows = ((pkgRes.data ?? []) as Array<{ id: string; client_id: string; total_lessons: number; lessons_remaining: number; is_expired: boolean; expires_at: string | null }>)
    .filter((p) => !p.is_expired);
  const boardRows = (boardRes.data ?? []) as Array<{ owner_client_id: string | null; amount: number; paid_amount: number; period_start: string }>;
  const payRows = (payRes.data ?? []) as Array<{ amount: number; paid_at: string; package_id: string | null; lesson_id: string | null; client_id: string | null }>;
  const agRows = (agRes.data ?? []) as Array<{ client_id: string; signed_at: string; created_at: string }>;
  const ids = new Set<string>();
  pkgRows.forEach((p) => ids.add(p.client_id));
  boardRows.forEach((b) => b.owner_client_id && ids.add(b.owner_client_id));
  payRows.slice(0, 5).forEach((p) => p.client_id && ids.add(p.client_id));
  agRows.forEach((a) => ids.add(a.client_id));
  const names = new Map<string, string>();
  if (ids.size > 0) {
    const { data } = await sb.from("clients").select("id, full_name").in("id", Array.from(ids));
    for (const c of (data ?? []) as Array<{ id: string; full_name: string }>) names.set(c.id, c.full_name);
  }
  const nm = (id: string | null) => (id ? names.get(id) ?? "Client" : "Client");

  // ---- packages ----
  const voucherPkgIds = new Set<string>();
  if (pkgRows.length > 0) {
    const { data: v } = await sb.from("client_gift_vouchers").select("package_id").in("package_id", pkgRows.map((p) => p.id));
    for (const r of (v ?? []) as Array<{ package_id: string | null }>) if (r.package_id) voucherPkgIds.add(r.package_id);
  }
  // Which package holders already have a lesson in the next 7 days.
  const bookedIds = new Set<string>();
  if (pkgRows.length > 0) {
    const { data: nb } = await sb.from("lessons").select("client_id")
      .in("client_id", pkgRows.map((p) => p.client_id))
      .gte("starts_at", now.toISOString()).lt("starts_at", addDays(now, 7).toISOString())
      .neq("status", "cancelled");
    for (const r of (nb ?? []) as Array<{ client_id: string | null }>) if (r.client_id) bookedIds.add(r.client_id);
  }
  const packages: OverviewPackage[] = pkgRows
    .map((p) => ({
      id: p.id, clientId: p.client_id, clientName: nm(p.client_id), total: Number(p.total_lessons), left: Number(p.lessons_remaining),
      isVoucher: voucherPkgIds.has(p.id),
      expiresInDays: p.expires_at ? Math.ceil((new Date(p.expires_at).getTime() - now.getTime()) / 864e5) : null,
      bookedNext7: bookedIds.has(p.client_id),
    }))
    // A gift voucher nobody has started using isn't an active package yet —
    // it becomes one with its first lesson.
    .filter((p) => !(p.isVoucher && p.left === p.total))
    .sort((a, b) => b.left - a.left);
  const packageLessonsLeft = packages.reduce((s, p) => s + p.left, 0);

  // ---- boarding owed, per owner ----
  const byOwner = new Map<string, OverviewOwer>();
  for (const b of boardRows) {
    const due = Math.max(0, Number(b.amount) - Number(b.paid_amount));
    if (due <= 0 || !b.owner_client_id) continue;
    const cur = byOwner.get(b.owner_client_id) ?? { clientId: b.owner_client_id, name: nm(b.owner_client_id), amount: 0, months: 0, oldest: b.period_start, oldestDays: 0 };
    cur.amount += due; cur.months += 1;
    if (b.period_start < cur.oldest) cur.oldest = b.period_start;
    byOwner.set(b.owner_client_id, cur);
  }
  const owners = Array.from(byOwner.values()).sort((a, b) => b.amount - a.amount);
  for (const o of owners) o.oldestDays = Math.max(0, Math.floor((now.getTime() - new Date(o.oldest).getTime()) / 864e5));

  // ---- week ----
  type WRow = { id: string; starts_at: string; status: string; package_id: string | null; price: number | null; lesson_type: string | null;
    horse: { name: string } | null; client: { full_name: string } | null; payments: Array<{ amount: number }> | null };
  const weekRows = (weekRes.data ?? []) as unknown as WRow[];
  const week: OverviewDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    const key = dayKey(d);
    return {
      key,
      weekday: d.toLocaleDateString("en-GB", { weekday: "short", timeZone: TZ }),
      day: d.toLocaleDateString("en-GB", { day: "numeric", timeZone: TZ }),
      isToday: key === todayKey,
      lessons: [],
    };
  });
  for (const l of weekRows) {
    const day = week.find((w) => w.key === dayKey(l.starts_at));
    if (!day) continue;
    const paid = (l.payments ?? []).reduce((s, p) => s + Number(p.amount || 0), 0);
    const price = Number(l.price) || 0;
    let badge = l.status === "completed" ? "Done" : "Booked";
    let tone: OverviewLesson["tone"] = "muted";
    if (l.package_id) { badge = l.status === "completed" ? "Done · package" : "Package"; tone = "ok"; }
    else if (l.lesson_type === "group") { badge = "Group"; tone = "muted"; }
    else if (price > 0 && paid >= price - 0.001) { badge = "Paid"; tone = "ok"; }
    else if (price > 0) { badge = `Unpaid €${(price - paid).toFixed(0)}`; tone = "due"; }
    day.lessons.push({
      id: l.id, time: hhmm(l.starts_at), client: l.client?.full_name ?? (l.lesson_type === "group" ? "Group lesson" : "—"),
      horse: l.horse?.name ?? null, status: l.status, badge, tone,
    });
  }

  // ---- horses: 4 weekly buckets over the last 28 days ----
  const rides = (rideRes.data ?? []) as Array<{ horse_id: string | null; starts_at: string }>;
  const noHorse = { missing: rides.filter((r) => !r.horse_id).length, total: rides.length };
  const horses: OverviewHorse[] = ((horsesRes.data ?? []) as Array<{ id: string; name: string; owner_client_id: string | null; boarding_end_date: string | null }>)
    .filter((h) => !h.boarding_end_date || h.boarding_end_date >= todayKey)
    .map((h) => {
      const mine = rides.filter((r) => r.horse_id === h.id);
      const weeks = [0, 0, 0, 0];
      for (const r of mine) {
        const t = new Date(r.starts_at).getTime();
        if (t < since28.getTime()) continue;
        const idx = Math.min(3, Math.floor((t - since28.getTime()) / (7 * 864e5)));
        weeks[idx] += 1;
      }
      return { id: h.id, name: h.name, weeks, rides: mine.length, idleDays: null as number | null, own: !h.owner_client_id };
    });
  // Last ride ever (for idle days) — only for horses with no ride in 30 days.
  const idleIds = horses.filter((h) => h.rides === 0).map((h) => h.id);
  if (idleIds.length > 0) {
    const { data } = await sb.from("lessons").select("horse_id, starts_at").in("horse_id", idleIds)
      .lt("starts_at", now.toISOString()).neq("status", "cancelled").order("starts_at", { ascending: false }).limit(200);
    const last = new Map<string, string>();
    for (const r of (data ?? []) as Array<{ horse_id: string; starts_at: string }>) if (!last.has(r.horse_id)) last.set(r.horse_id, r.starts_at);
    for (const h of horses) {
      const l = last.get(h.id);
      if (h.rides === 0 && l) h.idleDays = Math.floor((now.getTime() - new Date(l).getTime()) / 864e5);
    }
  }
  horses.sort((a, b) => b.rides - a.rides || (b.idleDays ?? -1) - (a.idleDays ?? -1));

  // ---- money (cash received, by what it paid for) ----
  const monthOf = (from: Date, to: Date, label: string): OverviewMonth => {
    const rows = payRows.filter((p) => { const t = new Date(p.paid_at).getTime(); return t >= from.getTime() && t < to.getTime(); });
    const sum = (f: (p: (typeof rows)[number]) => boolean) => Math.round(rows.filter(f).reduce((s, p) => s + Number(p.amount || 0), 0) * 100) / 100;
    return {
      label,
      received: sum(() => true),
      packages: sum((p) => !!p.package_id),
      lessons: sum((p) => !!p.lesson_id && !p.package_id),
      other: sum((p) => !p.lesson_id && !p.package_id),
      lessonCount: 0,
    };
  };
  const label = (d: Date) => d.toLocaleDateString("en-GB", { month: "long", timeZone: TZ });
  const thisMonth = monthOf(monthStart, nextMonth, label(monthStart));
  const prevMonth = monthOf(prevStart, monthStart, label(prevStart));
  const [{ count: thisCount }, { count: prevCount }] = await Promise.all([
    sb.from("lessons").select("id", { count: "exact", head: true }).gte("starts_at", monthStart.toISOString()).lt("starts_at", nextMonth.toISOString()).neq("status", "cancelled"),
    sb.from("lessons").select("id", { count: "exact", head: true }).gte("starts_at", prevStart.toISOString()).lt("starts_at", monthStart.toISOString()).neq("status", "cancelled"),
  ]);
  thisMonth.lessonCount = thisCount ?? 0;
  prevMonth.lessonCount = prevCount ?? 0;

  // ---- recent activity ----
  const recent: OverviewActivity[] = [];
  for (const p of payRows.slice(0, 3)) {
    recent.push({ kind: "payment", text: `${nm(p.client_id)} paid €${Number(p.amount).toFixed(0)}${p.package_id ? " · package" : ""}`, date: p.paid_at, dateLabel: "" });
  }
  for (const a of agRows.slice(0, 2)) recent.push({ kind: "agreement", text: `${nm(a.client_id)} signed an agreement`, date: a.created_at, dateLabel: "" });
  for (const c of ((newClientsRes.data ?? []) as Array<{ full_name: string; created_at: string }>).slice(0, 2)) {
    recent.push({ kind: "client", text: `New client · ${c.full_name}`, date: c.created_at, dateLabel: "" });
  }
  recent.sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const r of recent) r.dateLabel = new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: TZ });

  return {
    next7Booked: nextRes.count ?? 0,
    last7Lessons: lastRes.count ?? 0,
    packages,
    packageLessonsLeft,
    boarding: { total: owners.reduce((s, o) => s + o.amount, 0), owners },
    noHorse,
    horses,
    week,
    thisMonth,
    prevMonth,
    prevToDate: Math.round(payRows.filter((p) => { const d = new Date(p.paid_at); return d >= prevStart && d < monthStart && Number(dayKey(d).slice(8, 10)) <= Number(todayKey.slice(8, 10)); }).reduce((s2, p) => s2 + Number(p.amount || 0), 0)),
    recent: recent.slice(0, 5),
  };
}
