"use client";

// Mobile Month v2 (2026-12-01): green header (same as the day agenda),
// 3 stats, a 6-week grid with coloured bars per item, tap a day → preview
// card with that day's items + "Open day". Swipe left/right = month.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { CalendarLesson } from "@/services/lessons";
import type { CalendarFarrierVisit } from "@/services/farrierVisits.pure";
import { VISIT_KIND_LABEL } from "@/services/farrierVisits.pure";
import type { CalendarPersonalEvent } from "@/services/calendarEvents.pure";
import type { AvailabilityBlock } from "@/services/availability.pure";

const TZ = "Europe/Vilnius";
const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const dayKey = (iso: string | Date) => keyFmt.format(typeof iso === "string" ? new Date(iso) : iso);
const hhmm = (iso: string) => timeFmt.format(new Date(iso));

type Kind = "pkg" | "paid" | "due" | "none" | "care" | "event" | "block";
const BAR: Record<Kind, string> = {
  pkg: "bg-brand-600", paid: "bg-brand-400", due: "bg-alert-500", none: "bg-ink-300",
  care: "bg-saddle-500", event: "bg-sky-500", block: "bg-rose-400",
};
type Item = { id: string; kind: Kind; t: string; title: string; sub: string };

function lessonKind(l: CalendarLesson): Kind {
  if (l.package_id) return "pkg";
  const price = Number(l.price) || 0, paid = Number(l.paid_amount) || 0;
  if (price <= 0) return paid > 0 ? "paid" : "none";
  return paid >= price - 0.001 ? "paid" : "due";
}

