// Care-visit (farrier / vet) types + constants — safe to import from
// "use client" components (no supabase/server import here). Mirrors the
// .pure split used by guestContributors / weatherAlerts.
//
// NOTE: table + service keep the historical "farrierVisits" name; the
// `kind` column (migration 67) extends the same machinery to vet visits.

export type CareVisitKind =
  | "farrier" | "vet" | "dentist" | "deworming" | "vaccination" | "physio" | "other";

export const CARE_KINDS: CareVisitKind[] = ["farrier", "vet", "dentist", "deworming", "vaccination", "physio", "other"];

export function normalizeCareKind(v: unknown): CareVisitKind {
  return (CARE_KINDS as string[]).includes(String(v)) ? (v as CareVisitKind) : "farrier";
}
/** Expense category for what the stable paid. */
export function careExpenseCategory(k: CareVisitKind): "farrier" | "vet" | "other" {
  return k === "farrier" ? "farrier" : k === "other" ? "other" : "vet";
}
/** client_charge_kind for an owner's reimbursement. */
export function careChargeKind(k: CareVisitKind): "farrier" | "vet_copay" | "other" {
  return k === "farrier" ? "farrier" : k === "other" ? "other" : "vet_copay";
}
/** horse_health_records.kind for the "next due" reminder row. */
export function careHealthKind(k: CareVisitKind): "farrier" | "vet" | "deworming" | "vaccination" | "other" {
  return k === "farrier" || k === "deworming" || k === "vaccination" || k === "other" ? k : "vet";
}

export type FarrierVisitHorse = {
  id: string;
  name: string;
  /** What this horse's owner owes for the work on this horse (cents). */
  cost_cents: number | null;
  /** What the farrier/vet said about this specific horse. */
  note: string | null;
  /** ISO timestamp when this horse's charge was marked paid; null = unpaid. */
  paid_at: string | null;
  /** True when the horse belongs to a client (boarder) — so the cost is the
   *  OWNER's debt and "paid" means the owner reimbursed. False for the
   *  stable's own horses, where the cost is simply the stable's expense and
   *  there's no one to collect a reimbursement from. */
  has_owner: boolean;
  /** Owner (client) name when has_owner — for "reimbursed by …" context. */
  owner_name: string | null;
};

/** Per-horse input when creating/editing a visit. */
export type FarrierHorseInput = {
  horse_id: string;
  cost_cents?: number | null;
  note?: string | null;
};

/** One care visit as seen on a single horse's dashboard. */
export type HorseCareVisit = {
  id: string;
  kind: CareVisitKind;
  starts_at: string;
  farrier_name: string | null;
  cost_cents: number | null;
  note: string | null;
  paid_at: string | null;
  next_due_on?: string | null;
  /** What the stable paid for the whole visit, and how many horses shared it. */
  visit_total_cents?: number | null;
  horse_count?: number;
};

export type CalendarFarrierVisit = {
  id: string;
  event_type: "farrier_visit";
  kind: CareVisitKind;
  starts_at: string;
  ends_at: string;
  farrier_name: string | null;
  notes: string | null;
  status: string;
  /** What the stable paid the farrier/vet for the whole visit (cents). */
  expense_cents: number | null;
  /** When this care is due again (YYYY-MM-DD) — drives the reminder. */
  next_due_on?: string | null;
  horses: FarrierVisitHorse[];
};

export const VISIT_KIND_LABEL: Record<CareVisitKind, string> = {
  farrier: "Farrier",
  vet: "Vet",
  dentist: "Dentist",
  deworming: "Deworming",
  vaccination: "Vaccination",
  physio: "Physio / osteo",
  other: "Other care",
};

// Stripe colors — farrier saddle-brown, vet sky-blue. Distinct from the
// lesson palette so both read at a glance on the calendar.
export const VISIT_KIND_COLOR: Record<CareVisitKind, string> = {
  farrier: "#B5793E",
  vet: "#0369A1",
  dentist: "#7C3AED",
  deworming: "#15803D",
  vaccination: "#0F766E",
  physio: "#BE185D",
  other: "#6B7280",
};

// Kept for backwards compatibility with earlier imports.
export const FARRIER_EVENT_COLOR = VISIT_KIND_COLOR.farrier;
export const FARRIER_EVENT_LABEL = VISIT_KIND_LABEL.farrier;
