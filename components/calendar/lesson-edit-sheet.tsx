"use client";

// Mobile "Edit lesson" bottom sheet (2026-12-01). One screen, four blocks:
// When · Horse · Payment · Note. Everything else (group riders, history,
// credit, delete) lives behind "More options" → the full dialog.

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  updateLessonAction,
  markLessonPaidAction,
} from "@/app/dashboard/calendar/actions";
import type { CalendarLesson } from "@/services/lessons";
import type { PackageSummaryRow } from "@/services/packages";
import type { ServiceRow } from "@/services/services";

const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const TIMES: string[] = [];
for (let m = 7 * 60; m <= 21 * 60 + 45; m += 15) TIMES.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
const DURATIONS = [30, 45, 60, 90];

export function LessonEditSheet({
  lesson,
  services = [],
  horses = [],
  activePackage,
  onClose,
  onMore,
}: {
  lesson: CalendarLesson;
  services?: ServiceRow[];
  horses?: Array<{ id: string; name: string }>;
  activePackage?: PackageSummaryRow | null;
  onClose: () => void;
  onMore: () => void;
}) {
  const router = useRouter();
  const start0 = new Date(lesson.starts_at);
  const dur0 = Math.max(15, Math.round((+new Date(lesson.ends_at) - +start0) / 60000));

  const [date, setDate] = useState(localDate(start0));
  const [time, setTime] = useState(localTime(start0));
  const [dur, setDur] = useState(dur0);
  const [horseId, setHorseId] = useState(lesson.horse?.id ?? "");
  const onPkg0 = Boolean(lesson.package_id);
  const [onPkg, setOnPkg] = useState(onPkg0);
  const [price, setPrice] = useState(Number(lesson.price) > 0 ? String(Number(lesson.price)) : "");
  const [serviceId, setServiceId] = useState(lesson.service_id ?? "");
  const [notes, setNotes] = useState(lesson.notes ?? "");
  const [overReason, setOverReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [paidNow, setPaidNow] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const isGroup = lesson.lesson_type === "group";
  const timeOpts = useMemo(() => (TIMES.includes(time) ? TIMES : [...TIMES, time].sort()), [time]);
  const durOpts = DURATIONS.includes(dur) ? DURATIONS : [...DURATIONS, dur].sort((a, b) => a - b);
  const singleServices = services.filter((s) => s.active && (s.sessions_included ?? 1) <= 1).slice(0, 4);

  const paidAmt = Number(lesson.paid_amount) || 0;
  const priceNum = Number(price) || 0;
  const due = !onPkg && priceNum > 0 && paidAmt < priceNum - 0.001 && !paidNow;
  const canUsePkg = !onPkg && !!activePackage && activePackage.lessons_remaining > 0;

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  function save() {
    setErr(null);
    const startLocal = new Date(`${date}T${time}`);
    if (Number.isNaN(startLocal.getTime())) { setErr("Pick a date and time."); return; }
    const end = new Date(startLocal.getTime() + dur * 60000);
    const fd = new FormData();
    fd.set("lesson_id", lesson.id);
    fd.set("status", lesson.status);
    fd.set("starts_at", startLocal.toISOString());
    fd.set("ends_at", end.toISOString());
    fd.set("price", onPkg ? "0" : priceNum.toFixed(2));
    fd.set("notes", notes);
    fd.set("package_id", onPkg === onPkg0 ? "" : onPkg ? activePackage?.id ?? "" : "__none__");
    fd.set("service_id", serviceId === (lesson.service_id ?? "") ? "" : serviceId || "__none__");
    fd.set("arena_id", "");
    if (!isGroup) fd.set("horse_id", horseId === (lesson.horse?.id ?? "") ? "" : horseId || "__none__");
    if (overReason.trim()) fd.set("over_limit_reason", overReason.trim());
    start(async () => {
      const r = await updateLessonAction({ error: null, success: false }, fd);
      if (r.error) { setErr(r.error); return; }
      onClose();
      router.refresh();
    });
  }

  function markPaid(method: "cash" | "card" | "transfer") {
    setErr(null);
    start(async () => {
      // Price change must land first, otherwise "paid" settles the old price.
      if (priceNum !== Number(lesson.price)) {
        const fd0 = new FormData();
        fd0.set("lesson_id", lesson.id);
        fd0.set("status", lesson.status);
        fd0.set("starts_at", lesson.starts_at);
        fd0.set("ends_at", lesson.ends_at);
        fd0.set("price", priceNum.toFixed(2));
        fd0.set("notes", lesson.notes ?? "");
        fd0.set("service_id", serviceId === (lesson.service_id ?? "") ? "" : serviceId || "__none__");
        const r0 = await updateLessonAction({ error: null, success: false }, fd0);
        if (r0.error) { setErr(r0.error); return; }
      }
      const fd = new FormData();
      fd.set("lesson_id", lesson.id);
      fd.set("method", method);
      const r = await markLessonPaidAction({ error: null, success: false }, fd);
      if (r.error) { setErr(r.error); return; }
      setPaidNow(method);
      router.refresh();
    });
  }

  const chip = (on: boolean) =>
    `shrink-0 h-9 px-3.5 rounded-full text-[13px] font-semibold border ${on ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Edit lesson">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-ink-900/40" />
      <div className="absolute inset-x-0 bottom-0 bg-white rounded-t-[22px] max-h-[92dvh] flex flex-col">
        <div className="px-4 pt-2.5 pb-2 border-b border-ink-100">
          <div className="w-10 h-1 rounded bg-ink-200 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-serif text-[19px] font-semibold text-ink-900 truncate">{lesson.client?.full_name ?? "Group lesson"}</div>
              <div className="text-[12px] text-ink-500">Edit lesson</div>
            </div>
            <button type="button" onClick={onClose} className="h-9 px-3 rounded-full bg-ink-50 text-[13px] font-semibold text-ink-700">Close</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-4">
          {/* WHEN */}
          <section>
            <div className="text-[11px] font-bold tracking-wider text-ink-400 mb-1.5">WHEN</div>
            <div className="grid grid-cols-[1.4fr_1fr] gap-2">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                className="h-11 rounded-xl border border-ink-200 bg-white px-3 text-[15px]" />
              <select value={time} onChange={(e) => setTime(e.target.value)}
                className="h-11 rounded-xl border border-ink-200 bg-white px-3 text-[15px] font-mono">
                {timeOpts.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="flex gap-1.5 mt-2">
              {durOpts.map((m) => (
                <button key={m} type="button" onClick={() => setDur(m)} className={chip(dur === m)}>{m} min</button>
              ))}
            </div>
          </section>

          {/* HORSE */}
          {!isGroup && (
            <section>
              <div className="text-[11px] font-bold tracking-wider text-ink-400 mb-1.5">HORSE</div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4">
                {horses.map((h) => (
                  <button key={h.id} type="button" onClick={() => setHorseId(h.id)} className={chip(horseId === h.id)}>{h.name}</button>
                ))}
                <button type="button" onClick={() => setHorseId("")} className={chip(horseId === "")}>Not set</button>
              </div>
            </section>
          )}

          {/* PAYMENT */}
          <section>
            <div className="text-[11px] font-bold tracking-wider text-ink-400 mb-1.5">PAYMENT</div>
            {onPkg ? (
              <div className="rounded-2xl bg-brand-50 px-3 py-3 flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold text-brand-700">
                  {onPkg0 && lesson.package_position && lesson.package_total
                    ? `Package · lesson ${lesson.package_position} of ${lesson.package_total}`
                    : `Package · ${activePackage?.lessons_remaining ?? ""} left`}
                  {onPkg0 && lesson.package_lesson_value ? (
                    <span className="block text-[12px] font-medium text-brand-600 mt-0.5">
                      Worth €{Number.isInteger(lesson.package_lesson_value) ? lesson.package_lesson_value : lesson.package_lesson_value.toFixed(2)} (package price ÷ lessons)
                    </span>
                  ) : null}
                </span>
                <button type="button" onClick={() => setOnPkg(false)} className="text-[12.5px] font-semibold text-ink-500">Take off</button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {canUsePkg && (
                  <button type="button" onClick={() => setOnPkg(true)}
                    className="h-11 rounded-2xl border-[1.5px] border-dashed border-brand-300 text-[14px] font-semibold text-brand-700">
                    Use package · {activePackage!.lessons_remaining} left
                  </button>
                )}
                {singleServices.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto -mx-4 px-4">
                    {singleServices.map((s) => (
                      <button key={s.id} type="button"
                        onClick={() => { setServiceId(s.id); setPrice(String(Number(s.base_price))); }}
                        className={chip(serviceId === s.id)}>
                        {s.name} · €{Number(s.base_price).toFixed(0)}
                      </button>
                    ))}
                  </div>
                )}
                <label className="flex items-center gap-2 h-11 rounded-xl border border-ink-200 px-3">
                  <span className="text-[15px] text-ink-500">€</span>
                  <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(",", "."))}
                    placeholder="Price" className="flex-1 min-w-0 text-[15px] outline-none bg-transparent" />
                  {paidAmt > 0 && priceNum > 0 && paidAmt >= priceNum - 0.001 && <span className="text-[12px] font-bold text-brand-700">PAID</span>}
                </label>
                {due && (
                  <div>
                    <div className="text-[12px] text-ink-500 mb-1.5">Paid now? {paidAmt > 0 ? `(€${paidAmt.toFixed(0)} already paid)` : ""}</div>
                    <div className="grid grid-cols-3 gap-2">
                      {(["cash", "card", "transfer"] as const).map((m) => (
                        <button key={m} type="button" disabled={busy} onClick={() => markPaid(m)}
                          className="h-11 rounded-xl bg-brand-600 text-white text-[13.5px] font-semibold disabled:opacity-50 capitalize">{m}</button>
                      ))}
                    </div>
                  </div>
                )}
                {paidNow && <div className="text-[13px] font-semibold text-brand-700">✓ Marked paid ({paidNow})</div>}
              </div>
            )}
          </section>

          {/* NOTE */}
          <section>
            <div className="text-[11px] font-bold tracking-wider text-ink-400 mb-1.5">NOTE</div>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="e.g. worked on canter transitions"
              className="w-full rounded-xl border border-ink-200 px-3 py-2 text-[15px]" />
          </section>

          {err && (
            <div role="alert" className="rounded-xl bg-alert-50 text-alert-700 text-[13px] px-3 py-2">
              {err}
              {/limit/i.test(err) && (
                <input value={overReason} onChange={(e) => setOverReason(e.target.value)} placeholder="Reason to override (then Save again)"
                  className="mt-2 w-full h-10 rounded-lg border border-alert-200 bg-white px-2 text-[14px] text-ink-900" />
              )}
            </div>
          )}

          <button type="button" onClick={onMore} className="text-[13px] font-semibold text-ink-500 underline underline-offset-2 self-start">
            More options (riders, history, delete)
          </button>
        </div>

        <div className="px-4 pt-2 pb-[max(16px,env(safe-area-inset-bottom))] border-t border-ink-100">
          <button type="button" disabled={busy} onClick={save}
            className="w-full h-12 rounded-2xl bg-brand-700 text-white text-[15px] font-semibold disabled:opacity-50">
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
