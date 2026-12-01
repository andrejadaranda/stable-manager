"use client";

// Horses → Care settings: how often each care type is due for ALL horses
// (stable default). Individual horses can override it in their Care tab.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCareDefaultsAction } from "@/app/dashboard/horses/care-actions";
import { CARE_TYPES, INTERVAL_PRESETS, intervalLabel, type CareIntervals, type CareKey } from "@/lib/care/plan";

export function CareSettingsButton({ defaults }: { defaults: CareIntervals }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState<Record<CareKey, number | null>>(() =>
    Object.fromEntries(CARE_TYPES.map((t) => [t.key, defaults[t.key] ?? null])) as Record<CareKey, number | null>);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const empty = CARE_TYPES.every((t) => !defaults[t.key]);

  function save() {
    setErr(null);
    start(async () => {
      const r = await saveCareDefaultsAction(vals);
      if (!r.ok) { setErr(r.error); return; }
      setOpen(false);
      router.refresh();
    });
  }

  const chip = (on: boolean) => `h-8 px-2.5 rounded-full text-[12px] font-semibold border ${on ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="h-10 px-3.5 inline-flex items-center rounded-xl text-sm font-semibold text-white bg-white/10 hover:bg-white/20">
        Care settings
      </button>
      {open && (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Care settings">
          <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="absolute inset-0 bg-ink-900/40" />
          <div className="absolute inset-x-0 bottom-0 md:inset-auto md:left-1/2 md:top-16 md:-translate-x-1/2 md:w-[560px] bg-white rounded-t-[22px] md:rounded-2xl max-h-[92dvh] flex flex-col text-ink-900">
            <div className="px-4 pt-3 pb-2 border-b border-ink-100 flex items-center justify-between">
              <div>
                <div className="font-serif text-[20px] font-semibold">Care settings</div>
                <div className="text-[12px] text-ink-500">How often each care is due — for every horse. Change one horse in its Care tab.</div>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="h-9 px-3 rounded-full bg-ink-50 text-[13px] font-semibold text-ink-700">Close</button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-4">
              {empty && (
                <button type="button" onClick={() => setVals(Object.fromEntries(CARE_TYPES.map((t) => [t.key, t.suggestDays])) as Record<CareKey, number | null>)}
                  className="h-10 rounded-xl border-[1.5px] border-dashed border-brand-300 text-[13.5px] font-semibold text-brand-700">
                  Fill in common intervals (farrier 6 wk, deworming 3 mo, vaccine 1 yr, dentist 1 yr)
                </button>
              )}
              {CARE_TYPES.map((t) => (
                <div key={t.key}>
                  <div className="flex items-baseline justify-between">
                    <div className="text-[14.5px] font-semibold">{t.label}</div>
                    <div className="text-[12px] text-ink-500">{vals[t.key] ? intervalLabel(vals[t.key]) : "not tracked"}</div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {INTERVAL_PRESETS.map(([l, d]) => (
                      <button key={d} type="button" onClick={() => setVals((v) => ({ ...v, [t.key]: d }))} className={chip(vals[t.key] === d)}>{l}</button>
                    ))}
                    <button type="button" onClick={() => setVals((v) => ({ ...v, [t.key]: null }))} className={chip(!vals[t.key])}>Off</button>
                  </div>
                </div>
              ))}
              {err && <p className="text-[12.5px] text-alert-700">{err}</p>}
            </div>
            <div className="px-4 pt-2 pb-[max(16px,env(safe-area-inset-bottom))] border-t border-ink-100">
              <button type="button" disabled={busy} onClick={save} className="w-full h-12 rounded-2xl bg-brand-700 text-white text-[15px] font-semibold disabled:opacity-50">
                {busy ? "Saving…" : "Save for all horses"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
