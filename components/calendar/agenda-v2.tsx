"use client";

// Mobile calendar — "A v2" (2026-12-01). Green header with week strip,
// filters, a time-rail agenda that shows lessons, farrier/vet visits,
// personal events AND the free windows between them, plus a bottom sheet
// with one-tap actions (Done · SMS · Move · Repeat · Cancel).

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type TouchEvent as RTouchEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { fmtTime } from "@/lib/utils/dates";
import type { CalendarLesson } from "@/services/lessons";
import type { CalendarFarrierVisit } from "@/services/farrierVisits.pure";
import { VISIT_KIND_LABEL } from "@/services/farrierVisits.pure";
import type { CalendarPersonalEvent } from "@/services/calendarEvents.pure";
import type { PackageSummaryRow } from "@/services/packages";
import { setLessonStatusAction } from "@/app/dashboard/calendar/quick-actions";

type Filter = "all" | "lessons" | "unpaid" | "care" | "personal";
type Tone = "pkg" | "paid" | "due" | "grp" | "none" | "muted";

const DAY_START = 10 * 60; // free-window search range (local minutes)
const DAY_END = 19 * 60;
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

const TONE: Record<Tone, { chipBg: string; chipFg: string; dot: string; avBg: string; avFg: string }> = {
  pkg:   { chipBg: "bg-brand-50",   chipFg: "text-brand-700",  dot: "bg-brand-600",  avBg: "bg-brand-100",  avFg: "text-brand-700" },
  paid:  { chipBg: "bg-brand-50",   chipFg: "text-brand-700",  dot: "bg-brand-500",  avBg: "bg-brand-100",  avFg: "text-brand-700" },
  due:   { chipBg: "bg-alert-50",   chipFg: "text-alert-700",  dot: "bg-alert-600",  avBg: "bg-alert-100",  avFg: "text-alert-700" },
  grp:   { chipBg: "bg-saddle-50",  chipFg: "text-saddle-700", dot: "bg-saddle-500", avBg: "bg-saddle-100", avFg: "text-saddle-700" },
  none:  { chipBg: "bg-ink-100",    chipFg: "text-ink-600",    dot: "bg-ink-400",    avBg: "bg-ink-100",    avFg: "text-ink-600" },
  muted: { chipBg: "bg-ink-100",    chipFg: "text-ink-500",    dot: "bg-ink-300",    avBg: "bg-ink-100",    avFg: "text-ink-500" },
};

const eurLesson = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

function classify(l: CalendarLesson): { tone: Tone; chip: string; pay: string; last: boolean } {
  if (l.status === "cancelled") return { tone: "muted", chip: "Cancelled", pay: "Cancelled", last: false };
  if (l.package_id) {
    const pos = l.package_position, tot = l.package_total;
    const last = !!pos && !!tot && pos >= tot;
    return {
      tone: "pkg",
      chip: pos && tot ? `${pos}/${tot}${last ? " · last" : ""}` : "Package",
      pay: `${pos && tot ? `Package · lesson ${pos} of ${tot}` : "Package"}${l.package_lesson_value ? ` · worth €${eurLesson(l.package_lesson_value)}` : ""}`,
      last,
    };
  }
  if (l.lesson_type === "group") return { tone: "grp", chip: "Group", pay: "Group lesson", last: false };
  const price = Number(l.price) || 0;
  const paid = Number(l.paid_amount) || 0;
  if (price <= 0) return { tone: "none", chip: paid > 0 ? "Paid" : "No price", pay: paid > 0 ? `Paid €${paid.toFixed(0)}` : "No price set", last: false };
  if (paid >= price - 0.001) return { tone: "paid", chip: "Paid", pay: `Paid · €${price.toFixed(0)}`, last: false };
  return { tone: "due", chip: `€${(price - paid).toFixed(0)} due`, pay: `One-off · €${(price - paid).toFixed(0)} unpaid`, last: false };
}

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

