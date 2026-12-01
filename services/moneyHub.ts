// Money hub (2026-12-01): one read layer for the merged Money screen.
// Reuses the existing sources of truth — getMonthFinancials (in/out),
// the same unpaid queries as the client "Owes" list, payments, expenses.

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSession, requireRole } from "@/lib/auth/session";
import { getMonthFinancials } from "@/services/finance";

const TZ = "Europe/Vilnius";
const todayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a.slice(0, 10)}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);

const CHARGE_LABEL: Record<string, string> = {
  farrier: "Farrier", equipment: "Equipment", supplement: "Supplement", vet_copay: "Vet",
  transport: "Transport", training_extra: "Extra training", other: "Other",
};

export type OwedLine = {
  kind: "lesson" | "charge" | "boarding";
  id: string;
  label: string;
  date: string;   // YYYY-MM-DD
  owed: number;
};
export type OwedClient = {
  clientId: string;
  name: string;
  phone: string | null;
  total: number;
  oldestDays: number;
  lines: OwedLine[];
};

/** Everyone who owes money now — same rules as the client "Owes" list:
 *  delivered non-package lessons with a price, misc charges dated today or
 *  earlier, and boarding months; minus what's been paid on each. */
export async function getOwedByClient(): Promise<OwedClient[]> {
  const session = await getSession();
  requireRole(session, "owner");
  const supabase = createSupabaseServerClient();
  const today = todayKey();

  const [lessonsRes, chargesRes, boardingRes, clientsRes] = await Promise.all([
    supabase.from("lessons")
      .select("id, client_id, starts_at, price, status, lesson_type, horse:horses!lessons_horse_id_fkey(name), payments(amount)")
      .in("status", ["completed", "no_show"]).gt("price", 0).is("package_id", null).not("client_id", "is", null),
    supabase.from("client_charge_summary")
      .select("id, client_id, kind, custom_label, incurred_on, amount, paid_amount, payment_status")
      .neq("payment_status", "paid").lte("incurred_on", today),
    supabase.from("horse_boarding_summary")
      .select("id, owner_client_id, period_start, period_label, amount, paid_amount, payment_status")
      .neq("payment_status", "paid"),
    supabase.from("clients").select("id, full_name, phone, guardian_phone"),
  ]);
  if (lessonsRes.error) throw lessonsRes.error;
  if (chargesRes.error) throw chargesRes.error;
  if (boardingRes.error) throw boardingRes.error;

  const by = new Map<string, OwedLine[]>();
  const push = (cid: string | null, l: OwedLine) => {
    if (!cid || l.owed <= 0.004) return;
    const a = by.get(cid) ?? []; a.push(l); by.set(cid, a);
  };
  for (const r of (lessonsRes.data ?? []) as any[]) {
    if (r.lesson_type === "group") continue;
    const paid = (r.payments ?? []).reduce((s: number, p: any) => s + Number(p.amount ?? 0), 0);
    const horse = Array.isArray(r.horse) ? r.horse[0]?.name : r.horse?.name;
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(r.starts_at));
    push(r.client_id, { kind: "lesson", id: r.id, label: `Lesson${r.status === "no_show" ? " (no-show)" : ""}${horse ? ` · ${horse}` : ""}`, date: d, owed: Math.max(0, Number(r.price) - paid) });
  }
  for (const r of (chargesRes.data ?? []) as any[]) {
    push(r.client_id, { kind: "charge", id: r.id, label: r.custom_label?.trim() || CHARGE_LABEL[r.kind] || "Charge", date: r.incurred_on, owed: Math.max(0, Number(r.amount) - Number(r.paid_amount)) });
  }
  for (const r of (boardingRes.data ?? []) as any[]) {
    if (r.period_start > today) continue; // next month's board isn't due yet
    push(r.owner_client_id, { kind: "boarding", id: r.id, label: `Boarding · ${r.period_label ?? String(r.period_start).slice(0, 7)}`, date: String(r.period_start).slice(0, 10), owed: Math.max(0, Number(r.amount) - Number(r.paid_amount)) });
  }

  const names = new Map<string, { name: string; phone: string | null }>();
  for (const c of (clientsRes.data ?? []) as any[]) names.set(c.id, { name: c.full_name, phone: c.phone || c.guardian_phone || null });

  const out: OwedClient[] = [];
  for (const [cid, lines] of Array.from(by.entries())) {
    lines.sort((a, b) => a.date.localeCompare(b.date));
    const total = Math.round(lines.reduce((s, l) => s + l.owed, 0) * 100) / 100;
    if (total <= 0) continue;
    out.push({
      clientId: cid,
      name: names.get(cid)?.name ?? "Client",
      phone: names.get(cid)?.phone ?? null,
      total,
      oldestDays: Math.max(0, -dayDiff(lines[0].date, today)),
      lines,
    });
  }
  return out.sort((a, b) => b.oldestDays - a.oldestDays || b.total - a.total);
}

export type ActivityRow = {
  key: string;
  type: "in" | "out";
  id: string;
  date: string;          // YYYY-MM-DD (Vilnius)
  title: string;
  sub: string;
  amount: number;
  payment?: { id: string; amount: number; method: "cash" | "card" | "transfer" | "other"; paid_at: string; notes: string | null };
  clientId?: string | null;
};

const EXP_LABEL: Record<string, string> = {
  feed: "Feed", hay: "Hay", bedding: "Bedding", supplements: "Supplements", vet: "Vet", farrier: "Farrier",
  tack: "Tack", equipment: "Equipment", repair: "Repairs", maintenance: "Maintenance", insurance: "Insurance",
  competition: "Competition", transport: "Transport", utilities: "Utilities", registration: "Registration", staff: "Staff", other: "Other",
};
const METHOD: Record<string, string> = { cash: "cash", card: "card", transfer: "transfer", other: "other" };

