"use server";

// Horse trading actions — private (trading_enabled profiles only).

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireTrading, todayVilnius } from "@/services/horseTrading";

export type TradeActionResult = { ok: true } | { ok: false; error: string };

const num = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").replace(",", ".").trim());
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
};
const txt = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, 500) : null;
};
const day = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : todayVilnius();
};
function done(): TradeActionResult {
  revalidatePath("/dashboard/trading");
  revalidatePath("/dashboard/horses");
  return { ok: true };
}
function fail(e: unknown): TradeActionResult {
  console.error("trading action", e);
  return { ok: false, error: e instanceof Error && e.message === "FORBIDDEN" ? "Not available." : "Could not save. Try again." };
}

export async function addTripAction(fd: FormData): Promise<TradeActionResult> {
  try {
    const s = await requireTrading();
    const title = txt(fd.get("title"));
    const cost = num(fd.get("cost") || "0");
    if (!title) return { ok: false, error: "Write where you went." };
    if (Number.isNaN(cost)) return { ok: false, error: "Cost must be a number." };
    const supabase = createSupabaseServerClient();
    const { error } = await supabase.from("horse_trade_trips").insert({
      stable_id: s.stableId, owner_profile_id: s.userId, title, cost, trip_on: day(fd.get("trip_on")), notes: txt(fd.get("notes")),
    });
    if (error) throw error;
    return done();
  } catch (e) { return fail(e); }
}

export async function deleteTripAction(id: string): Promise<TradeActionResult> {
  try {
    await requireTrading();
    const supabase = createSupabaseServerClient();
    const { error } = await supabase.from("horse_trade_trips").delete().eq("id", id);
    if (error) throw error;
    return done();
  } catch (e) { return fail(e); }
}

export async function addPurchaseAction(fd: FormData): Promise<TradeActionResult> {
  try {
    const s = await requireTrading();
    const supabase = createSupabaseServerClient();
    const price = num(fd.get("price") || "0");
    if (Number.isNaN(price)) return { ok: false, error: "Price must be a number." };
    const existing = txt(fd.get("horse_id"));
    let horseId: string | null = null;
    let name = txt(fd.get("name"));
    if (existing) {
      const { data: h } = await supabase.from("horses").select("id, name").eq("id", existing).maybeSingle();
      if (!h) return { ok: false, error: "Horse not found." };
      horseId = (h as { id: string }).id;
      name = (h as { name: string }).name;
    } else {
      if (!name) return { ok: false, error: "Write the horse's name." };
      const { data: h, error: he } = await supabase.from("horses")
        .insert({ stable_id: s.stableId, name, active: true, exclude_from_lessons: false })
        .select("id").single();
      if (he) throw he;
      horseId = (h as { id: string }).id;
    }
    const tripId = txt(fd.get("trip_id"));
    const { error } = await supabase.from("horse_trades").insert({
      stable_id: s.stableId, owner_profile_id: s.userId, horse_id: horseId, horse_name: name!,
      trip_id: tripId, purchase_price: price, purchased_on: day(fd.get("purchased_on")),
      seller: txt(fd.get("seller")), notes: txt(fd.get("notes")),
      monthly_upkeep: Number.isNaN(num(fd.get("monthly_upkeep") || "50")) ? 50 : num(fd.get("monthly_upkeep") || "50"),
    });
    if (error) throw error;
    return done();
  } catch (e) { return fail(e); }
}

const COST_CATS = new Set(["feed", "vet", "farrier", "transport", "equipment", "tack", "supplements", "registration", "competition", "insurance", "other"]);

export async function addTradeCostAction(fd: FormData): Promise<TradeActionResult> {
  try {
    const s = await requireTrading();
    const supabase = createSupabaseServerClient();
    const tradeId = txt(fd.get("trade_id"));
    const amount = num(fd.get("amount"));
    if (!tradeId) return { ok: false, error: "Missing horse." };
    if (Number.isNaN(amount) || amount <= 0) return { ok: false, error: "Write the amount." };
    const { data: t } = await supabase.from("horse_trades").select("horse_id").eq("id", tradeId).maybeSingle();
    const horseId = (t as { horse_id: string | null } | null)?.horse_id;
    if (!horseId) return { ok: false, error: "This horse is no longer in Horses." };
    const cat = String(fd.get("category") ?? "other");
    const { error } = await supabase.from("expenses").insert({
      stable_id: s.stableId, horse_id: horseId, amount, category: COST_CATS.has(cat) ? cat : "other",
      description: txt(fd.get("label")), incurred_on: day(fd.get("date")), created_by: s.userId,
    });
    if (error) throw error;
    revalidatePath("/dashboard/finance");
    return done();
  } catch (e) { return fail(e); }
}

export async function markSoldAction(fd: FormData): Promise<TradeActionResult> {
  try {
    await requireTrading();
    const supabase = createSupabaseServerClient();
    const tradeId = txt(fd.get("trade_id"));
    const price = num(fd.get("sale_price"));
    if (!tradeId) return { ok: false, error: "Missing horse." };
    if (Number.isNaN(price)) return { ok: false, error: "Write the sale price." };
    const { data: t, error } = await supabase.from("horse_trades")
      .update({ sale_price: price, sold_on: day(fd.get("sold_on")), buyer: txt(fd.get("buyer")) })
      .eq("id", tradeId).select("horse_id").single();
    if (error) throw error;
    const horseId = (t as { horse_id: string | null }).horse_id;
    if (horseId) await supabase.from("horses").update({ active: false }).eq("id", horseId);
    return done();
  } catch (e) { return fail(e); }
}

export async function undoSaleAction(tradeId: string): Promise<TradeActionResult> {
  try {
    await requireTrading();
    const supabase = createSupabaseServerClient();
    const { data: t, error } = await supabase.from("horse_trades")
      .update({ sale_price: null, sold_on: null, buyer: null }).eq("id", tradeId).select("horse_id").single();
    if (error) throw error;
    const horseId = (t as { horse_id: string | null }).horse_id;
    if (horseId) await supabase.from("horses").update({ active: true }).eq("id", horseId);
    return done();
  } catch (e) { return fail(e); }
}

export async function setUpkeepAction(fd: FormData): Promise<TradeActionResult> {
  try {
    await requireTrading();
    const tradeId = txt(fd.get("trade_id"));
    const v = num(fd.get("monthly_upkeep"));
    if (!tradeId) return { ok: false, error: "Missing horse." };
    if (Number.isNaN(v)) return { ok: false, error: "Write a monthly amount." };
    const supabase = createSupabaseServerClient();
    const { error } = await supabase.from("horse_trades").update({ monthly_upkeep: v }).eq("id", tradeId);
    if (error) throw error;
    return done();
  } catch (e) { return fail(e); }
}

export async function deleteTradeAction(tradeId: string): Promise<TradeActionResult> {
  try {
    await requireTrading();
    const supabase = createSupabaseServerClient();
    const { error } = await supabase.from("horse_trades").delete().eq("id", tradeId);
    if (error) throw error;
    return done();
  } catch (e) { return fail(e); }
}
