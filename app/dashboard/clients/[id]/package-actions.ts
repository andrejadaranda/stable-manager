"use server";

// Server actions for managing lesson packages on a single client's
// detail page. Owner-only writes — RLS plus the service layer
// enforce this; the actions just translate form data.

import { revalidatePath } from "next/cache";
import { createPackage, deletePackage, addPackagePayment, getActivePackageForClient, updatePackage } from "@/services/packages";
import { updateLesson } from "@/services/lessons";
import { getClientAvailableCredit } from "@/services/payments";

export type PackageActionState = {
  error: string | null;
  success: boolean;
};

const initial: PackageActionState = { error: null, success: false };

export async function createPackageAction(
  _prev: PackageActionState,
  formData: FormData,
): Promise<PackageActionState> {
  const clientId  = String(formData.get("client_id")     ?? "");
  const totalRaw  = String(formData.get("total_lessons") ?? "");
  const priceRaw  = String(formData.get("price")         ?? "");
  const expiresR  = String(formData.get("expires_at")    ?? "").trim();
  const notes     = String(formData.get("notes")         ?? "").trim();
  const recordRaw = String(formData.get("record_payment") ?? "true");
  const methodRaw = String(formData.get("payment_method") ?? "cash");

  if (!clientId) return { ...initial, error: "Missing client id." };

  const totalLessons = Number.parseInt(totalRaw, 10);
  if (!Number.isFinite(totalLessons) || totalLessons <= 0) {
    return { ...initial, error: "Total lessons must be a positive whole number." };
  }

  const price = Number(priceRaw);
  if (!Number.isFinite(price) || price < 0) {
    return { ...initial, error: "Price must be a non-negative number." };
  }

  let expiresAt: string | null = null;
  if (expiresR) {
    const d = new Date(expiresR);
    if (Number.isNaN(d.getTime())) {
      return { ...initial, error: "Invalid expiry date." };
    }
    expiresAt = d.toISOString();
  }

  const method =
    methodRaw === "card" || methodRaw === "transfer" || methodRaw === "other" || methodRaw === "credit"
      ? methodRaw
      : "cash";

  // Paying from account credit: draw down what's available (up to the price).
  // If the client has no credit, that's a mistake worth flagging, not a
  // silent €0 payment.
  let paidAmount: number | undefined;
  if (method === "credit") {
    const available = await getClientAvailableCredit(clientId).catch(() => 0);
    if (available <= 0) {
      return { ...initial, error: "This client has no credit to pay the package from." };
    }
    paidAmount = Math.min(price, Math.round(available * 100) / 100);
  }

  try {
    await createPackage({
      clientId,
      totalLessons,
      price,
      expiresAt,
      notes: notes || null,
      recordPayment: recordRaw !== "false",
      paymentMethod: method,
      paidAmount,
    });
  } catch (err: any) {
    const code = err?.message ?? "";
    if (code === "FORBIDDEN")              return { ...initial, error: "Only owners can create packages." };
    if (code === "UNAUTHENTICATED")        return { ...initial, error: "Your session expired. Sign in again." };
    if (code === "INVALID_PACKAGE_SIZE")   return { ...initial, error: "A package must include at least one lesson." };
    if (code === "INVALID_AMOUNT")         return { ...initial, error: "Price must be non-negative." };
    if (code === "INVALID_EXPIRY")         return { ...initial, error: "Expiry must be after the purchase date." };
    if (code.startsWith("PACKAGE_CREATED_PAYMENT_FAILED")) {
      // Package row exists but the upfront payment didn't write — surface
      // a clear hint so the owner can log the payment manually.
      return { ...initial, error: "Package created, but the payment couldn't be logged. Add it manually from Payments." };
    }
    return { ...initial, error: `Could not create package: ${code || "unknown error"}.` };
  }

  revalidatePath(`/dashboard/clients/${clientId}`);
  return { error: null, success: true };
}

export async function recordPackagePaymentAction(
  _prev: PackageActionState,
  formData: FormData,
): Promise<PackageActionState> {
  const packageId = String(formData.get("package_id") ?? "");
  const clientId  = String(formData.get("client_id")  ?? "");
  const amount    = Number(String(formData.get("amount") ?? ""));
  const methodRaw = String(formData.get("method") ?? "cash");
  const paidRaw   = String(formData.get("paid_at") ?? "").trim();

  if (!packageId || !clientId) return { ...initial, error: "Missing package or client." };
  if (!Number.isFinite(amount) || amount <= 0) return { ...initial, error: "Enter the amount paid." };

  const method =
    methodRaw === "card" || methodRaw === "transfer" || methodRaw === "other" ? methodRaw : "cash";

  let paidAt: string | undefined;
  if (paidRaw) {
    const d = new Date(paidRaw);
    if (Number.isNaN(d.getTime())) return { ...initial, error: "Invalid payment date." };
    paidAt = d.toISOString();
  }

  try {
    await addPackagePayment({ packageId, clientId, amount, method, paidAt });
  } catch (err: any) {
    const code = err?.message ?? "";
    if (code === "FORBIDDEN")       return { ...initial, error: "Only owners can record payments." };
    if (code === "UNAUTHENTICATED") return { ...initial, error: "Your session expired. Sign in again." };
    if (code === "INVALID_AMOUNT")  return { ...initial, error: "Enter a valid amount." };
    return { ...initial, error: `Could not record payment: ${code || "unknown error"}.` };
  }

  revalidatePath(`/dashboard/clients/${clientId}`);
  return { error: null, success: true };
}