type Row =
  | { kind: "lesson"; key: string; t: string; end: string; lesson: CalendarLesson; c: ReturnType<typeof classify> }
  | { kind: "care"; key: string; t: string; title: string; sub: string }
  | { kind: "event"; key: string; t: string; title: string; sub: string; event: CalendarPersonalEvent }
  | { kind: "free"; key: string; t: string; end: string; startMin: number }
  | { kind: "now"; key: string; t: string };

export function AgendaV2({
  days,
  weekKeys,
  todayKey,
  dayKey,
  onSelectDay,
  byDay,
  farrierByDay,
  eventsForDay,
  prevHref,
  nextHref,
  todayHref,
  monthHref,
  editable,
  clients,
  activePackagesByClient,
  onEditLesson,
  onEventClick,
  onCreateAt,
  onNewEvent,
  onBookNext,
  trading = false,
}: {
  days: Date[];
  weekKeys: string[];
  todayKey: string;
  dayKey: string;
  onSelectDay: (k: string) => void;
  byDay: Map<string, CalendarLesson[]>;
  farrierByDay: Map<string, CalendarFarrierVisit[]>;
  eventsForDay: (k: string) => CalendarPersonalEvent[];
  prevHref: string;
  nextHref: string;
  todayHref: string;
  monthHref: string;
  editable: boolean;
  clients: { id: string; full_name: string }[];
  activePackagesByClient: Record<string, PackageSummaryRow>;
  onEditLesson: (l: CalendarLesson) => void;
  onEventClick: (e: CalendarPersonalEvent) => void;
  onCreateAt: (startsLocal: string, endsLocal: string) => void;
  onNewEvent: () => void;
  onBookNext: (l: CalendarLesson) => void;
  trading?: boolean;
}) {
  const router = useRouter();
  const search = useSearchParams();
  const [tab, setTab] = useState<"day" | "week">(search?.get("mtab") === "week" ? "week" : "day");
  const wk = tab === "week" ? "&mtab=week" : "";
  const basePath = prevHref.split("?")[0];
  const shiftKey = (k: string, d: number) =>
    new Date(Date.parse(`${k}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10);

  // Swipe: right → earlier, left → later. On the green header it moves a
  // week; on the list it moves a day (Day tab) or a week (Week tab).
  const touchRef = useRef<{ x: number; y: number; header: boolean } | null>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const [nudge, setNudge] = useState(0);
  const weekUrl = (dir: -1 | 1) => `${dir < 0 ? prevHref : nextHref}${wk}`;
  const dayUrl = (dir: -1 | 1) => `${basePath}?view=day&date=${shiftKey(dayKey, dir)}`;
  function go(dir: -1 | 1, byWeek: boolean) {
    if (byWeek || tab === "week") { router.push(weekUrl(dir)); return; }
    const i = weekKeys.indexOf(dayKey);
    const j = i + dir;
    if (j >= 0 && j < weekKeys.length) onSelectDay(weekKeys[j]);
    else router.push(dayUrl(dir));
  }
  useEffect(() => {
    // Warm the router cache for the neighbours (full RSC payload).
    try {
      router.prefetch(weekUrl(-1));
      router.prefetch(weekUrl(1));
      router.prefetch(monthHref);
      if (dayKey === weekKeys[0]) router.prefetch(dayUrl(-1));
      if (dayKey === weekKeys[weekKeys.length - 1]) router.prefetch(dayUrl(1));
    } catch { /* prefetch is best-effort */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prevHref, nextHref, tab, dayKey]);
  const swipe = {
    onTouchStart: (e: RTouchEvent) => {
      const t = e.touches[0];
      touchRef.current = { x: t.clientX, y: t.clientY, header: !!headerRef.current?.contains(e.target as Node) };
    },
    onTouchMove: (e: RTouchEvent) => {
      const s0 = touchRef.current; if (!s0) return;
      const dx = e.touches[0].clientX - s0.x, dy = e.touches[0].clientY - s0.y;
      if (Math.abs(dx) > Math.abs(dy) * 1.3) setNudge(Math.max(-36, Math.min(36, dx / 3)));
    },
    onTouchEnd: (e: RTouchEvent) => {
      const s0 = touchRef.current; touchRef.current = null; setNudge(0);
      if (!s0) return;
      const dx = e.changedTouches[0].clientX - s0.x, dy = e.changedTouches[0].clientY - s0.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx > 0 ? -1 : 1, s0.header);
    },
    onTouchCancel: () => { touchRef.current = null; setNudge(0); },
  };
  const [filter, setFilter] = useState<Filter>("all");
  const [sheet, setSheet] = useState<CalendarLesson | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, startBusy] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  // "Now" only after mount — server render (UTC) must match the first client
  // render, so time-of-day dependent bits appear on the client only.
  const [nowT, setNowT] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setNowT(fmtTime(new Date().toISOString()));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  const dayIdx = Math.max(0, weekKeys.indexOf(dayKey));
  const monthLabel = days[dayIdx].toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const dayTitle = days[dayIdx].toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  // Package riders with no lesson this week — suggested for free windows.
  const notBooked = useMemo(() => {
    const bookedIds = new Set<string>();
    for (const k of weekKeys) for (const l of byDay.get(k) ?? []) if (l.client?.id && l.status !== "cancelled") bookedIds.add(l.client.id);
    const names = new Map(clients.map((c) => [c.id, c.full_name]));
    return Object.values(activePackagesByClient)
      .filter((p) => p.lessons_remaining > 0 && p.lessons_remaining < p.total_lessons && !bookedIds.has(p.client_id))
      .map((p) => ({ id: p.client_id, name: names.get(p.client_id) ?? "Client", left: p.lessons_remaining }));
  }, [weekKeys, byDay, clients, activePackagesByClient]);

  const buildRows = (key: string): { rows: Row[]; free: number; lessons: number } => {
    const lessons = (byDay.get(key) ?? []).slice().sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
    const care = farrierByDay.get(key) ?? [];
    const events = eventsForDay(key);
    const items: Row[] = [];
    if (filter === "all" || filter === "lessons" || filter === "unpaid") {
      for (const l of lessons) {
        const c = classify(l);
        if (filter === "unpaid" && c.tone !== "due") continue;
        items.push({ kind: "lesson", key: l.id, t: fmtTime(l.starts_at), end: fmtTime(l.ends_at), lesson: l, c });
      }
    }
    if (filter === "all" || filter === "care") {
      for (const v of care) {
        items.push({
          kind: "care", key: v.id, t: fmtTime(v.starts_at),
          title: VISIT_KIND_LABEL[v.kind] ?? "Care",
          sub: [v.farrier_name, v.horses.map((h) => h.name).join(", "), v.next_due_on ? `next ${v.next_due_on}` : ""].filter(Boolean).join(" · "),
        });
      }
    }
    if (filter === "all" || filter === "personal") {
      for (const e of events) {
        items.push({ kind: "event", key: e.id, t: e.all_day ? "All day" : fmtTime(e.starts_at), title: e.title, sub: e.source === "google" ? "Google" : "Personal", event: e });
      }
    }
    items.sort((a, b) => (a.t === "All day" ? -1 : b.t === "All day" ? 1 : toMin(a.t) - toMin(b.t)));

    // Free windows (lessons + care occupy time) — only on "All", today/future.
    const rows: Row[] = [];
    let free = 0;
    const showFree = filter === "all" && editable && key >= todayKey;
    let cursor = DAY_START;
    if (key === todayKey && nowT) {
      cursor = Math.max(cursor, Math.ceil(toMin(nowT) / 15) * 15);
    }
    const pushFree = (a: number, b: number) => {
      if (!showFree || b - a < 60) return;
      free++;
      rows.push({ kind: "free", key: `free-${a}`, t: fmtMin(a), end: fmtMin(b), startMin: a });
    };
    for (const it of items) {
      if (it.kind === "lesson" || it.kind === "care") {
        const st = toMin(it.t);
        if (it.kind === "lesson" && it.lesson.status === "cancelled") { rows.push(it); continue; }
        pushFree(cursor, Math.min(st, DAY_END));
        rows.push(it);
        cursor = Math.max(cursor, it.kind === "lesson" ? toMin(it.end) : st + 60);
      } else rows.push(it);
    }
    pushFree(cursor, DAY_END);
    if (key === todayKey && nowT) {
      const idx = rows.findIndex((r) => r.t !== "All day" && toMin(r.t) > toMin(nowT));
      const nowRow: Row = { kind: "now", key: "now", t: nowT };
      if (idx === -1) rows.push(nowRow); else rows.splice(idx, 0, nowRow);
    }
    return { rows, free, lessons: lessons.filter((l) => l.status !== "cancelled").length };
  };

  const day = buildRows(dayKey);

  const book = (key: string, startMin: number) => {
    const end = Math.min(startMin + 45, 23 * 60 + 59);
    onCreateAt(`${key}T${fmtMin(startMin)}`, `${key}T${fmtMin(end)}`);
  };

  const sel = sheet;
  const selC = sel ? classify(sel) : null;
  const selPhone = sel ? (sel.client?.phone || sel.client?.guardian_phone || "").replace(/\s+/g, "") : "";

  function closeSheet() { setSheet(null); setConfirmCancel(false); setErr(null); }
  function quickStatus(status: "completed" | "cancelled") {
    if (!sel) return;
    setErr(null);
    startBusy(async () => {
      const r = await setLessonStatusAction(sel.id, status);
      if (!r.ok) { setErr(r.error); return; }
      closeSheet();
      router.refresh();
    });
  }

  const FILTERS: [Filter, string][] = [["all", "All"], ["lessons", "Lessons"], ["unpaid", "Unpaid"], ["care", "Horse care"], ["personal", "Personal"]];

  return (
    <div className="relative -mx-4 -mt-2" {...swipe} style={{ touchAction: "pan-y" }}>
      {/* HEADER */}
      <div ref={headerRef} className="bg-brand-700 text-white px-3.5 pt-3 pb-2.5 rounded-b-[22px]"
        style={{ transform: nudge && touchRef.current?.header ? `translateX(${nudge}px)` : undefined, transition: "transform .2s" }}>
        <div className="flex items-center gap-2">
          <Link href={`${prevHref}${wk}`} aria-label="Previous week" className="w-8 h-8 rounded-lg border border-white/25 inline-flex items-center justify-center">‹</Link>
          <Link href={monthHref} className="flex-1 min-w-0 font-serif font-semibold text-[21px] truncate">{monthLabel}</Link>
          <Link href={`${nextHref}${wk}`} aria-label="Next week" className="w-8 h-8 rounded-lg border border-white/25 inline-flex items-center justify-center">›</Link>
          <Link href={`${todayHref}${wk}`} className="h-8 px-3 rounded-lg border border-white/25 text-[12.5px] font-semibold inline-flex items-center">Today</Link>
        </div>
        <div role="tablist" className="flex bg-white/10 rounded-[10px] p-[3px] mt-2.5">
          {(["day", "week"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`flex-1 h-7 rounded-lg text-[12.5px] font-semibold ${tab === k ? "bg-white text-brand-700" : "text-brand-100"}`}>
              {k === "day" ? "Day" : "Week"}
            </button>
          ))}
          <Link href={monthHref} role="tab" aria-selected={false} className="flex-1 h-7 rounded-lg text-[12.5px] font-semibold text-brand-100 inline-flex items-center justify-center">Month</Link>
        </div>
        <div className="grid grid-cols-7 gap-1 mt-2.5">
          {days.map((d, i) => {
            const k = weekKeys[i];
            const on = k === dayKey && tab === "day";
            const n = (byDay.get(k) ?? []).filter((l) => l.status !== "cancelled").length;
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => { onSelectDay(k); setTab("day"); }}
                className={`rounded-xl py-1.5 flex flex-col items-center gap-px ${on ? "bg-white" : k === todayKey ? "bg-white/15" : ""}`}>
                <span className={`text-[10.5px] font-semibold ${on ? "text-brand-500" : "text-brand-200"}`}>
                  {d.toLocaleDateString("en-GB", { weekday: "short" })}
                </span>
                <span className={`text-[16px] font-bold ${on ? "text-brand-700" : "text-white"}`}>{d.getDate()}</span>
                <span className={`text-[10px] font-bold ${on ? "text-brand-500" : "text-brand-200"}`}>{n || "·"}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* FILTERS */}
      <div className="flex gap-1.5 overflow-x-auto px-3.5 pt-3 pb-1">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
            className={`shrink-0 h-8 px-3 rounded-full text-[12px] font-semibold border ${filter === k ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`}>
            {label}
          </button>
        ))}
      </div>

      <div style={{ transform: nudge && !touchRef.current?.header ? `translateX(${nudge}px)` : undefined, transition: "transform .2s" }}>
      {tab === "day" ? (
        <div className="px-3.5 pb-28 min-h-[60vh]">
          <div className="text-[12.5px] text-ink-500 pt-2 pb-1">
            <strong className="text-ink-900">{dayTitle}</strong>
            {" · "}{day.lessons ? `${day.lessons} lesson${day.lessons === 1 ? "" : "s"}` : "no lessons"}
            {day.free ? ` · ${day.free} free window${day.free === 1 ? "" : "s"}` : ""}
          </div>

          {day.rows.length === 0 && (
            <div className="mt-3 rounded-2xl border-[1.5px] border-dashed border-brand-200 bg-brand-50/40 p-4 text-center">
              <div className="text-[14px] font-semibold text-brand-700">Nothing here</div>
              {notBooked.length > 0 && <div className="text-[12.5px] text-ink-500 mt-1">{notBooked.length} package rider{notBooked.length === 1 ? " hasn't" : "s haven't"} booked this week</div>}
              {editable && (
                <button type="button" onClick={() => book(dayKey, 11 * 60)} className="mt-2.5 h-9 px-4 rounded-full bg-brand-600 text-white text-[13px] font-semibold">+ Book a lesson</button>
              )}
            </div>
          )}

          {day.rows.map((r) => {
            if (r.kind === "now") {
              return (
                <div key={r.key} className="flex items-center gap-2 py-1.5 pl-[54px] text-[11px] font-bold text-alert-600">
                  <span className="flex-1 h-0.5 bg-alert-600" />NOW {r.t}
                </div>
              );
            }
            const dot =
              r.kind === "lesson" ? TONE[r.c.tone].dot :
              r.kind === "free" ? "bg-brand-200" :
              r.kind === "care" ? "bg-saddle-500" : "bg-sky-500";
            return (
              <div key={r.key} className="flex gap-2.5">
                <div className="w-[42px] shrink-0 pt-2.5 text-right font-mono text-[12.5px] font-semibold text-brand-700">{r.t}</div>
                <div className="w-2.5 shrink-0 flex flex-col items-center">
                  <span className="w-0.5 h-3 bg-ink-200" />
                  <span className={`w-2.5 h-2.5 rounded-full ${dot}`} />
                  <span className="w-0.5 flex-1 bg-ink-200" />
                </div>
                <div className="flex-1 min-w-0 py-1">
                  {r.kind === "lesson" && (() => {
                    const l = r.lesson;
                    const t = TONE[r.c.tone];
                    const who = l.client?.full_name ?? (l.lesson_type === "group" ? "Group lesson" : "—");
                    return (
                      <button type="button" onClick={() => editable && setSheet(l)}
                        className={`w-full text-left bg-white border border-ink-100 rounded-2xl px-3 py-2.5 ${l.status === "cancelled" ? "opacity-50" : l.status === "completed" ? "opacity-75" : ""}`}>
                        <span className="flex items-center gap-2.5">
                          <span className={`w-[34px] h-[34px] shrink-0 rounded-full inline-flex items-center justify-center text-[12px] font-bold ${t.avBg} ${t.avFg}`}>{initials(who)}</span>
                          <span className="flex-1 min-w-0">
                            <span className={`block text-[14.5px] font-semibold text-ink-900 truncate ${l.status === "cancelled" ? "line-through" : ""}`}>{who}</span>
                            <span className="block text-[12px] text-ink-500 truncate">
                              {r.t}–{r.end}{l.service?.name ? ` · ${l.service.name}` : ""}{l.status === "completed" ? " · done" : ""}
                            </span>
                          </span>
                          <span className={`shrink-0 text-[11px] font-bold px-2 py-1 rounded-full ${t.chipBg} ${t.chipFg}`}>{r.c.chip}</span>
                        </span>
                        <span className="flex gap-1.5 mt-2 flex-wrap">
                          <span className={`text-[11.5px] font-semibold px-2 py-0.5 rounded-lg ${l.horse ? "bg-ink-50 text-ink-700" : "bg-saddle-50 text-saddle-700"}`}>{l.horse?.name ?? "Horse not set"}</span>
                          {l.notes && <span className="text-[11.5px] px-2 py-0.5 rounded-lg bg-ink-50 text-ink-500 truncate max-w-[60%]">“{l.notes}”</span>}
                        </span>
                      </button>
                    );
                  })()}
                  {r.kind === "free" && (
                    <button type="button" onClick={() => book(dayKey, r.startMin)}
                      className="w-full text-left border-[1.5px] border-dashed border-brand-200 bg-brand-50/40 rounded-2xl px-3 py-2 flex items-center gap-2.5">
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-semibold text-brand-700">Free {r.t}–{r.end}</span>
                        {notBooked.length > 0 && (
                          <span className="block text-[11.5px] text-ink-500 truncate">
                            Not booked this week: {notBooked.slice(0, 2).map((n) => n.name.split(" ")[0]).join(", ")}{notBooked.length > 2 ? ` +${notBooked.length - 2}` : ""}
                          </span>
                        )}
                      </span>
                      <span className="text-[12.5px] font-bold text-brand-600">+ Book</span>
                    </button>
                  )}
                  {r.kind === "care" && (
                    <button type="button" disabled={!editable}
                      onClick={() => window.dispatchEvent(new CustomEvent("longrein:edit-care-visit", { detail: r.key }))}
                      className="w-full text-left rounded-2xl px-3 py-2 bg-saddle-50 border border-saddle-100 text-[13px] text-saddle-900">
                      <strong>{r.title}</strong>{r.sub ? ` · ${r.sub}` : ""}
                    </button>
                  )}
                  {r.kind === "event" && (
                    <button type="button" onClick={() => onEventClick(r.event)} className="w-full text-left rounded-2xl px-3 py-2 bg-sky-50 border border-sky-100 text-[13px] text-sky-900">
                      <strong>{r.title}</strong> · {r.sub}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* WEEK LIST */
        <div className="px-3.5 pb-28 pt-1 flex flex-col gap-2.5 min-h-[60vh]">
          {weekKeys.map((k, i) => {
            const ls = (byDay.get(k) ?? []).filter((l) => filter !== "unpaid" || classify(l).tone === "due")
              .slice().sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
            const care = filter === "all" || filter === "care" ? farrierByDay.get(k) ?? [] : [];
            return (
              <div key={k} className={`bg-white rounded-2xl border ${k === todayKey ? "border-brand-600" : "border-ink-100"} overflow-hidden`}>
                <button type="button" onClick={() => { onSelectDay(k); setTab("day"); }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 ${k === todayKey ? "bg-brand-700 text-white" : ls.length ? "bg-brand-50" : ""}`}>
                  <span className={`w-1.5 self-stretch rounded-full ${k === todayKey ? "bg-saddle-400" : ls.length ? "bg-brand-600" : "bg-ink-200"}`} />
                  <span className="flex-1 min-w-0 text-left flex items-baseline gap-2">
                    <span className={`text-[12px] font-bold uppercase tracking-wider ${k === todayKey ? "text-saddle-300" : "text-saddle-600"}`}>
                      {days[i].toLocaleDateString("en-GB", { weekday: "long" })}
                    </span>
                    <span className={`text-[15px] font-bold ${k === todayKey ? "text-white" : "text-ink-900"}`}>
                      {days[i].toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                    </span>
                    {k === todayKey && <span className="text-[10.5px] font-bold bg-white/15 rounded-full px-2 py-0.5">TODAY</span>}
                  </span>
                  <span className={`text-[12px] font-semibold ${k === todayKey ? "text-brand-100" : "text-ink-500"}`}>
                    {ls.length ? `${ls.length} lesson${ls.length === 1 ? "" : "s"} ›` : "free ›"}
                  </span>
                </button>
                {(filter === "all" || filter === "lessons" || filter === "unpaid") && ls.map((l) => {
                  const c = classify(l);
                  return (
                    <button key={l.id} type="button" onClick={() => editable && setSheet(l)} className={`w-full flex items-center gap-2.5 px-3.5 py-2 border-t border-ink-50 text-left ${l.status === "cancelled" ? "opacity-50" : ""}`}>
                      <span className="font-mono text-[12.5px] font-semibold w-11 text-brand-700">{fmtTime(l.starts_at)}</span>
                      <span className={`w-1 h-7 rounded ${TONE[c.tone].dot}`} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] font-semibold text-ink-900 truncate">{l.client?.full_name ?? "Group lesson"}</span>
                        <span className="block text-[11.5px] text-ink-500 truncate">{l.horse?.name ?? "Horse not set"}</span>
                      </span>
                      <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${TONE[c.tone].chipBg} ${TONE[c.tone].chipFg}`}>{c.chip}</span>
                    </button>
                  );
                })}
                {care.map((v) => (
                  <div key={v.id} className="px-3.5 py-2 border-t border-ink-50 text-[12.5px] text-saddle-800">
                    <span className="font-mono font-semibold mr-2">{fmtTime(v.starts_at)}</span>{VISIT_KIND_LABEL[v.kind] ?? "Care"} · {v.horses.map((h) => h.name).join(", ")}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      </div>

      {/* FAB + menu */}
      {editable && (
        <>
          {fabOpen && (
            <div className="fixed inset-0 z-40" onClick={() => setFabOpen(false)}>
              <div className="absolute right-4 bottom-[96px] flex flex-col items-end gap-2" onClick={(e) => e.stopPropagation()}>
                {[
                  { label: "Lesson", run: () => book(dayKey, dayKey === todayKey && nowT ? Math.max(DAY_START, Math.ceil(toMin(nowT) / 15) * 15) : 11 * 60) },
                  { label: "Horse care (farrier, vet, dentist…)", run: () => window.dispatchEvent(new Event("longrein:new-care-visit")) },
                  { label: "Personal event", run: () => onNewEvent() },
                  { label: "Time off / block", run: () => window.dispatchEvent(new Event("longrein:block-time")) },
                  ...(trading ? [{ label: "Horse viewing trip", run: () => router.push("/dashboard/trading?new=trip") }] : []),
                ].map((o) => (
                  <button key={o.label} type="button" onClick={() => { setFabOpen(false); o.run(); }}
                    className="h-11 px-4 rounded-full bg-white shadow-lift border border-ink-100 text-[14px] font-semibold text-brand-700">
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button type="button" aria-label="Add" aria-expanded={fabOpen} onClick={() => setFabOpen((v) => !v)}
            className="fixed right-4 bottom-6 z-30 w-[58px] h-[58px] rounded-[18px] bg-brand-600 text-white inline-flex items-center justify-center shadow-lift">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden
              style={{ transform: fabOpen ? "rotate(45deg)" : "none", transition: "transform .15s" }}><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </>
      )}

      {/* LESSON SHEET */}
      {sel && selC && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Lesson">
          <button type="button" aria-label="Close" onClick={closeSheet} className="absolute inset-0 bg-ink-900/40" />
          <div className="absolute left-0 right-0 bottom-0 bg-white rounded-t-[22px] px-4 pt-2.5 pb-6 max-h-[88vh] overflow-y-auto">
            <div className="w-10 h-1 rounded bg-ink-200 mx-auto mb-3" />
            <div className="flex gap-3 items-center">
              <span className={`w-12 h-12 shrink-0 rounded-full inline-flex items-center justify-center font-bold ${TONE[selC.tone].avBg} ${TONE[selC.tone].avFg}`}>
                {initials(sel.client?.full_name ?? "Group")}
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-serif text-[20px] font-semibold text-ink-900 truncate">{sel.client?.full_name ?? "Group lesson"}</div>
                <div className="text-[12.5px] text-ink-500">
                  {new Date(sel.starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · {fmtTime(sel.starts_at)}–{fmtTime(sel.ends_at)} · {sel.horse?.name ?? "Horse not set"}
                </div>
              </div>
            </div>

            <div className={`mt-3 px-3 py-2.5 rounded-2xl flex items-center justify-between gap-3 ${TONE[selC.tone].chipBg}`}>
              <span className={`text-[13px] font-semibold ${TONE[selC.tone].chipFg}`}>{selC.pay}</span>
              {selC.last && sel.client && (
                <Link href={`/dashboard/clients/${sel.client.id}#packages`} className={`text-[12px] font-bold ${TONE[selC.tone].chipFg}`}>Offer renewal ›</Link>
              )}
              {selC.tone === "due" && (
                <button type="button" onClick={() => { const l = sel; closeSheet(); onEditLesson(l); }} className="text-[12px] font-bold text-alert-700">Mark paid ›</button>
              )}
            </div>

            {err && <p role="alert" className="mt-2 text-[12.5px] text-alert-700 bg-alert-50 rounded-xl px-3 py-2">{err}</p>}

            <div className="grid grid-cols-4 gap-2 mt-3">
              <button type="button" disabled={busy || sel.status === "completed"} onClick={() => quickStatus("completed")}
                className="h-16 rounded-2xl bg-brand-600 text-white text-[11.5px] font-semibold flex flex-col items-center justify-center gap-1 disabled:opacity-50">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
                {sel.status === "completed" ? "Done ✓" : "Done"}
              </button>
              {selPhone ? (
                <a href={`sms:${selPhone}`} className="h-16 rounded-2xl bg-ink-50 text-brand-700 text-[11.5px] font-semibold flex flex-col items-center justify-center gap-1">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>SMS
                </a>
              ) : (
                <span className="h-16 rounded-2xl bg-ink-50 text-ink-400 text-[11.5px] font-semibold flex flex-col items-center justify-center gap-1">No phone</span>
              )}
              <button type="button" onClick={() => { const l = sel; closeSheet(); onEditLesson(l); }}
                className="h-16 rounded-2xl bg-ink-50 text-brand-700 text-[11.5px] font-semibold flex flex-col items-center justify-center gap-1">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>Move
              </button>
              <button type="button" disabled={busy} onClick={() => { const l = sel; closeSheet(); onBookNext(l); }}
                className="h-16 rounded-2xl bg-ink-50 text-brand-700 text-[11px] leading-tight font-semibold flex flex-col items-center justify-center gap-1 disabled:opacity-50 px-1 text-center">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M12 5v14M5 12h14" /></svg>Book next
              </button>
            </div>

            <div className="mt-3 border border-ink-100 rounded-2xl">
              {sel.notes && <div className="px-3 py-2.5 text-[13px] text-ink-700 border-b border-ink-50">“{sel.notes}”</div>}
              {sel.client && (
                <Link href={`/dashboard/clients/${sel.client.id}`} className="flex justify-between px-3 py-2.5 text-[13.5px]">
                  <span className="text-ink-500">Client profile</span><strong className="text-ink-900">Open ›</strong>
                </Link>
              )}
            </div>

            <div className="flex gap-2 mt-3">
              <button type="button" onClick={() => { const l = sel; closeSheet(); onEditLesson(l); }}
                className="flex-1 h-11 rounded-2xl border border-ink-200 bg-white text-[13.5px] font-semibold text-brand-700">Edit details</button>
              {sel.status !== "cancelled" && (
                confirmCancel ? (
                  <button type="button" disabled={busy} onClick={() => quickStatus("cancelled")} className="h-11 px-4 rounded-2xl bg-alert-600 text-white text-[13.5px] font-semibold">Confirm cancel</button>
                ) : (
                  <button type="button" onClick={() => setConfirmCancel(true)} className="h-11 px-4 rounded-2xl bg-alert-50 text-alert-700 text-[13.5px] font-semibold">Cancel lesson</button>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
