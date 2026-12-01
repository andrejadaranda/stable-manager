// Care tab (2026-12-01): care plan on top, then ONE history list (vet,
// farrier, dentist visits from the calendar + health records), newest
// first. Costs and owner payments live in the Money tab.

import type { HealthRecord, HealthSummary } from "@/services/horseHealth";
import type { HorseCareVisit } from "@/services/farrierVisits.pure";
import { VISIT_KIND_LABEL } from "@/services/farrierVisits.pure";
import { AddHealthRecordButton } from "./AddHealthRecordForm";
import { ResolveInjuryButton, DeleteHealthRecordButton } from "./HealthRecordActions";

const REC_LABEL: Record<string, string> = {
  vaccination: "Vaccination", deworming: "Deworming", farrier: "Farrier", vet: "Vet", injury: "Injury", other: "Other",
};
const TZ = "Europe/Vilnius";
const keyOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const fmt = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

type Item =
  | { t: "rec"; date: string; r: HealthRecord }
  | { t: "visit"; date: string; v: HorseCareVisit };

export function CareTab({
  horseId,
  carePlan,
  summary,
  records,
  visits,
}: {
  horseId: string;
  carePlan: React.ReactNode;
  summary: HealthSummary;
  records: HealthRecord[];
  visits: HorseCareVisit[];
}) {
  const today = keyOf(new Date().toISOString());
  const injury = summary.active_injury;
  const injuryId = records.find((r) => r.kind === "injury" && !r.resolved_on)?.id ?? "";
  // Health records auto-made from a calendar visit ("Due again") duplicate
  // the visit itself — show the visit only.
  const items: Item[] = [
    ...records.filter((r) => !(r as HealthRecord & { care_visit_id?: string | null }).care_visit_id)
      .map((r): Item => ({ t: "rec", date: r.occurred_on, r })),
    ...visits.map((v): Item => ({ t: "visit", date: keyOf(v.starts_at), v })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="flex flex-col gap-4">
      {injury && (
        <div className="bg-alert-50 border border-alert-100 rounded-2xl px-4 py-3 flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-bold tracking-wider text-alert-700">ACTIVE INJURY</div>
            <div className="text-[14.5px] font-semibold text-ink-900 mt-0.5">{injury.title}</div>
            <div className="text-[12px] text-ink-500">Since {fmt(injury.occurred_on)}</div>
          </div>
          {injuryId && <ResolveInjuryButton recordId={injuryId} horseId={horseId} />}
        </div>
      )}

      {carePlan}

      <section className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
          <div className="text-[11px] font-bold tracking-wider text-ink-400">HISTORY</div>
          <AddHealthRecordButton horseId={horseId} />
        </div>
        {items.length === 0 ? (
          <div className="px-4 pb-4 text-[13px] text-ink-500">Nothing yet. Book farrier / vet / dentist in the calendar, or add a record (vaccine, deworming, injury).</div>
        ) : items.map((it) => it.t === "visit" ? (
          <a key={`v-${it.v.id}`} href={`/dashboard/calendar?view=day&date=${it.date}&care=${it.v.id}`} className="flex gap-3 px-4 py-2.5 border-t border-ink-50 hover:bg-ink-50/50">
            <span className="w-[92px] shrink-0 text-[12.5px] font-semibold text-brand-700">{fmt(it.date)}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-[13.5px] font-semibold text-ink-900">
                {VISIT_KIND_LABEL[it.v.kind] ?? "Care"}{it.v.farrier_name ? ` · ${it.v.farrier_name}` : ""}
                {it.date > today && <span className="ml-1.5 text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 align-middle">BOOKED</span>}
              </span>
              {(it.v.note || it.v.next_due_on) && (
                <span className="block text-[12px] text-ink-500">{[it.v.note, it.v.next_due_on ? `next ${fmt(it.v.next_due_on)}` : null].filter(Boolean).join(" · ")}</span>
              )}
            </span>
            <span className="shrink-0 text-right">
              {(() => {
                const own = it.v.cost_cents != null && it.v.cost_cents > 0 ? it.v.cost_cents : null;
                const share = !own && it.v.visit_total_cents ? Math.round(it.v.visit_total_cents / Math.max(1, it.v.horse_count ?? 1)) : null;
                const cents = own ?? share;
                return cents ? (
                  <span className="block text-[12.5px] font-semibold text-ink-700">€{(cents / 100).toFixed(cents % 100 ? 2 : 0)}</span>
                ) : null;
              })()}
              {!it.v.cost_cents && it.v.visit_total_cents && (it.v.horse_count ?? 1) > 1 ? (
                <span className="block text-[10.5px] text-ink-400">share of €{(it.v.visit_total_cents / 100).toFixed(0)}</span>
              ) : null}
              <span className="block text-[11px] font-semibold text-brand-700">Edit ›</span>
            </span>
          </a>
        ) : (
          <div key={`r-${it.r.id}`} className="flex gap-3 px-4 py-2.5 border-t border-ink-50">
            <span className="w-[92px] shrink-0 text-[12.5px] font-semibold text-brand-700">{fmt(it.date)}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-[13.5px] font-semibold text-ink-900">{REC_LABEL[it.r.kind] ?? "Record"}{it.r.title ? ` · ${it.r.title}` : ""}</span>
              {(it.r.notes || it.r.next_due_on) && (
                <span className="block text-[12px] text-ink-500">{[it.r.notes, it.r.next_due_on && it.r.kind !== "injury" ? `next ${fmt(it.r.next_due_on)}` : null].filter(Boolean).join(" · ")}</span>
              )}
            </span>
            <DeleteHealthRecordButton recordId={it.r.id} horseId={horseId} />
          </div>
        ))}
      </section>
    </div>
  );
}
