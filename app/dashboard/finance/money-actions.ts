"use server";

// Money hub actions (owner only).

import { revalidatePath } from "next/cache";
import { getSession, requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addPayment } from "@/services/payments";
import { addExpense, type ExpenseCategory } from "@/services/expenses";
import { getOwedByClient } from "@/services/moneyHub";

type Res = { ok: boolean; error: string | null };
type Method = "cash" | "card" | "transfer" | "other";

function refresh() {
  revalidatePath("/dashboard/finance");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/expenses");
  revalidatePath("/dashboard/clients", "layout");
  revalidatePath("/dashboard/horses", "layout");
  revalidatePath("/dashboard");
}

/** Settle everything a client owes right now — one payment per item,
 *  linked to that lesson / charge / boarding month, so every item flips to
 *  paid exactly like the per-line "Mark paid". */
export async function settleClientAction(clientId: string, method: Method): Promise<Res> {
  try {
    const session = await getSession();
    requireRole(session, "owner");
    const all = await getOwedByClient();
    const mine = all.find((c) => c.clientId === clientId);
    if (!mine || mine.lines.length === 0) return { ok: false, error: "Nothing owed." };
    for (const l of mine.lines) {
      const amount = Math.round(l.owed * 100) / 100;
      if (amount <= 0) continue;
      await addPayment({
        clientId,
        amount,
        method,
        lessonId: l.kind === "lesson" ? l.id : null,
        clientChargeId: l.kind === "charge" ? l.id : null,
        boardingChargeId: l.kind === "boarding" ? l.id : null,
      });
    }
    refresh();
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save." };
  }
}

const CATS: ExpenseCategory[] = ["feed", "hay", "bedding", "supplements", "vet", "farrier", "tack", "equipment", "repair", "maintenance", "insurance", "competition", "transport", "utilities", "registration", "staff", "other"];

export async function addExpenseQuickAction(input: {
  category: string; amount: number; date: string; horseId: string | null; note: string;
}): Promise<Res> {
  try {
    if (!CATS.includes(input.category as ExpenseCategory)) return { ok: false, error: "Pick what it was for." };
    if (!(input.amount > 0)) return { ok: false, error: "Enter the amount." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "Pick a date." };
    await addExpense({
      category: input.category as ExpenseCategory,
      amount: Math.round(input.amount * 100) / 100,
      incurredOn: input.date,
      horseId: input.horseId || null,
      description: input.note.trim() || undefined,
    });
    refresh();
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save." };
  }
}

export async function deleteExpenseAction(expenseId: string): Promise<Res> {
  try {
    const session = await getSession();
    requireRole(session, "owner");
    const supabase = createSupabaseServerClient();
    const { error } = await supabase.from("expenses").delete().eq("id", expenseId).eq("stable_id", session.stableId);
    if (error) throw error;
    refresh();
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not delete." };
  }
}