export async function updatePackageAction(
  _prev: PackageActionState,
  formData: FormData,
): Promise<PackageActionState> {
  const packageId = String(formData.get("package_id") ?? "");
  const clientId  = String(formData.get("client_id")  ?? "");
  if (!packageId) return { ...initial, error: "Missing package id." };
  const noExpiry = String(formData.get("no_expiry") ?? "") === "on";
  const dateRaw  = String(formData.get("expires_on") ?? "").trim();
  const totalLessons = Number.parseInt(String(formData.get("total_lessons") ?? ""), 10);
  const price = Number(String(formData.get("price") ?? "").replace(",", "."));
  const notes = String(formData.get("notes") ?? "").trim();

  let expiresAt: string | null = null;
  if (!noExpiry) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) return { ...initial, error: "Pick the expiry date." };
    // End of that day in Lithuania (20:59 UTC is still that date year-round).
    expiresAt = `${dateRaw}T20:59:59Z`;
  }
  if (!Number.isFinite(totalLessons) || totalLessons <= 0) return { ...initial, error: "Lessons must be a whole number above 0." };
  if (!Number.isFinite(price) || price < 0) return { ...initial, error: "Price must be 0 or more." };

  try {
    await updatePackage({ packageId, expiresAt, totalLessons, price, notes: notes || null });
  } catch (err: any) {
    const code = err?.message ?? "";
    if (code === "FORBIDDEN")       return { ...initial, error: "Only owners can edit packages." };
    if (code === "SIZE_BELOW_USED") return { ...initial, error: "Fewer lessons than already used from this package." };
    if (code === "INVALID_EXPIRY")  return { ...initial, error: "Expiry must be after the purchase date." };
    return { ...initial, error: `Could not save: ${code || "unknown error"}.` };
  }
  if (clientId) revalidatePath(`/dashboard/clients/${clientId}`);
  revalidatePath("/dashboard/calendar");
  return { error: null, success: true };
}

export async function deletePackageAction(
  _prev: PackageActionState,
  formData: FormData,
): Promise<PackageActionState> {
  const packageId = String(formData.get("package_id") ?? "");
  const clientId  = String(formData.get("client_id")  ?? "");
  if (!packageId) return { ...initial, error: "Missing package id." };

  try {
    await deletePackage(packageId);
  } catch (err: any) {
    const code = err?.message ?? "";
    if (code === "FORBIDDEN")       return { ...initial, error: "Only owners can delete packages." };
    if (code === "UNAUTHENTICATED") return { ...initial, error: "Your session expired. Sign in again." };
    return { ...initial, error: `Could not delete: ${code || "unknown error"}.` };
  }

  if (clientId) revalidatePath(`/dashboard/clients/${clientId}`);
  return { error: null, success: true };
}

/** Attach an un-billed past/future lesson to the client's active package
 *  (oldest non-expired with lessons left). Price drops to 0 — the package
 *  payment already covers it. Used by "Move to package" in the lesson log. */
export async function moveLessonToPackageAction(
  _prev: PackageActionState,
  formData: FormData,
): Promise<PackageActionState> {
  const lessonId = String(formData.get("lesson_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  if (!lessonId || !clientId) return { ...initial, error: "Missing lesson or client." };

  const pkg = await getActivePackageForClient(clientId).catch(() => null);
  if (!pkg) return { ...initial, error: "No active package with lessons left." };

  try {
    await updateLesson(lessonId, { packageId: pkg.id, price: 0 });
  } catch (err: any) {
    const code = err?.message ?? "";
    if (code === "PACKAGE_WRONG_CLIENT") return { ...initial, error: "This package belongs to another client." };
    if (code === "PACKAGE_EXPIRED")      return { ...initial, error: "The package has expired." };
    if (code === "UNAUTHENTICATED")      return { ...initial, error: "Your session expired. Sign in again." };
    return { ...initial, error: `Could not move: ${code || "unknown error"}.` };
  }

  revalidatePath(`/dashboard/clients/${clientId}`);
  revalidatePath("/dashboard/calendar");
  return { error: null, success: true };
}