/** Money in (payments, credit use excluded) + money out (expenses) for a month. */
export async function getMonthActivity(yearMonth: string): Promise<ActivityRow[]> {
  const session = await getSession();
  requireRole(session, "owner");
  const supabase = createSupabaseServerClient();
  const [y, m] = yearMonth.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const from = `${y}-${pad(m)}-01`;
  const to = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  // Payment timestamps: widen by a day each side, then bucket by Vilnius day.
  const fromTs = new Date(Date.parse(`${from}T00:00:00Z`) - 86400000).toISOString();
  const toTs = new Date(Date.parse(`${to}T00:00:00Z`) + 86400000).toISOString();

  const [payRes, expRes] = await Promise.all([
    supabase.from("payments")
      .select("id, client_id, amount, method, paid_at, notes, lesson_id, boarding_charge_id, client_charge_id, client:clients(full_name)")
      .neq("method", "credit").gte("paid_at", fromTs).lt("paid_at", toTs).order("paid_at", { ascending: false }),
    supabase.from("expenses")
      .select("id, category, amount, description, incurred_on, horse:horses(name)")
      .gte("incurred_on", from).lt("incurred_on", to).order("incurred_on", { ascending: false }),
  ]);
  if (payRes.error) throw payRes.error;
  if (expRes.error) throw expRes.error;

  const rows: ActivityRow[] = [];
  for (const p of (payRes.data ?? []) as any[]) {
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(p.paid_at));
    if (d < from || d >= to) continue;
    const client = Array.isArray(p.client) ? p.client[0]?.full_name : p.client?.full_name;
    const what = p.boarding_charge_id ? "Boarding" : p.client_charge_id ? "Care / charge" : p.lesson_id ? "Lesson" : "Payment";
    rows.push({
      key: `p-${p.id}`, type: "in", id: p.id, date: d,
      title: client ?? "Payment",
      sub: [what, METHOD[p.method] ?? p.method, p.notes].filter(Boolean).join(" · "),
      amount: Number(p.amount),
      payment: { id: p.id, amount: Number(p.amount), method: p.method, paid_at: p.paid_at, notes: p.notes ?? null },
      clientId: p.client_id,
    });
  }
  for (const e of (expRes.data ?? []) as any[]) {
    const horse = Array.isArray(e.horse) ? e.horse[0]?.name : e.horse?.name;
    rows.push({
      key: `e-${e.id}`, type: "out", id: e.id, date: e.incurred_on,
      title: e.description?.trim() || EXP_LABEL[e.category] || "Expense",
      sub: [EXP_LABEL[e.category] ?? e.category, horse].filter(Boolean).join(" · "),
      amount: Number(e.amount),
    });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || (a.type === b.type ? 0 : a.type === "in" ? -1 : 1));
}

export type TrendPoint = { yearMonth: string; label: string; revenue: number; expenses: number };

/** In vs out for the last N months — same numbers as the month header. */
export async function getMoneyTrend(anchor: string, months = 6): Promise<TrendPoint[]> {
  const [y, m] = anchor.split("-").map(Number);
  const targets = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1));
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    return { ym, label: d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }) };
  });
  return Promise.all(targets.map(async (t) => {
    try {
      const f = await getMonthFinancials(t.ym);
      return { yearMonth: t.ym, label: t.label, revenue: f.revenue.total, expenses: f.expenses.total };
    } catch {
      return { yearMonth: t.ym, label: t.label, revenue: 0, expenses: 0 };
    }
  }));
}

// ---------- Per-horse lesson work (2026-12-01) ----------------------------
// Package lessons are paid up front, so cash-based finance gives the horse
// €0 for them. For horse profitability we credit each delivered package
// lesson with its share of the package (price ÷ lessons in the package),
// in the month it was ridden. Also counts every lesson the horse worked.
export type HorseLessonWork = { horseId: string; horseName: string; lessons: number; packageValue: number };

export async function getHorseLessonWork(yearMonth: string): Promise<HorseLessonWork[]> {
  const session = await getSession();
  requireRole(session, "owner");
  const [y, m] = yearMonth.split("-").map(Number);
  if (!y || !m) return [];
  const from = new Date(Date.UTC(y, m - 1, 1) - 86400000).toISOString();
  const to = new Date(Date.UTC(y, m, 1) + 86400000).toISOString();
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lessons")
    .select("id, starts_at, status, horse_id, horse:horses(id, name), package:lesson_packages(price, total_lessons)")
    .neq("status", "cancelled")
    .not("horse_id", "is", null)
    .gte("starts_at", from)
    .lt("starts_at", to);
  if (error) { console.error("getHorseLessonWork", error); return []; }
  const monthOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(new Date(iso)).slice(0, 7);
  const map = new Map<string, HorseLessonWork>();
  type Row = { starts_at: string; horse_id: string; horse: { id: string; name: string } | null; package: { price: number | null; total_lessons: number | null } | null };
  for (const r of (data ?? []) as unknown as Row[]) {
    if (monthOf(r.starts_at) !== yearMonth) continue;
    const cur = map.get(r.horse_id) ?? { horseId: r.horse_id, horseName: r.horse?.name ?? "—", lessons: 0, packageValue: 0 };
    cur.lessons += 1;
    const p = r.package;
    if (p && Number(p.total_lessons) > 0) cur.packageValue += Number(p.price ?? 0) / Number(p.total_lessons);
    map.set(r.horse_id, cur);
  }
  return Array.from(map.values()).map((h) => ({ ...h, packageValue: Math.round(h.packageValue * 100) / 100 }));
}
