// Horse trading (2026-12-02) — PRIVATE to profiles with trading_enabled.
// Not part of the product for other stables. RLS on horse_trades /
// horse_trade_trips only returns rows owned by the calling profile, and
// every entry point also checks hasTrading().
//
// Per horse: purchase price + its share of the viewing trip (trip cost ÷
// horses bought on that trip) + expenses tagged to the horse while owned
// − what it earned in lessons while owned (paid single lessons + share of
// package lessons) → result when sold (or so far, while still owned).

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth/session";

const TZ = "Europe/Vilnius";
export const todayVilnius = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export async function hasTrading(): Promise<boolean> {
  try {
    const session = await getSession();
    if (session.role !== "owner") return false;
    const supabase = createSupabaseServerClient();
    const { data } = await supabase.from("profiles").select("trading_enabled").eq("id", session.userId).maybeSingle();
    return !!(data as { trading_enabled?: boolean } | null)?.trading_enabled;
  } catch {
    return false;
  }
}

export async function requireTrading() {
  const session = await getSession();
  if (!(await hasTrading())) throw new Error("FORBIDDEN");
  return session;
}

export type TradeTrip = {
  id: string; trip_on: string; title: string; cost: number; notes: string | null;
  horses: string[];
};
export type TradeCost = { id: string; date: string; label: string; category: string; amount: number };
export type TradeRow = {
  id: string;
  horseId: string | null;
  name: string;
  purchasedOn: string;
  purchasePrice: number;
  seller: string | null;
  tripId: string | null;
  tripTitle: string | null;
  tripShare: number;
  costs: TradeCost[];
  costsTotal: number;
  /** Farrier / vet / dentist visits from the calendar — this horse's share. */
  care: TradeCost[];
  careTotal: number;
  /** Keep (hay etc.) — monthly amount × time owned, automatic. */
  monthlyUpkeep: number;
  upkeepTotal: number;
  lessons: number;
  earned: number;
  salePrice: number | null;
  soldOn: string | null;
  buyer: string | null;
  notes: string | null;
  invested: number;      // purchase + trip share + costs + care + keep
  result: number;        // (sale or 0) + earned − invested
  daysOwned: number;
};
export type TradingBoard = {
  trips: TradeTrip[];
  trades: TradeRow[];
  stats: { inStock: number; investedInStock: number; sold: number; realized: number; emptyTrips: number };
  horses: { id: string; name: string }[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const dayDiff = (a: string, b: string) => Math.max(0, Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000));

export async function getTradingBoard(): Promise<TradingBoard> {
  await requireTrading();
  const supabase = createSupabaseServerClient();

  const [tripsRes, tradesRes, horsesRes] = await Promise.all([
    supabase.from("horse_trade_trips").select("id, trip_on, title, cost, notes").order("trip_on", { ascending: false }),
    supabase.from("horse_trades").select("*").order("purchased_on", { ascending: false }),
    supabase.from("horses").select("id, name").is("owner_client_id", null).order("name"),
  ]);
  if (tripsRes.error) throw tripsRes.error;
  if (tradesRes.error) throw tradesRes.error;

  type TradeDb = {
    id: string; horse_id: string | null; horse_name: string; trip_id: string | null;
    purchase_price: number; purchased_on: string; seller: string | null;
    sale_price: number | null; sold_on: string | null; buyer: string | null; notes: string | null;
    monthly_upkeep: number | null;
  };
  const tripsDb = (tripsRes.data ?? []) as Array<{ id: string; trip_on: string; title: string; cost: number; notes: string | null }>;
  const tradesDb = (tradesRes.data ?? []) as TradeDb[];

  const horsesPerTrip = new Map<string, number>();
  for (const t of tradesDb) if (t.trip_id) horsesPerTrip.set(t.trip_id, (horsesPerTrip.get(t.trip_id) ?? 0) + 1);
  const tripById = new Map(tripsDb.map((t) => [t.id, t]));

  const horseIds = tradesDb.map((t) => t.horse_id).filter(Boolean) as string[];
  const oldest = tradesDb.reduce((m, t) => (t.purchased_on < m ? t.purchased_on : m), todayVilnius());

  let expenses: Array<{ id: string; horse_id: string; amount: number; category: string; description: string | null; incurred_on: string }> = [];
  let lessons: Array<{ id: string; horse_id: string; starts_at: string; status: string; package: { price: number | null; total_lessons: number | null } | null; payments: { amount: number; method: string | null }[] | null }> = [];
  let careRows: Array<{ horse_id: string; cost_cents: number | null; visit: { id: string; kind: string; starts_at: string; status: string; expense_cents: number | null; farrier_name: string | null; horses: { horse_id: string }[] | null } | null }> = [];
  if (horseIds.length) {
    const [eRes, lRes, cRes] = await Promise.all([
      supabase.from("expenses").select("id, horse_id, amount, category, description, incurred_on").in("horse_id", horseIds).gte("incurred_on", oldest),
      supabase.from("lessons")
        .select("id, horse_id, starts_at, status, package:lesson_packages(price, total_lessons), payments(amount, method)")
        .in("horse_id", horseIds)
        .neq("status", "cancelled")
        .gte("starts_at", `${oldest}T00:00:00Z`)
        .lte("starts_at", new Date().toISOString()),
      supabase.from("farrier_visit_horses")
        .select("horse_id, cost_cents, visit:farrier_visits(id, kind, starts_at, status, expense_cents, farrier_name, horses:farrier_visit_horses(horse_id))")
        .in("horse_id", horseIds),
    ]);
    if (cRes.error) console.error("trading care", cRes.error);
    careRows = (cRes.data ?? []) as unknown as typeof careRows;
    if (eRes.error) console.error("trading expenses", eRes.error);
    if (lRes.error) console.error("trading lessons", lRes.error);
    expenses = (eRes.data ?? []) as typeof expenses;
    lessons = (lRes.data ?? []) as unknown as typeof lessons;
  }

  const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const today = todayVilnius();

  const trades: TradeRow[] = tradesDb.map((t) => {
    const until = t.sold_on ?? "9999-12-31";
    const inWindow = (d: string) => d >= t.purchased_on && d <= until;
    const trip = t.trip_id ? tripById.get(t.trip_id) ?? null : null;
    const tripShare = trip ? r2(Number(trip.cost) / Math.max(1, horsesPerTrip.get(trip.id) ?? 1)) : 0;
    const costs: TradeCost[] = t.horse_id
      ? expenses.filter((e) => e.horse_id === t.horse_id && inWindow(e.incurred_on)).map((e) => ({
          id: e.id, date: e.incurred_on, category: e.category, label: e.description || e.category, amount: Number(e.amount),
        })).sort((a, b) => (a.date < b.date ? 1 : -1))
      : [];
    const costsTotal = r2(costs.reduce((a, c) => a + c.amount, 0));
    // Care visits booked in the calendar (farrier, vet, dentist…) — only
    // ones that have happened, while this horse was owned. Own cost if the
    // visit has per-horse prices, otherwise an equal share of the visit total.
    const care: TradeCost[] = [];
    if (t.horse_id) {
      for (const r of careRows) {
        const v = r.visit;
        if (r.horse_id !== t.horse_id || !v || v.status === "cancelled") continue;
        if (new Date(v.starts_at) > new Date()) continue;
        const dKey = dayOf(v.starts_at);
        if (!inWindow(dKey)) continue;
        const n = Math.max(1, v.horses?.length ?? 1);
        const cents = r.cost_cents != null ? Number(r.cost_cents) : v.expense_cents != null ? Number(v.expense_cents) / n : 0;
        if (cents <= 0) continue;
        const kind = v.kind ? v.kind.charAt(0).toUpperCase() + v.kind.slice(1) : "Care";
        care.push({ id: `care-${v.id}`, date: dKey, category: v.kind, label: v.farrier_name ? `${kind} · ${v.farrier_name}` : kind, amount: r2(cents / 100) });
      }
      care.sort((a, b) => (a.date < b.date ? 1 : -1));
    }
    const careTotal = r2(care.reduce((a, c) => a + c.amount, 0));
    const monthlyUpkeep = Number(t.monthly_upkeep ?? 50);
    const daysOwned = dayDiff(t.purchased_on, t.sold_on ?? today);
    const upkeepTotal = r2((monthlyUpkeep * daysOwned) / 30.44);
    let earned = 0, nLessons = 0;
    if (t.horse_id) {
      for (const l of lessons) {
        if (l.horse_id !== t.horse_id || !inWindow(dayOf(l.starts_at))) continue;
        nLessons += 1;
        if (l.package && Number(l.package.total_lessons) > 0) earned += Number(l.package.price ?? 0) / Number(l.package.total_lessons);
        else earned += (l.payments ?? []).filter((p) => p.method !== "credit").reduce((a, p) => a + Number(p.amount ?? 0), 0);
      }
    }
    earned = r2(earned);
    const invested = r2(Number(t.purchase_price) + tripShare + costsTotal + careTotal + upkeepTotal);
    const sale = t.sale_price == null ? null : Number(t.sale_price);
    return {
      id: t.id, horseId: t.horse_id, name: t.horse_name,
      purchasedOn: t.purchased_on, purchasePrice: Number(t.purchase_price), seller: t.seller,
      tripId: t.trip_id, tripTitle: trip?.title ?? null, tripShare,
      costs, costsTotal, care, careTotal, monthlyUpkeep, upkeepTotal, lessons: nLessons, earned,
      salePrice: sale, soldOn: t.sold_on, buyer: t.buyer, notes: t.notes,
      invested, result: r2((sale ?? 0) + earned - invested),
      daysOwned,
    };
  });

  const trips: TradeTrip[] = tripsDb.map((t) => ({
    id: t.id, trip_on: t.trip_on, title: t.title, cost: Number(t.cost), notes: t.notes,
    horses: tradesDb.filter((x) => x.trip_id === t.id).map((x) => x.horse_name),
  }));
  const emptyTrips = r2(trips.filter((t) => t.horses.length === 0).reduce((a, t) => a + t.cost, 0));

  const inStock = trades.filter((t) => t.salePrice == null);
  const sold = trades.filter((t) => t.salePrice != null);
  return {
    trips,
    trades,
    stats: {
      inStock: inStock.length,
      investedInStock: r2(inStock.reduce((a, t) => a + t.invested - t.earned, 0)),
      sold: sold.length,
      realized: r2(sold.reduce((a, t) => a + t.result, 0) - emptyTrips),
      emptyTrips,
    },
    horses: ((horsesRes.data ?? []) as { id: string; name: string }[]),
  };
}
