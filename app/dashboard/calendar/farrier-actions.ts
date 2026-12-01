"use server";

// Farrier/vet visit server actions. The form sends a local
// "YYYY-MM-DDTHH:mm" start + a duration; we convert to ISO here (parsing
// as local time). Each selected horse carries an optional cost (euros)
// and note. RLS + the service enforce staff role.

import { revalidatePath } from "next/cache";
import {
  createFarrierVisit,
  updateFarrierVisit,
  deleteFarrierVisit,
  setFarrierHorsePaid,
} from "@/services/farrierVisits";
import type { FarrierHorseInput } from "@/services/farrierVisits.pure";
import { normalizeCareKind } from "@/services/farrierVisits.pure";
import { toFriendlyError } from "@/lib/errors/friendly";

export type FarrierActionResult = { ok: boolean; error: string | null };

// The form sends a wall-clock "YYYY-MM-DDTHH:mm" the owner typed in their own
// (Vilnius) time. This runs as a SERVER action, where the runtime clock is UTC
// — so `new Date(y,m,d,hh,mm)` would read the wall-clock as UTC and store it
// 2–3h off (type 10:00 → saved 10:00Z → shown 13:00). Interpret the input as
// Europe/Vilnius instead, DST-correct, by measuring the zone's offset at that
// instant and subtracting it.
const APP_TZ = "Europe/Vilnius";
function localToISO(local: string): string {
  const [date, time] = local.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = (time ?? "00:00").split(":").map(Number);
  const utcGuess = Date.UTC(y, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0, 0);
  // How far Vilnius is from UTC at that instant (ms). Comparing the same
  // instant rendered in the zone vs in UTC cancels the server's own zone.
  const inZone = new Date(new Date(utcGuess).toLocaleString("en-US", { timeZone: APP_TZ })).getTime();
  const inUTC  = new Date(new Date(utcGuess).toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  const offset = inZone - inUTC;
  return new Date(utcGuess - offset).toISOString();
}

function parseHorses(formData: FormData): FarrierHorseInput[] {
  const ids = formData.getAll("horse_ids").map((v) => String(v)).filter(Boolean);
  return ids.map((id) => {
    const rawCost = String(formData.get(`cost_${id}`) ?? "").replace(",", ".").trim();
    const euros = rawCost === "" ? NaN : Number(rawCost);
    const cost_cents = Number.isFinite(euros) && euros >= 0 ? Math.round(euros * 100) : null;
    const note = String(formData.get(`note_${id}`) ?? "").trim() || null;
    return { horse_id: id, cost_cents, note };
  });
}

function readCommon(formData: FormData) {
  const startsLocal = String(formData.get("starts_at") ?? "");
  const duration = Number(formData.get("duration") ?? 60);
  const kind = normalizeCareKind(formData.get("kind") ?? "farrier");
  const nd = String(formData.get("next_due_on") ?? "").trim();
  const next_due_on = /^\d{4}-\d{2}-\d{2}$/.test(nd) ? nd : null;
  const farrierName = String(formData.get("farrier_name") ?? "");
  const notes = String(formData.get("notes") ?? "");
  const horses = parseHorses(formData);
  const rawExpense = String(formData.get("expense") ?? "").replace(",", ".").trim();
  const expenseEuros = rawExpense === "" ? NaN : Number(rawExpense);
  const expense_cents = Number.isFinite(expenseEuros) && expenseEuros > 0 ? Math.round(expenseEuros * 100) : null;
  return { startsLocal, duration, kind, farrierName, notes, horses, expense_cents, next_due_on };
}

function revalidateAll() {
  revalidatePath("/dashboard/calendar");
  revalidatePath("/dashboard/my-lessons");
  revalidatePath("/dashboard/horses", "layout");
  revalidatePath("/dashboard/my-horses", "layout");
}

export async function createFarrierVisitAction(
  formData: FormData,
): Promise<FarrierActionResult> {
  const { startsLocal, duration, kind, farrierName, notes, horses, expense_cents, next_due_on } = readCommon(formData);
  if (!startsLocal) return { ok: false, error: "Pick a date and time." };
  if (horses.length === 0) return { ok: false, error: "Select at least one horse." };
  try {
    const startsISO = localToISO(startsLocal);
    const endsISO = new Date(new Date(startsISO).getTime() + Math.max(15, duration) * 60_000).toISOString();
    await createFarrierVisit({ starts_at: startsISO, ends_at: endsISO, kind, farrier_name: farrierName, notes, expense_cents, next_due_on, horses });
    revalidateAll();
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: toFriendlyError(err).message };
  }
}

export async function updateFarrierVisitAction(
  formData: FormData,
): Promise<FarrierActionResult> {
  const id = String(formData.get("id") ?? "");
  if (!id) return { ok: false, error: "Missing visit id." };
  const { startsLocal, duration, kind, farrierName, notes, horses, expense_cents, next_due_on } = readCommon(formData);
  if (!startsLocal) return { ok: false, error: "Pick a date and time." };
  if (horses.length === 0) return { ok: false, error: "Select at least one horse." };
  try {
    const startsISO = localToISO(startsLocal);
    const endsISO = new Date(new Date(startsISO).getTime() + Math.max(15, duration) * 60_000).toISOString();
    await updateFarrierVisit(id, { starts_at: startsISO, ends_at: endsISO, kind, farrier_name: farrierName, notes, expense_cents, next_due_on, horses });
    revalidateAll();
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: toFriendlyError(err).message };
  }
}

export async function toggleFarrierPaidAction(
  formData: FormData,
): Promise<FarrierActionResult> {
  const visitId = String(formData.get("visit_id") ?? "");
  const horseId = String(formData.get("horse_id") ?? "");
  const paid = String(formData.get("paid") ?? "") === "true";
  if (!visitId || !horseId) return { ok: false, error: "Missing details." };
  try {
    await setFarrierHorsePaid(visitId, horseId, paid);
    revalidateAll();
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: toFriendlyError(err).message };
  }
}

export async function deleteFarrierVisitAction(
  formData: FormData,
): Promise<FarrierActionResult> {
  const id = String(formData.get("id") ?? "");
  if (!id) return { ok: false, error: "Missing visit id." };
  try {
    await deleteFarrierVisit(id);
    revalidateAll();
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: toFriendlyError(err).message };
  }
}
