"use client";

// Calendar shell — top-level orchestrator for the schedule view.
//
// Replaces the old card-per-day grid (which read like a to-do list) with a
// real time-grid calendar:
//   * Desktop ≥ md: WeekGrid (7-column time grid) or DayGrid (single column).
//   * Mobile <  md: DayAgenda (pill picker + chronological list).
//
// State that lives here (not in the URL):
//   * `view`     — "week" | "day"   (desktop toggle)
//   * `dayKey`   — selected day for day view / mobile (YYYY-MM-DD)
//   * `slot`     — pending click-to-create payload (start/end in local time)
//   * `selected` — the lesson currently being edited
//
// Week boundaries (?date=…) stay in the URL so a shared link reproduces
// the same week. Day selection stays client-side so toggling between
// views is instant and doesn't trigger server round trips.

import { useMemo, useState, useTransition, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addDays, fmtISODate, fmtTime } from "@/lib/utils/dates";
import type { CalendarLesson } from "@/services/lessons";
import type { CalendarFarrierVisit } from "@/services/farrierVisits.pure";
import type { AvailabilityBlock } from "@/services/availability.pure";
import type { CalendarPersonalEvent, EventSegment } from "@/services/calendarEvents.pure";
import { segmentEvent } from "@/services/calendarEvents.pure";
import type { PackageSummaryRow } from "@/services/packages";
import type { ServiceRow } from "@/services/services";
import { CreateLessonForm } from "./create-lesson-form";
import { QuickAddBar } from "./quick-add-bar";
import { EditLessonDialog } from "./edit-lesson-dialog";
import { PersonalEventDialog } from "./personal-event-dialog";
import { WeekGrid } from "./week-grid";
import { DayGrid } from "./day-grid";
import { AgendaV2 } from "./agenda-v2";
import { LessonEditSheet } from "./lesson-edit-sheet";
import { LessonCreateSheet } from "./lesson-create-sheet";
import { rescheduleLessonAction } from "@/app/dashboard/calendar/reschedule-action";
import { HelpHint } from "@/components/ui";

type ClientOpt  = { id: string; full_name: string; default_lesson_price?: number | null };
type HorseOpt   = { id: string; name: string };
type TrainerOpt = { id: string; full_name: string | null; role: string };

export type ActivePackagesMap = Record<string, PackageSummaryRow>;

type Slot = { startsLocal: string; endsLocal: string };