export function MonthMobile({
  lessons, farrierVisits, blocks, personalEvents,
  gridStartISO, monthIndex, monthLabel, basePath, prevDate, nextDate, todayKey,
}: {
  lessons: CalendarLesson[];
  farrierVisits: CalendarFarrierVisit[];
  blocks: AvailabilityBlock[];
  personalEvents: CalendarPersonalEvent[];
  gridStartISO: string;
  monthIndex: number;
  monthLabel: string;
  basePath: string;
  prevDate: string;
  nextDate: string;
  todayKey: string;
}) {
  const router = useRouter();
  const cells = useMemo(() => {
    const s = new Date(gridStartISO);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(s.getTime() + i * 86400000 + 12 * 3600000);
      const k = dayKey(d);
      return { k, day: Number(k.slice(8, 10)), inMonth: Number(k.slice(5, 7)) - 1 === monthIndex };
    });
  }, [gridStartISO, monthIndex]);

  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    const push = (k: string, it: Item) => { const a = m.get(k) ?? []; a.push(it); m.set(k, a); };
    for (const l of lessons) {
      if (l.status === "cancelled") continue;
      const k = lessonKind(l);
      push(dayKey(l.starts_at), {
        id: l.id, kind: k, t: hhmm(l.starts_at),
        title: l.client?.full_name ?? (l.lesson_type === "group" ? "Group lesson" : "Lesson"),
        sub: [l.horse?.name, k === "pkg" ? (l.package_position && l.package_total ? `${l.package_position}/${l.package_total}` : "package") : k === "due" ? `€${(Number(l.price) - (Number(l.paid_amount) || 0)).toFixed(0)} due` : k === "paid" ? "paid" : ""].filter(Boolean).join(" · "),
      });
    }
    for (const v of farrierVisits) push(dayKey(v.starts_at), { id: v.id, kind: "care", t: hhmm(v.starts_at), title: VISIT_KIND_LABEL[v.kind] ?? "Care", sub: v.horses.map((h) => h.name).join(", ") });
    for (const e of personalEvents) push(dayKey(e.starts_at), { id: e.id, kind: "event", t: e.all_day ? "All day" : hhmm(e.starts_at), title: e.title, sub: "Personal" });
    for (const b of blocks) push(dayKey(b.starts_at), { id: b.id, kind: "block", t: b.all_day ? "All day" : hhmm(b.starts_at), title: "Time off", sub: b.reason ?? "" });
    for (const a of Array.from(m.values())) a.sort((x, y) => (x.t === "All day" ? -1 : y.t === "All day" ? 1 : x.t.localeCompare(y.t)));
    return m;
  }, [lessons, farrierVisits, personalEvents, blocks]);

  const monthKeys = new Set(cells.filter((c) => c.inMonth).map((c) => c.k));
  let nLessons = 0, dueSum = 0, dueN = 0, nCare = 0;
  for (const l of lessons) {
    if (l.status === "cancelled" || !monthKeys.has(dayKey(l.starts_at))) continue;
    nLessons++;
    if (lessonKind(l) === "due") { dueN++; dueSum += Number(l.price) - (Number(l.paid_amount) || 0); }
  }
  for (const v of farrierVisits) if (monthKeys.has(dayKey(v.starts_at))) nCare++;

  const initialSel = monthKeys.has(todayKey) ? todayKey : cells.find((c) => c.inMonth)!.k;
  const [sel, setSel] = useState(initialSel);
  const selItems = byDay.get(sel) ?? [];
  const selLabel = new Date(`${sel}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null);
  // Day / Week / Open day are server pages — warm them for the picked day.
  useEffect(() => {
    try {
      router.prefetch(`${basePath}?view=day&date=${sel}`);
      router.prefetch(`${basePath}?view=day&date=${sel}&mtab=week`);
    } catch { /* best-effort */ }
  }, [router, basePath, sel]);
  const prevHref = `${basePath}?view=month&date=${prevDate}`;
  const nextHref = `${basePath}?view=month&date=${nextDate}`;
  useEffect(() => {
    try { router.prefetch(prevHref); router.prefetch(nextHref); } catch { /* best-effort */ }
  }, [router, prevHref, nextHref]);

  return (
    <div className="relative -mx-4 -mt-2 pb-24" style={{ touchAction: "pan-y" }}
      onTouchStart={(e) => setTouch({ x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const t = touch; setTouch(null); if (!t) return;
        const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) router.push(dx > 0 ? prevHref : nextHref);
      }}>
      <div className="bg-brand-700 text-white px-3.5 pt-3 pb-3 rounded-b-[22px]">
        <div className="flex items-center gap-2">
          <Link href={prevHref} aria-label="Previous month" className="w-8 h-8 rounded-lg border border-white/25 inline-flex items-center justify-center">‹</Link>
          <div className="flex-1 min-w-0 font-serif font-semibold text-[21px] truncate">{monthLabel}</div>
          <Link href={nextHref} aria-label="Next month" className="w-8 h-8 rounded-lg border border-white/25 inline-flex items-center justify-center">›</Link>
          <Link href={`${basePath}?view=month`} className="h-8 px-3 rounded-lg border border-white/25 text-[12.5px] font-semibold inline-flex items-center">Today</Link>
        </div>
        <div className="flex bg-white/10 rounded-[10px] p-[3px] mt-2.5">
          <Link href={`${basePath}?view=day&date=${sel}`} className="flex-1 h-7 rounded-lg text-[12.5px] font-semibold text-brand-100 inline-flex items-center justify-center">Day</Link>
          <Link href={`${basePath}?view=day&date=${sel}&mtab=week`} className="flex-1 h-7 rounded-lg text-[12.5px] font-semibold text-brand-100 inline-flex items-center justify-center">Week</Link>
          <span className="flex-1 h-7 rounded-lg text-[12.5px] font-semibold bg-white text-brand-700 inline-flex items-center justify-center">Month</span>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-2.5">
          <div className="rounded-xl bg-white/10 px-2.5 py-2"><div className="text-[18px] font-bold">{nLessons}</div><div className="text-[10.5px] text-brand-100">lessons</div></div>
          <div className="rounded-xl bg-white/10 px-2.5 py-2"><div className="text-[18px] font-bold">{dueN ? `€${dueSum.toFixed(0)}` : "€0"}</div><div className="text-[10.5px] text-brand-100">{dueN ? `unpaid · ${dueN}` : "unpaid"}</div></div>
          <div className="rounded-xl bg-white/10 px-2.5 py-2"><div className="text-[18px] font-bold">{nCare}</div><div className="text-[10.5px] text-brand-100">horse care</div></div>
        </div>
      </div>

      <div className="px-2.5 pt-3">
        <div className="grid grid-cols-7 mb-1">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <div key={i} className={`text-center text-[11px] font-bold ${i >= 5 ? "text-saddle-600" : "text-ink-400"}`}>{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((c) => {
            const items = byDay.get(c.k) ?? [];
            const on = c.k === sel, today = c.k === todayKey;
            return (
              <button key={c.k} type="button" onClick={() => setSel(c.k)}
                className={`h-[64px] rounded-xl px-1 pt-1 flex flex-col items-stretch gap-[3px] text-left border ${on ? "border-brand-700 bg-brand-50" : "border-transparent bg-white"} ${c.inMonth ? "" : "opacity-40"}`}>
                <span className={`self-center text-[12.5px] font-bold w-6 h-6 rounded-full inline-flex items-center justify-center ${today ? "bg-brand-700 text-white" : "text-ink-800"}`}>{c.day}</span>
                {items.slice(0, 3).map((it) => <span key={it.id} className={`h-[5px] rounded-full ${BAR[it.kind]}`} />)}
                {items.length > 3 && <span className="text-[9.5px] font-bold text-ink-500 text-center leading-none">+{items.length - 3}</span>}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 px-1 text-[10.5px] text-ink-500">
          <span className="inline-flex items-center gap-1"><i className="w-2.5 h-1.5 rounded-full bg-brand-600" />Package</span>
          <span className="inline-flex items-center gap-1"><i className="w-2.5 h-1.5 rounded-full bg-brand-400" />Paid</span>
          <span className="inline-flex items-center gap-1"><i className="w-2.5 h-1.5 rounded-full bg-alert-500" />Unpaid</span>
          <span className="inline-flex items-center gap-1"><i className="w-2.5 h-1.5 rounded-full bg-saddle-500" />Horse care</span>
          <span className="inline-flex items-center gap-1"><i className="w-2.5 h-1.5 rounded-full bg-sky-500" />Personal</span>
        </div>

        <div className="mt-3 bg-white rounded-2xl border border-ink-100 overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 bg-brand-50">
            <span className="text-[14px] font-bold text-ink-900">{selLabel}</span>
            <span className="text-[12px] text-ink-500">{selItems.length ? `${selItems.length} item${selItems.length === 1 ? "" : "s"}` : "free"}</span>
          </div>
          {selItems.slice(0, 6).map((it) => (
            <div key={it.id} className="flex items-center gap-2.5 px-3.5 py-2 border-t border-ink-50">
              <span className="font-mono text-[12.5px] font-semibold w-12 text-brand-700">{it.t}</span>
              <span className={`w-1 h-7 rounded ${BAR[it.kind]}`} />
              <span className="flex-1 min-w-0">
                <span className="block text-[13.5px] font-semibold text-ink-900 truncate">{it.title}</span>
                {it.sub && <span className="block text-[11.5px] text-ink-500 truncate">{it.sub}</span>}
              </span>
            </div>
          ))}
          {selItems.length > 6 && <div className="px-3.5 py-1.5 text-[12px] text-ink-500 border-t border-ink-50">+{selItems.length - 6} more</div>}
          <Link href={`${basePath}?view=day&date=${sel}`}
            className="flex items-center justify-center h-11 border-t border-ink-100 text-[14px] font-semibold text-brand-700">
            Open day ›
          </Link>
        </div>
      </div>
    </div>
  );
}
