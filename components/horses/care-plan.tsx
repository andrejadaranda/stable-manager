"use client";

// Care plan (2026-12-01): one row per care type — last done, next due and
// how often. Tap a row to set this horse's own interval ("every 8 weeks",
// "not needed") or a specific next date; otherwise the stable default
// from Horses → Care settings applies.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveHorseCareAction } from "@/app/dashboard/horses/care-actions";
import { INTERVAL_PRESETS, intervalLabel, type CareIntervals, type CarePlanRow } from "@/lib/care/plan";

const fmt = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const days = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);

export function CarePlan({
  horseId,
  rows,
  defaults,
  today,
  editable = true,
}: {
  horseId: string;
  rows: CarePlanRow[];
  defaults: CareIntervals;
  today: string;
  editable?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <section className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
      <div className="flex items-center justify-between px-4 pt-3 pb-1.5">
        <div className="text-[11px] font-bold tracking-wider text-ink-400">CARE PLAN</div>
        {editable && <span className="text-[11.5px] text-ink-400">Tap a row to change</span>}
      </div>
      {rows.map((r) => {
        const d = r.next ? days(r.next, today) : null;
        const tone = r.notNeeded ? "text-ink-400" : r.booked ? "text-brand-700" : d == null ? "text-ink-400" : d < 0 ? "text-alert-700" : d <= 14 ? "text-saddle-700" : "text-ink-700";
        const dot = r.notNeeded ? "bg-ink-200" : r.booked ? "bg-brand-500" : d == null ? "bg-ink-200" : d < 0 ? "bg-alert-600" : d <= 14 ? "bg-saddle-500" : "bg-brand-400";
        const nextTxt = r.notNeeded ? "Not needed"
          : r.booked ? `Booked ${fmt(r.booked)}`
          : d == null ? "Not set"
          : d < 0 ? `Overdue ${-d} d`
          : d === 0 ? "Due today"
          : d <= 14 ? `Due in ${d} d`
          : `Due ${fmt(r.next!)}`;
        const how = r.notNeeded ? "not needed for this horse"
          : r.intervalDays ? `${intervalLabel(r.intervalDays)}${r.intervalSource === "horse" ? " · this horse" : " · stable default"}` : "no interval set";
        return (
          <div key={r.key} className="border-t border-ink-50">
            <button type="button" disabled={!editable} onClick={() => setOpen(open === r.key ? null : r.key)}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-ink-50/50">
              <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-semibold text-ink-900">{r.label}</span>
                <span className="block text-[12px] text-ink-500 truncate">
                  {r.last ? `Last ${fmt(r.last)}` : "No record yet"} · {how}{r.nextSource === "manual" ? " · date set by hand" : ""}
                </span>
              </span>
              <span className={`text-[12.5px] font-bold shrink-0 ${tone}`}>{nextTxt}</span>
            </button>
            {open === r.key && (
              <RowEditor horseId={horseId} row={r} stableDefault={defaults[r.key] ?? null} onDone={() => setOpen(null)} />
            )}
          </div>
        );
      })}
      <div className="px-4 py-2.5 border-t border-ink-50 text-[12px] text-ink-500">
        Defaults for all horses: Horses → Care settings. Booking a visit in the calendar with “Due again” also sets the next date.
      </div>
    </section>
  );
}

function RowEditor({ horseId, row, stableDefault, onDone }: { horseId: string; row: CarePlanRow; stableDefault: number | null; onDone: () => void }) {
  const router = useRouter();
  // "default" | "none" | number (days)
  const [mode, setMode] = useState<"default" | "none" | number>(row.notNeeded ? "none" : row.intervalSource === "horse" && row.intervalDays ? row.intervalDays : "default");
  const [custom, setCustom] = useState("");
  const [manual, setManual] = useState(row.manual ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function save() {
    setErr(null);
    let interval: number | null = null;
    if (mode === "none") interval = 0;
    else if (typeof mode === "number") interval = mode;
    const w = Number(custom);
    if (custom.trim() && Number.isFinite(w) && w > 0) interval = Math.round(w * 7);
    start(async () => {
      const r = await saveHorseCareAction(horseId, row.key, interval, manual || null);
      if (!r.ok) { setErr(r.error); return; }
      onDone();
      router.refresh();
    });
  }

  const chip = (on: boolean) => `h-8 px-3 rounded-full text-[12.5px] font-semibold border ${on ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`;

  return (
    <div className="px-4 pb-3.5 pt-1 bg-ink-50/40 flex flex-col gap-3">
      <div>
        <div className="text-[11px] font-bold tracking-wider text-ink-400 mb-1.5">HOW OFTEN FOR THIS HORSE</div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => { setMode("default"); setCustom(""); }} className={chip(mode === "default")}>
            Stable default{stableDefault ? ` (${intervalLabel(stableDefault).replace("every ", "")})` : " (not set)"}
          </button>
          {INTERVAL_PRESETS.map(([l, d]) => (
            <button key={d} type="button" onClick={() => { setMode(d); setCustom(""); }} className={chip(mode === d)}>{l}</button>
          ))}
          <button type="button" onClick={() => { setMode("none"); setCustom(""); }} className={chip(mode === "none")}>Not needed</button>
        </div>
        <label className="flex items-center gap-2 mt-2 text-[12.5px] text-ink-600">
          or every
          <input value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="10"
            className="h-9 w-16 rounded-lg border border-ink-200 px-2 text-[14px] bg-white" />
          weeks
        </label>
      </div>
      <div>
        <div className="text-[11px] font-bold tracking-wider text-ink-400 mb-1.5">NEXT DATE (OPTIONAL)</div>
        <div className="flex items-center gap-2">
          <input type="date" value={manual} onChange={(e) => setManual(e.target.value)}
            className="h-10 rounded-xl border border-ink-200 px-3 text-[15px] bg-white" />
          {manual && <button type="button" onClick={() => setManual("")} className="text-[12.5px] text-ink-500">Automatic</button>}
        </div>
        <p className="text-[11.5px] text-ink-500 mt-1">Leave empty to count it automatically from the last visit.</p>
      </div>
      {err && <p className="text-[12.5px] text-alert-700">{err}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={save} className="h-10 px-4 rounded-xl bg-brand-700 text-white text-[14px] font-semibold disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
        <button type="button" onClick={onDone} className="h-10 px-4 rounded-xl text-[14px] font-semibold text-ink-600">Cancel</button>
      </div>
    </div>
  );
}