export function CalendarShell({
  lessons,
  weekStart,
  basePath,
  clients = [],
  horses = [],
  trainers = [],
  services = [],
  arenas = [],
  activePackagesByClient = {},
  farrierVisits = [],
  blocks = [],
  personalEvents = [],
  googleConnected = false,
  editable = true,
  focusDay,
  trading = false,
}: {
  lessons: CalendarLesson[];
  weekStart: Date;
  /** YYYY-MM-DD — open straight on this day's Day view (deep links from a
   *  client's lesson log). Ignored when it isn't inside this week. */
  focusDay?: string;
  basePath: string;
  /** Personal + Google-imported events for the current user. Optional. */
  personalEvents?: CalendarPersonalEvent[];
  /** Whether the user has a Google account connected (controls the
   *  "Sync to Google" toggle in the event dialog). */
  googleConnected?: boolean;
  /** Farrier/vet care visits rendered as read-only colored chips in the
   *  grid (migration 66/67). Optional — omitted callers see no change. */
  farrierVisits?: CalendarFarrierVisit[];
  /** Block-out (time off) overlays rendered red in the grid. Optional. */
  blocks?: AvailabilityBlock[];
  /** Required when editable. Optional for read-only views. */
  clients?: ClientOpt[];
  horses?: HorseOpt[];
  trainers?: TrainerOpt[];
  /** Active services from the stable price list. */
  services?: ServiceRow[];
  /** Active arenas from migration 63 — feeds the per-lesson dropdown
   *  and the calendar filter chips. */
  arenas?: Array<{ id: string; name: string; color: string }>;
  /** {clientId -> active package} for the "Use package" toggle. */
  activePackagesByClient?: ActivePackagesMap;
  editable?: boolean;
  /** Private horse-trading shortcut in the mobile "+" menu. */
  trading?: boolean;
}) {
  const todayKey = fmtISODate(new Date());
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );
  const weekKeys = days.map(fmtISODate);

  // Default selected day: today if it falls in this week, else Monday.
  const focusInWeek = !!focusDay && weekKeys.includes(focusDay);
  const initialDayKey = focusInWeek
    ? (focusDay as string)
    : weekKeys.includes(todayKey) ? todayKey : weekKeys[0];

  const router = useRouter();

  // Mobile defaults to Day view so trainers in the arena see today
  // immediately instead of scanning a full week. Desktop keeps Week.
  // Uses matchMedia at mount; user can flip with the existing toggle.
  // Open on the WEEK view everywhere (incl. mobile) — Andrėja wants the
  // week first; the day view stays one tap away (tap a day) and the toggle
  // flips back any time.
  const [view, setView] = useState<"week" | "day">(focusInWeek ? "day" : "week");
  const [dayKey,  setDayKey]  = useState<string>(initialDayKey);
  const [slot,    setSlot]    = useState<Slot | null>(null);
  const [selected, setSelected] = useState<CalendarLesson | null>(null);
  const [quickEdit, setQuickEdit] = useState<CalendarLesson | null>(null);
  // Phones get the simple New-lesson sheet; "more options" falls back to the full form.
  const [fullCreate, setFullCreate] = useState(false);
  const [isPhone, setIsPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const f = () => setIsPhone(mq.matches);
    f();
    mq.addEventListener?.("change", f);
    return () => mq.removeEventListener?.("change", f);
  }, []);
  // "Book again" prefill for the create modal (client/horse/service/price from
  // an existing lesson; day + time are picked fresh).
  const [createPrefill, setCreatePrefill] = useState<
    { clientId?: string; horseId?: string; serviceId?: string; price?: number | null } | null
  >(null);

  // Personal / Google event dialog state. `eventSlot` opens a blank create
  // dialog seeded from a clicked time; `selectedEvent` opens edit (Longrein)
  // or view (Google).
  const [eventSlot, setEventSlot] = useState<Slot | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarPersonalEvent | null>(null);

  // Source filter — All / Longrein (lessons+farrier+blocks) / Personal /
  // Google. Lets the owner isolate "what does my partner have today".
  const [sourceFilter, setSourceFilter] = useState<"all" | "longrein" | "personal" | "google">("all");
  const showLongrein = sourceFilter === "all" || sourceFilter === "longrein";
  const showPersonal = sourceFilter === "all" || sourceFilter === "personal";
  const showGoogle = sourceFilter === "all" || sourceFilter === "google";

  function handleEventClick(ev: CalendarPersonalEvent) {
    if (!editable) return;
    setSelectedEvent(ev);
  }

  // Optimistic overrides: lessonId → new starts/ends. Cleared after
  // server reconciliation via router.refresh(). Server-truth re-arrives
  // through the lessons prop on the next render.
  const [optimistic, setOptimistic] = useState<Record<string, { starts_at: string; ends_at: string }>>({});
  const [, startTransition] = useTransition();
  const [dropError, setDropError] = useState<string | null>(null);

  // Read-only callers (clients in /dashboard/my-lessons) get a horse
  // preview navigation when they tap a lesson; staff get the editor.
  function handleLessonClick(l: CalendarLesson) {
    if (editable) {
      setSelected(l);
    } else if (l.horse?.id) {
      router.push(`/dashboard/my-horses/${l.horse.id}`);
    }
  }

  const prev = fmtISODate(addDays(weekStart, -7));
  const next = fmtISODate(addDays(weekStart,  7));

  // Range label — e.g. "Apr 28 – May 4, 2026".
  const rangeLabel = useMemo(() => {
    const a = days[0];
    const b = days[6];
    const sameMonth = a.getMonth() === b.getMonth();
    const fmtA = a.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const fmtB = sameMonth
      ? b.toLocaleDateString(undefined, { day: "numeric" })
      : b.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const year = b.getFullYear();
    return `${fmtA} – ${fmtB}, ${year}`;
  }, [days]);

  // Lessons grouped by local day key — each grid only re-buckets when
  // the lesson list (or optimistic overlay) actually changes. The
  // overlay shifts a lesson to its dragged position before the server
  // round-trip lands, so the card "sticks" where the user dropped it.
  const visibleLessons = useMemo(() => {
    if (Object.keys(optimistic).length === 0) return lessons;
    return lessons.map((l) => {
      const o = optimistic[l.id];
      if (!o) return l;
      return { ...l, starts_at: o.starts_at, ends_at: o.ends_at };
    });
  }, [lessons, optimistic]);

  // Sprint 5e: arena filter — null = all arenas, otherwise arena.id.
  const [arenaFilter, setArenaFilter] = useState<string | null>(null);

  const filteredByArena = useMemo(() => {
    if (!arenaFilter) return visibleLessons;
    return visibleLessons.filter((l) => {
      const aId = (l as typeof l & { arena_id?: string | null }).arena_id;
      return aId === arenaFilter;
    });
  }, [visibleLessons, arenaFilter]);

  const byDay = useMemo(() => {
    const m = new Map<string, CalendarLesson[]>();
    for (const l of filteredByArena) {
      const k = fmtISODate(new Date(l.starts_at));
      const arr = m.get(k) ?? [];
      arr.push(l);
      m.set(k, arr);
    }
    return m;
  }, [filteredByArena]);

  // Farrier/vet visits grouped by local day key — read-only chips, so no
  // optimistic overlay or arena filtering applies.
  const farrierByDay = useMemo(() => {
    const m = new Map<string, CalendarFarrierVisit[]>();
    for (const v of farrierVisits) {
      const k = fmtISODate(new Date(v.starts_at));
      const arr = m.get(k) ?? [];
      arr.push(v);
      m.set(k, arr);
    }
    return m;
  }, [farrierVisits]);

  // Block-out (time off) grouped by local day key — an all-day block can
  // span multiple days, so each covered day gets the block.
  const blocksByDay = useMemo(() => {
    const m = new Map<string, AvailabilityBlock[]>();
    const add = (k: string, b: AvailabilityBlock) => {
      const arr = m.get(k) ?? [];
      arr.push(b);
      m.set(k, arr);
    };
    for (const b of blocks) {
      // An all-day block covers exactly the date it was created for — pin it
      // to the start day only (the stored 23:59 end can otherwise bleed into
      // the next day once converted to local time). Time ranges span their
      // actual local days.
      if (b.all_day) {
        add(fmtISODate(new Date(b.starts_at)), b);
        continue;
      }
      const start = new Date(b.starts_at);
      const end = new Date(b.ends_at);
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
      while (d <= last) {
        add(fmtISODate(d), b);
        d.setDate(d.getDate() + 1);
      }
    }
    return m;
  }, [blocks]);

  // Personal + Google events, filtered by source and split into per-day
  // segments (an overnight shift 22:00→06:00 yields a segment on each day).
  const filteredEvents = useMemo(() => {
    return personalEvents.filter((ev) =>
      ev.source === "google" ? showGoogle : showPersonal,
    );
  }, [personalEvents, showGoogle, showPersonal]);

  const eventsByDay = useMemo(() => {
    const m = new Map<string, EventSegment[]>();
    for (const ev of filteredEvents) {
      for (const seg of segmentEvent(ev)) {
        const arr = m.get(seg.dayKey) ?? [];
        arr.push(seg);
        m.set(seg.dayKey, arr);
      }
    }
    return m;
  }, [filteredEvents]);

  // Full events (not segments) that touch a given day — for the mobile
  // agenda, which renders whole-event cards rather than positioned bands.
  const eventsForDay = (key: string): CalendarPersonalEvent[] => {
    const segs = eventsByDay.get(key) ?? [];
    const seen = new Set<string>();
    const out: CalendarPersonalEvent[] = [];
    for (const s of segs) {
      if (seen.has(s.event.id)) continue;
      seen.add(s.event.id);
      out.push(s.event);
    }
    return out.sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
  };

  // Empty maps when a source is filtered out (keeps grids simple).
  const EMPTY_LESSONS = useMemo(() => new Map<string, CalendarLesson[]>(), []);
  const EMPTY_FARRIER = useMemo(() => new Map<string, CalendarFarrierVisit[]>(), []);
  const EMPTY_BLOCKS = useMemo(() => new Map<string, AvailabilityBlock[]>(), []);

  // Schedule conflicts — a lesson overlapping a personal/Google event means
  // someone is double-booked (classic case: a lesson booked during a
  // partner's night shift). We surface it; we never auto-move anything.
  const conflicts = useMemo(() => {
    const out: { lesson: CalendarLesson; event: CalendarPersonalEvent }[] = [];
    if (!showLongrein) return out;
    for (const l of visibleLessons) {
      if (l.status === "cancelled") continue;
      const ls = +new Date(l.starts_at);
      const le = +new Date(l.ends_at);
      for (const ev of personalEvents) {
        const es = +new Date(ev.starts_at);
        const ee = +new Date(ev.ends_at);
        if (ls < ee && es < le) out.push({ lesson: l, event: ev });
      }
    }
    return out;
  }, [visibleLessons, personalEvents, showLongrein]);

  /** Drag-and-drop reschedule. The week grid passes a snapped local
   *  start string ("YYYY-MM-DDTHH:mm"); we preserve duration and submit. */
  function handleLessonDrop(lessonId: string, newStartLocal: string) {
    const lesson = lessons.find((l) => l.id === lessonId);
    if (!lesson) return;
    const original = new Date(lesson.starts_at);
    const originalEnd = new Date(lesson.ends_at);
    const durMs = originalEnd.getTime() - original.getTime();
    const newStart = parseLocal(newStartLocal);
    const newEnd   = new Date(newStart.getTime() + durMs);

    // Optimistic flip
    setDropError(null);
    setOptimistic((prev) => ({
      ...prev,
      [lessonId]: {
        starts_at: newStart.toISOString(),
        ends_at:   newEnd.toISOString(),
      },
    }));

    startTransition(async () => {
      const fd = new FormData();
      fd.set("lesson_id", lessonId);
      // Send absolute instants (ISO+Z), NOT a naive "YYYY-MM-DDTHH:mm" —
      // the service stores the string raw into a timestamptz, and a
      // zone-less string gets read as UTC on Vercel, shifting the lesson
      // by the Vilnius offset (2-3h). newStart was parsed in the browser's
      // local zone (Vilnius), so toISOString() is the correct instant.
      fd.set("starts_at", newStart.toISOString());
      fd.set("ends_at",   newEnd.toISOString());
      const res = await rescheduleLessonAction(fd);
      if (!res.ok) {
        setDropError(res.error);
        // Revert overlay so card snaps back
        setOptimistic((prev) => {
          const { [lessonId]: _, ...rest } = prev;
          return rest;
        });
        return;
      }
      router.refresh();
      // Clear after a tick so the refreshed lessons reach us first.
      setTimeout(() => {
        setOptimistic((prev) => {
          const { [lessonId]: _, ...rest } = prev;
          return rest;
        });
      }, 600);
    });
  }

  // Click on an empty grid cell — open the create form prefilled.
  function handleCreateAt(startsLocal: string, endsLocal: string) {
    if (!editable) return;
    setSlot({ startsLocal, endsLocal });
  }

  // Click a day header in week view — switch to that day's detail.
  function handleExpandDay(key: string) {
    setDayKey(key);
    setView("day");
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="hidden md:flex flex-col gap-5">
      <CalendarHero
        rangeLabel={rangeLabel}
        view={view}
        onViewChange={setView}
        prevHref={`${basePath}?date=${prev}`}
        nextHref={`${basePath}?date=${next}`}
        todayHref={`${basePath}?date=${todayKey}`}
        showCreate={editable}
        onCreate={() => {
          // Seed using the currently focused day. In week view that's the
          // dayKey default (today if visible, else Monday). In day view
          // it's whatever the user has selected.
          const seed = seedSlotForDay(dayKey);
          handleCreateAt(seed.startsLocal, seed.endsLocal);
        }}
      />

      {/* Quick add — type "Justė 16h" → lesson. The primary, TimeTree-simple
          way to book; the "+ New lesson" form above stays for full detail. */}
      {editable && (
        <QuickAddBar
          clients={clients.map((c) => ({ id: c.id, full_name: c.full_name }))}
          trainerId={trainers.length === 1 ? trainers[0].id : ""}
          arenaId={arenas[0]?.id ?? ""}
          dayKey={dayKey}
        />
      )}

      {/* Arena filter chips — only when stable has more than the default
          single arena. Owners on a single-arena yard never see noise. */}
      {arenas.length > 1 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setArenaFilter(null)}
            className={`h-8 px-3 rounded-full text-[12px] font-medium transition-colors ${
              arenaFilter === null
                ? "bg-brand-700 text-white shadow-sm"
                : "bg-white text-ink-700 hover:bg-ink-100/60 ring-1 ring-ink-200"
            }`}
          >
            All arenas
          </button>
          {arenas.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setArenaFilter(a.id)}
              className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                arenaFilter === a.id
                  ? "text-white shadow-sm"
                  : "bg-white text-ink-700 hover:bg-ink-100/60 ring-1 ring-ink-200"
              }`}
              style={
                arenaFilter === a.id
                  ? { background: a.color }
                  : undefined
              }
            >
              <span
                className="w-2.5 h-2.5 rounded-sm"
                style={{ background: a.color }}
              />
              {a.name}
            </button>
          ))}
        </div>
      )}

      {/* Source filter + quick "+ Event" — one unified calendar, toggle
          which layers show. "Personal"/"Google" isolate a partner's shifts
          etc. The "+ Event" button creates a personal event in 2 taps. */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex bg-surface-sunken rounded-full p-[3px]">
          {([
            ["all", "All"],
            ["longrein", "Longrein"],
            ["personal", "Personal"],
            ["google", "Google"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSourceFilter(key)}
              className={`inline-flex items-center px-3.5 py-[6px] rounded-full text-[13px] font-semibold transition-colors ${
                sourceFilter === key ? "bg-brand-700 text-white shadow-sm" : "text-ink-500 hover:text-ink-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {editable && (
          <button
            type="button"
            onClick={() => setEventSlot(seedSlotForDay(dayKey))}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[13px] font-medium bg-white text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50 transition-colors"
          >
            + Event
          </button>
        )}
      </div>

      </div>

      {/* Schedule-conflict warnings — lesson overlapping a personal/Google
          event. Informational only; the owner decides what to move. */}
      {conflicts.length > 0 && (
        <div role="alert" className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[13px] px-4 py-3 flex flex-col gap-1">
          <span className="font-semibold inline-flex items-center gap-1.5">⚠️ Schedule conflict{conflicts.length > 1 ? `s (${conflicts.length})` : ""}</span>
          {conflicts.slice(0, 4).map(({ lesson, event }, i) => (
            <span key={`${lesson.id}-${event.id}-${i}`} className="text-[12.5px] text-amber-800">
              Lesson {lessonConflictLabel(lesson)} overlaps “{event.title}”{event.source === "google" ? " (Google)" : ""}.
            </span>
          ))}
          {conflicts.length > 4 && <span className="text-[12px] text-amber-700">…and {conflicts.length - 4} more.</span>}
        </div>
      )}

      {/* Drag-error toast (banner) — clears on next successful reschedule */}
      {dropError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px] px-4 py-2.5 flex items-center justify-between gap-3"
        >
          <span>{dropError}</span>
          <button
            type="button"
            onClick={() => setDropError(null)}
            className="text-rose-600 hover:text-rose-800 text-xs"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Desktop views ----------------------------------------------- */}
      <div className="hidden md:block">
        {view === "week" ? (
          <WeekGrid
            days={days}
            weekKeys={weekKeys}
            todayKey={todayKey}
            byDay={showLongrein ? byDay : EMPTY_LESSONS}
            farrierByDay={showLongrein ? farrierByDay : EMPTY_FARRIER}
            blocksByDay={showLongrein ? blocksByDay : EMPTY_BLOCKS}
            eventsByDay={eventsByDay}
            onLessonClick={handleLessonClick}
            onEventClick={handleEventClick}
            onSlotClick={handleCreateAt}
            onDayHeaderClick={handleExpandDay}
            onLessonDrop={editable ? handleLessonDrop : undefined}
            editable={editable}
          />
        ) : (
          <DayGrid
            day={days[Math.max(0, weekKeys.indexOf(dayKey))] ?? days[0]}
            dayKey={dayKey}
            todayKey={todayKey}
            lessons={showLongrein ? (byDay.get(dayKey) ?? []) : []}
            farrierVisits={showLongrein ? (farrierByDay.get(dayKey) ?? []) : []}
            blocks={showLongrein ? (blocksByDay.get(dayKey) ?? []) : []}
            eventSegments={eventsByDay.get(dayKey) ?? []}
            onLessonClick={handleLessonClick}
            onEventClick={handleEventClick}
            onSlotClick={handleCreateAt}
            onLessonDrop={editable ? handleLessonDrop : undefined}
            onBack={() => setView("week")}
            dayPicker={
              <DayPickerPills
                days={days}
                weekKeys={weekKeys}
                todayKey={todayKey}
                selectedKey={dayKey}
                onSelect={setDayKey}
              />
            }
            editable={editable}
          />
        )}
      </div>

      {/* Mobile view — agenda v2 -------------------------------------- */}
      <div className="md:hidden">
        <AgendaV2
          days={days}
          weekKeys={weekKeys}
          todayKey={todayKey}
          dayKey={dayKey}
          onSelectDay={setDayKey}
          byDay={showLongrein ? byDay : EMPTY_LESSONS}
          farrierByDay={showLongrein ? farrierByDay : EMPTY_FARRIER}
          eventsForDay={eventsForDay}
          prevHref={`${basePath}?view=day&date=${prev}`}
          nextHref={`${basePath}?view=day&date=${next}`}
          todayHref={`${basePath}?view=day&date=${todayKey}`}
          monthHref={`${basePath}?view=month&date=${dayKey}`}
          editable={editable}
          clients={clients.map((c) => ({ id: c.id, full_name: c.full_name }))}
          activePackagesByClient={activePackagesByClient}
          onEditLesson={(l) => setQuickEdit(l)}
          onEventClick={handleEventClick}
          onCreateAt={handleCreateAt}
          onNewEvent={() => setEventSlot(seedSlotForDay(dayKey))}
          trading={trading}
          onBookNext={(l) => {
            if (!editable) return;
            // Same client/horse/service/price, same time one week later —
            // the create form opens prefilled so the time can be adjusted.
            const p2 = (n: number) => String(n).padStart(2, "0");
            const loc = (iso: string) => {
              const d = new Date(new Date(iso).getTime() + 7 * 86400000);
              return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
            };
            setCreatePrefill({
              clientId: l.client?.id ?? undefined,
              horseId: l.horse?.id ?? undefined,
              serviceId: l.service_id ?? undefined,
              price: l.package_id ? null : l.price,
            });
            setSlot({ startsLocal: loc(l.starts_at), endsLocal: loc(l.ends_at) });
          }}
        />
      </div>

      {quickEdit && (
        <LessonEditSheet
          key={quickEdit.id}
          lesson={quickEdit}
          services={services}
          horses={horses}
          activePackage={activePackagesByClient[quickEdit.client?.id ?? ""] ?? null}
          onClose={() => setQuickEdit(null)}
          onMore={() => { const l = quickEdit; setQuickEdit(null); setSelected(l); }}
        />
      )}

      {/* Create modal ------------------------------------------------ */}
      {slot && (
        isPhone && !fullCreate ? (
          <LessonCreateSheet
            clients={clients}
            horses={horses}
            trainers={trainers}
            services={services}
            arenas={arenas}
            activePackagesByClient={activePackagesByClient}
            initial={slot.startsLocal ? slot : undefined}
            prefill={createPrefill ?? undefined}
            onClose={() => { setSlot(null); setCreatePrefill(null); }}
            onFullForm={() => setFullCreate(true)}
          />
        ) : (
        <CreateLessonForm
          clients={clients}
          horses={horses}
          trainers={trainers}
          services={services}
          arenas={arenas}
          activePackagesByClient={activePackagesByClient}
          onClose={() => { setSlot(null); setCreatePrefill(null); setFullCreate(false); }}
          initial={slot.startsLocal ? slot : undefined}
          prefill={createPrefill ?? undefined}
        />
        )
      )}

      {/* Personal event create / edit / view dialog ------------------ */}
      {editable && eventSlot && (
        <PersonalEventDialog
          onClose={() => setEventSlot(null)}
          initial={eventSlot}
          googleConnected={googleConnected}
        />
      )}
      {editable && selectedEvent && (
        <PersonalEventDialog
          key={selectedEvent.id}
          onClose={() => setSelectedEvent(null)}
          event={selectedEvent}
          googleConnected={googleConnected}
        />
      )}

      {/* Edit modal -------------------------------------------------- */}
      {editable && selected && (
        <EditLessonDialog
          key={selected.id}
          lesson={selected}
          services={services}
          activePackage={activePackagesByClient[selected.client?.id ?? ""] ?? null}
          clients={clients}
          horses={horses}
          arenas={arenas}
          onClose={() => setSelected(null)}
          onBookAgain={(prefill) => {
            // Close edit, open a fresh create modal prefilled with this lesson's
            // client/horse/service/price — the owner picks the new day + time.
            setSelected(null);
            setCreatePrefill(prefill);
            setSlot(seedSlotForDay(dayKey));
          }}
        />
      )}
    </div>
  );
}

// =============================================================
// Hero
// =============================================================
function CalendarHero({
  rangeLabel,
  view,
  onViewChange,
  prevHref,
  nextHref,
  todayHref,
  onCreate,
  showCreate,
}: {
  rangeLabel: string;
  view: "week" | "day";
  onViewChange: (v: "week" | "day") => void;
  prevHref: string;
  nextHref: string;
  todayHref: string;
  onCreate: () => void;
  showCreate: boolean;
}) {
  return (
    <div className="flex items-end justify-between flex-wrap gap-4">
      <div className="flex flex-col gap-1.5 min-w-0">
        <h1 className="font-display text-3xl md:text-4xl text-navy-900 leading-none inline-flex items-center gap-2">
          Calendar
          <HelpHint
            title="How the calendar works"
            body={
              <>
                <p><strong>Click any empty slot</strong> → opens the booking form prefilled with that time.</p>
                <p><strong>Click a lesson card</strong> → opens edit dialog (status, price, package, welfare override).</p>
                <p><strong>Drag a lesson card</strong> → drops at the new time (15-min snap, paddock-green guide line shows where it lands). Conflicts (double-bookings, over-cap) show as a red banner above.</p>
                <p>The horse + trainer columns are physically protected at the database level — no double-booking is possible, ever.</p>
              </>
            }
          />
        </h1>
        <span className="text-sm text-ink-500 font-medium tabular-nums">
          {rangeLabel}
        </span>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {/* View toggle — desktop only. Mobile is always day-agenda. */}
        <div
          className="hidden md:inline-flex bg-white rounded-xl p-1 shadow-soft"
          role="group"
          aria-label="Calendar view"
        >
          <ToggleButton active={view === "week"} onClick={() => onViewChange("week")}>
            Week
          </ToggleButton>
          <ToggleButton active={view === "day"} onClick={() => onViewChange("day")}>
            Day
          </ToggleButton>
        </div>

        <div className="inline-flex items-center gap-1.5">
          <NavLink href={prevHref} ariaLabel="Previous week">←</NavLink>
          <NavLink href={todayHref}>Today</NavLink>
          <NavLink href={nextHref} ariaLabel="Next week">→</NavLink>
        </div>

        {showCreate && (
          <>
            <Link
              href="/dashboard/calendar/print"
              className="
                hidden md:inline-flex items-center justify-center gap-1.5
                h-10 px-3.5 rounded-xl text-sm font-medium
                bg-white text-ink-700 shadow-soft hover:shadow-lift
                transition-shadow
              "
              aria-label="Print this week's schedule"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z" />
              </svg>
              Print
            </Link>
            <button
              type="button"
              onClick={onCreate}
              className="
                inline-flex items-center justify-center gap-1.5
                h-10 px-4 rounded-xl text-sm font-medium
                bg-brand-600 text-white shadow-sm hover:bg-brand-700 active:bg-brand-800
                transition-colors
              "
            >
              + New lesson
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function ToggleButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  // h-9 inside an h-10 toggle group (1px padding each side): the outer
  // group reads as a single 40px control aligned with the CTA and nav,
  // while each pill is 36px — matches the bumped touch target ergonomics.
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        active
          ? "h-9 px-4 rounded-lg text-sm font-semibold bg-navy-900 text-white"
          : "h-9 px-4 rounded-lg text-sm font-medium text-ink-600 hover:text-navy-900"
      }
    >
      {children}
    </button>
  );
}

function NavLink({
  href,
  ariaLabel,
  children,
}: {
  href: string;
  ariaLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={ariaLabel}
      className="px-3.5 h-10 inline-flex items-center rounded-xl bg-white text-sm font-medium text-ink-700 hover:text-ink-900 shadow-soft hover:shadow-lift transition-shadow"
    >
      {children}
    </Link>
  );
}

// =============================================================
// Day picker pills (used inside DayGrid)
// =============================================================
function DayPickerPills({
  days,
  weekKeys,
  todayKey,
  selectedKey,
  onSelect,
}: {
  days: Date[];
  weekKeys: string[];
  todayKey: string;
  selectedKey: string;
  onSelect: (k: string) => void;
}) {
  return (
    <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1">
      {days.map((d, i) => {
        const k        = weekKeys[i];
        const isToday  = k === todayKey;
        const isActive = k === selectedKey;
        return (
          <button
            key={k}
            type="button"
            onClick={() => onSelect(k)}
            className={
              isActive
                ? "shrink-0 inline-flex flex-col items-center justify-center h-14 min-w-[48px] px-3 rounded-xl bg-navy-900 text-white"
                : isToday
                ? "shrink-0 inline-flex flex-col items-center justify-center h-14 min-w-[48px] px-3 rounded-xl bg-brand-50 text-brand-700 hover:bg-brand-100"
                : "shrink-0 inline-flex flex-col items-center justify-center h-14 min-w-[48px] px-3 rounded-xl bg-white text-ink-700 hover:text-navy-900 shadow-soft"
            }
          >
            <span className="text-[10px] uppercase tracking-[0.14em] font-medium opacity-80">
              {d.toLocaleDateString(undefined, { weekday: "short" })}
            </span>
            <span className="text-base font-semibold tabular-nums leading-none mt-1">
              {d.getDate()}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// =============================================================
// Helpers
// =============================================================
function seedSlotForDay(dayKey: string): Slot {
  // Returns a starts/ends pair in "YYYY-MM-DDTHH:mm" local format,
  // snapped to the next 15-minute mark from now if dayKey is today,
  // otherwise 09:00 on that day.
  const now = new Date();
  const todayKey = fmtISODate(now);
  const isToday = dayKey === todayKey;

  let d: Date;
  if (isToday) {
    d = new Date(now);
    d.setSeconds(0, 0);
    d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15);
  } else {
    const [y, m, day] = dayKey.split("-").map(Number);
    d = new Date(y, m - 1, day, 9, 0, 0, 0);
  }

  const startsLocal = toLocalInput(d);
  const ends = new Date(d);
  ends.setMinutes(ends.getMinutes() + 45);
  const endsLocal = toLocalInput(ends);
  return { startsLocal, endsLocal };
}

function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function lessonConflictLabel(l: CalendarLesson): string {
  const who = l.client?.full_name ?? l.horse?.name ?? "lesson";
  const day = new Date(l.starts_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/Vilnius" });
  return `${who} · ${day} ${fmtTime(l.starts_at)}–${fmtTime(l.ends_at)}`;
}

function parseLocal(local: string): Date {
  // Parses "YYYY-MM-DDTHH:mm" as a *local* time (not UTC). new Date(s)
  // would treat ISO with no zone as UTC in some engines, so we split.
  const [date, time] = local.split("T");
  const [y, m, d]    = date.split("-").map(Number);
  const [hh, mm]     = (time ?? "00:00").split(":").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0, 0);
}
