"use client";

// Week grid — 7 columns × hour rail.
//
// Layout
//   * Single horizontal scroll on narrow viewports.
//   * Sticky day-header row stays visible while the body scrolls.
//   * Hour rail (left) shows each hour from HOUR_START..HOUR_END.
//   * Lessons are absolutely positioned inside their day column based on
//     their start minute and duration — durations crossing the hour line
//     just keep flowing through.
//
// Concurrent lessons
//   * If two lessons overlap they sit side-by-side, splitting the column
//     evenly. Up to MAX_VISIBLE columns; anything past that collapses
//     into a single "+N more" chip that opens the day detail.
//
// Click-to-create
//   * Clicking the body of a column — but not on a lesson — computes the
//     minute offset of the click and snaps to SNAP_MIN. The shell opens
//     the create form prefilled with that start and a 45-min default end.
//
// All sizes / colors are tokens (Tailwind + design system) so the grid
// stays consistent with the rest of the dashboard.

import { useMemo, useState } from "react";
import type { CalendarLesson, LessonPaymentStatus } from "@/services/lessons";
import type { CalendarFarrierVisit, CareVisitKind } from "@/services/farrierVisits.pure";
import { VISIT_KIND_COLOR, VISIT_KIND_LABEL } from "@/services/farrierVisits.pure";
import type { AvailabilityBlock } from "@/services/availability.pure";
import type { CalendarPersonalEvent, EventSegment } from "@/services/calendarEvents.pure";
import { eventHex } from "@/services/calendarEvents.pure";
import {
  HOUR_START,
  HOUR_END,
  HOUR_HEIGHT,
  SNAP_MIN,
  GRID_HEIGHT,
  buildLessonLayout,
  computeSlotFromOffset,
  STATUS_STYLE,
  STATUS_LABEL,
  lessonTitle,
} from "./grid-utils";
import { fmtTime } from "@/lib/utils/dates";

// Care-visit chip palette — static literal classes so Tailwind keeps them.
export const VISIT_CHIP_STYLE: Record<
  CareVisitKind,
  { bg: string; border: string; ink: string; meta: string }
> = {
  farrier: {
    bg: "bg-amber-50/90",
    border: "border border-amber-200",
    ink: "text-amber-900",
    meta: "text-amber-700",
  },
  vet: {
    bg: "bg-sky-50/90",
    border: "border border-sky-200",
    ink: "text-sky-900",
    meta: "text-sky-700",
  },
  dentist: {
    bg: "bg-violet-50/90",
    border: "border border-violet-200",
    ink: "text-violet-900",
    meta: "text-violet-700",
  },
  deworming: {
    bg: "bg-emerald-50/90",
    border: "border border-emerald-200",
    ink: "text-emerald-900",
    meta: "text-emerald-700",
  },
  vaccination: {
    bg: "bg-teal-50/90",
    border: "border border-teal-200",
    ink: "text-teal-900",
    meta: "text-teal-700",
  },
  physio: {
    bg: "bg-pink-50/90",
    border: "border border-pink-200",
    ink: "text-pink-900",
    meta: "text-pink-700",
  },
  other: {
    bg: "bg-slate-50/90",
    border: "border border-slate-200",
    ink: "text-slate-900",
    meta: "text-slate-700",
  },
};

/** Format a "YYYY-MM-DDTHH:mm" local string back into "HH:mm" for tooltip. */
function fmtLocalTime(local: string): string {
  return local.slice(11, 16);
}

export function WeekGrid({
  days,
  weekKeys,
  todayKey,
  byDay,
  farrierByDay,
  blocksByDay,
  eventsByDay,
  onLessonClick,
  onEventClick,
  onSlotClick,
  onDayHeaderClick,
  onLessonDrop,
  editable,
}: {
  days: Date[];
  weekKeys: string[];
  todayKey: string;
  byDay: Map<string, CalendarLesson[]>;
  /** Farrier/vet care visits per day — rendered as read-only colored
   *  chips behind the lesson cards. Optional. */
  farrierByDay?: Map<string, CalendarFarrierVisit[]>;
  /** Block-out (time off) per day — red overlays. Optional. */
  blocksByDay?: Map<string, AvailabilityBlock[]>;
  /** Personal + Google events per day, already split into per-day
   *  segments (overnight shifts appear on both days). Optional. */
  eventsByDay?: Map<string, EventSegment[]>;
  onLessonClick: (l: CalendarLesson) => void;
  onEventClick?: (ev: CalendarPersonalEvent) => void;
  onSlotClick: (startsLocal: string, endsLocal: string) => void;
  onDayHeaderClick: (key: string) => void;
  /** Drag-and-drop reschedule callback. Receives lesson + new local
   *  start string (snapped to 15-min). Optional — when omitted, drag
   *  is disabled (e.g. read-only client portal calendar). */
  onLessonDrop?: (lessonId: string, newStartLocal: string) => void;
  editable: boolean;
}) {
  // Pre-compute layout per day so render is cheap.
  const layouts = useMemo(() => {
    return weekKeys.map((k) => buildLessonLayout(byDay.get(k) ?? []));
  }, [weekKeys, byDay]);

  return (
    // Outer wrapper carries the rounded corner + shadow; inner scroller
    // absorbs horizontal overflow on narrow desktop widths so the grid
    // never gets squeezed. min-w on the grid keeps each day legible.
    <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
      <div className="overflow-x-auto">
        <div className="grid grid-cols-[56px_repeat(7,minmax(120px,1fr))] min-w-[880px]">
        {/* Header row -------------------------------------------------- */}
        <div className="border-b border-ink-100 bg-white" />
        {days.map((d, i) => {
          const k = weekKeys[i];
          const isToday = k === todayKey;
          return (
            <button
              key={k}
              type="button"
              onClick={() => onDayHeaderClick(k)}
              className={
                isToday
                  ? "border-b-2 border-brand-500 bg-brand-50/40 px-3 py-3 text-left hover:bg-brand-50"
                  : "border-b border-ink-100 bg-white px-3 py-3 text-left hover:bg-ink-100/40"
              }
              aria-label={`Open ${d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={
                    isToday
                      ? "text-[10px] uppercase tracking-[0.14em] font-semibold text-brand-700"
                      : "text-[10px] uppercase tracking-[0.14em] font-medium text-ink-500"
                  }
                >
                  {d.toLocaleDateString(undefined, { weekday: "short" })}
                </span>
                {isToday && (
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-brand-700">
                    Today
                  </span>
                )}
              </div>
              <div
                className={
                  isToday
                    ? "mt-0.5 text-2xl font-semibold tabular-nums leading-none text-brand-700"
                    : "mt-0.5 text-2xl font-semibold tabular-nums leading-none text-navy-900"
                }
              >
                {d.getDate()}
              </div>
            </button>
          );
        })}

        {/* Body — hour rail + 7 day columns -------------------------- */}
        <HourRail />
        {days.map((d, i) => {
          const k = weekKeys[i];
          const isToday = k === todayKey;
          const layout = layouts[i];
          return (
            <DayColumn
              key={k}
              day={d}
              isToday={isToday}
              layout={layout}
              farrierVisits={farrierByDay?.get(k) ?? []}
              blocks={blocksByDay?.get(k) ?? []}
              eventSegments={eventsByDay?.get(k) ?? []}
              onLessonClick={onLessonClick}
              onEventClick={onEventClick}
              onSlotClick={onSlotClick}
              onOverflowClick={() => onDayHeaderClick(k)}
              onLessonDrop={onLessonDrop}
              editable={editable}
            />
          );
        })}
        </div>
      </div>
    </div>
  );
}

// =============================================================
// Hour rail
// =============================================================
function HourRail() {
  const hours = [];
  for (let h = HOUR_START; h <= HOUR_END; h++) hours.push(h);
  return (
    <div className="relative" style={{ height: GRID_HEIGHT }}>
      {hours.map((h) => (
        <div
          key={h}
          className="absolute left-0 right-2 text-[10px] tabular-nums text-ink-500 font-semibold tracking-wide"
          style={{ top: (h - HOUR_START) * HOUR_HEIGHT - 6 }}
        >
          <span className="block text-right pr-1">{fmtHour(h)}</span>
        </div>
      ))}
    </div>
  );
}

function fmtHour(h: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:00`;
}

// =============================================================
// Day column — used by both Week (small) and Day (full) views
// =============================================================
export function DayColumn({
  day,
  isToday,
  layout,
  farrierVisits = [],
  blocks = [],
  eventSegments = [],
  onLessonClick,
  onEventClick,
  onSlotClick,
  onOverflowClick,
  onLessonDrop,
  editable,
  fullDetail = false,
}: {
  day: Date;
  isToday: boolean;
  layout: ReturnType<typeof buildLessonLayout>;
  /** Read-only farrier/vet chips for this day. Optional. */
  farrierVisits?: CalendarFarrierVisit[];
  /** Red block-out (time-off) overlays for this day. Optional. */
  blocks?: AvailabilityBlock[];
  /** Personal + Google event segments for this day (overnight-aware). */
  eventSegments?: EventSegment[];
  onLessonClick: (l: CalendarLesson) => void;
  onEventClick?: (ev: CalendarPersonalEvent) => void;
  onSlotClick: (startsLocal: string, endsLocal: string) => void;
  onOverflowClick?: () => void;
  onLessonDrop?: (lessonId: string, newStartLocal: string) => void;
  editable: boolean;
  fullDetail?: boolean;
}) {
  const dayKey = (() => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
  })();

  function handleColumnClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!editable) return;
    // Ignore clicks that bubbled from a lesson card or chip.
    const target = e.target as HTMLElement;
    if (target.closest("[data-lesson-card]") || target.closest("[data-overflow-chip]")) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const offsetY = e.clientY - rect.top;
    const slot = computeSlotFromOffset(offsetY, dayKey);
    onSlotClick(slot.startsLocal, slot.endsLocal);
  }

  // Drag-and-drop reschedule -----------------------------------------
  // We accept lesson cards being dropped anywhere inside the column.
  // dataTransfer carries: { lessonId, durationMin } so the drop handler
  // can preserve duration. preventDefault on dragOver enables the drop.
  // Live preview of where the card would drop. Shown as a snapped
  // ghost time chip so the user sees the new time before releasing —
  // matches Google Calendar / Outlook drag UX.
  const [dragHover, setDragHover] = useState<{ top: number; label: string } | null>(null);

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    if (!editable || !onLessonDrop) return;
    if (!e.dataTransfer.types.includes("application/x-longrein-lesson")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";

    const rect = e.currentTarget.getBoundingClientRect();
    const offsetY = e.clientY - rect.top;
    const slot = computeSlotFromOffset(offsetY, dayKey);
    // Translate the snapped local-time string back to a top-px so the
    // chip renders at the exact slot the drop will land in.
    const [h, m] = slot.startsLocal.slice(11, 16).split(":").map(Number);
    const minsFromGridStart = (h - HOUR_START) * 60 + m;
    const top = (minsFromGridStart / 60) * HOUR_HEIGHT;
    setDragHover({ top, label: fmtLocalTime(slot.startsLocal) });
  }

  function handleDragLeave() { setDragHover(null); }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    if (!editable || !onLessonDrop) return;
    const raw = e.dataTransfer.getData("application/x-longrein-lesson");
    if (!raw) return;
    e.preventDefault();
    setDragHover(null);
    let payload: { lessonId: string; offsetWithinCard?: number };
    try { payload = JSON.parse(raw); } catch { return; }

    const rect = e.currentTarget.getBoundingClientRect();
    // Anchor the drop to where the *top* of the card lands, not the
    // cursor — feels closer to Google Calendar. We subtract the offset
    // the user grabbed inside the card from the cursor's Y position.
    const dropY  = e.clientY - rect.top - (payload.offsetWithinCard ?? 0);
    const slot   = computeSlotFromOffset(dropY, dayKey);
    onLessonDrop(payload.lessonId, slot.startsLocal);
  }

  return (
    // role=presentation: the column itself isn't a "button" — its
    // clickability is a sighted-mouse affordance for fast scheduling.
    // Keyboard users get to "+ New lesson" in the hero (and on mobile
    // via the FAB), which routes through the same prefill path.
    <div
      role="presentation"
      className={
        isToday
          ? "relative border-l border-ink-100 bg-brand-50/30 cursor-pointer"
          : "relative border-l border-ink-100 bg-white hover:bg-ink-100/20 cursor-pointer"
      }
      style={{ height: GRID_HEIGHT }}
      onClick={editable ? handleColumnClick : undefined}
      onDragOver={editable && onLessonDrop ? handleDragOver : undefined}
      onDragLeave={editable && onLessonDrop ? handleDragLeave : undefined}
      onDrop={editable && onLessonDrop ? handleDrop : undefined}
    >
      {dragHover && (
        <div
          aria-hidden
          className="absolute left-0 right-0 z-20 pointer-events-none"
          style={{ top: dragHover.top }}
        >
          <div className="border-t-2 border-dashed border-brand-600" />
          <span className="absolute -top-3 left-1/2 -translate-x-1/2 inline-flex items-center px-2 py-0.5 rounded-md bg-brand-600 text-white text-[11px] font-semibold tabular-nums shadow-lift">
            {dragHover.label}
          </span>
        </div>
      )}
      {/* Hour separators ------------------------------------------- */}
      <HourSeparators />

      {/* Now-line — only on today's column ------------------------- */}
      {isToday && <NowLine />}

      {/* Block-out (time off) — red. All-day fills the column; a time
          range paints a red band at its slot. Read-only, behind cards. */}
      {blocks.map((b) => {
        if (b.all_day) {
          return (
            <div key={`block-${b.id}`} data-lesson-card
              className="absolute inset-x-[2px] top-0 bottom-0 rounded-lg bg-rose-100/55 border border-rose-200 pointer-events-none">
              <div className="px-2 py-1 text-[11px] font-semibold text-rose-700">Blocked{b.reason ? ` · ${b.reason}` : ""}</div>
            </div>
          );
        }
        const bs = new Date(b.starts_at);
        const be = new Date(b.ends_at);
        const startMin = (bs.getHours() - HOUR_START) * 60 + bs.getMinutes();
        const durMin = Math.max(15, (be.getTime() - bs.getTime()) / 60000);
        const top = Math.max(0, Math.min((startMin / 60) * HOUR_HEIGHT, GRID_HEIGHT - 22));
        const height = Math.max((durMin / 60) * HOUR_HEIGHT, 22);
        return (
          <div key={`block-${b.id}`} data-lesson-card
            title={`Blocked${b.reason ? ` — ${b.reason}` : ""}`}
            className="absolute left-[2px] right-[2px] rounded-lg bg-rose-100/70 border border-rose-200 border-l-[3px] border-l-rose-500 pointer-events-none overflow-hidden"
            style={{ top, height }}>
            <div className="px-2 py-1 text-[11px] font-semibold text-rose-700 leading-tight">
              {fmtTime(b.starts_at)} blocked{b.reason ? ` · ${b.reason}` : ""}
            </div>
          </div>
        );
      })}

      {/* Farrier/vet care-visit chips — read-only, rendered BEFORE the
          lesson cards so lessons paint on top when overlapping. The
          data-lesson-card attribute makes the column click handler
          ignore taps on a chip (no accidental create-form). ---------- */}
      {farrierVisits.map((v) => {
        const vs = new Date(v.starts_at);
        const ve = new Date(v.ends_at);
        const startMin = (vs.getHours() - HOUR_START) * 60 + vs.getMinutes();
        const durMin = Math.max(15, (ve.getTime() - vs.getTime()) / 60000);
        const rawTop = (startMin / 60) * HOUR_HEIGHT;
        const top = Math.max(0, Math.min(rawTop, GRID_HEIGHT - 22));
        const height = Math.max((durMin / 60) * HOUR_HEIGHT, 22);
        const chip = VISIT_CHIP_STYLE[v.kind] ?? VISIT_CHIP_STYLE.farrier;
        const stripeColor = VISIT_KIND_COLOR[v.kind] ?? VISIT_KIND_COLOR.farrier;
        const kindLabel = VISIT_KIND_LABEL[v.kind] ?? "Visit";
        const horseNames = v.horses.map((h) => h.name).join(", ");
        return (
          <div
            key={`care-${v.id}`}
            data-lesson-card
            title={`${kindLabel}${v.farrier_name ? ` — ${v.farrier_name}` : ""}${horseNames ? `: ${horseNames}` : ""}`}
            className={`absolute left-[2px] right-[2px] rounded-lg overflow-hidden ${chip.bg} ${chip.border} border-l-[3px]`}
            style={{ top, height, borderLeftColor: stripeColor }}
          >
            <div className={`h-full px-2 py-1.5 leading-tight ${fullDetail ? "" : "text-[11px]"}`}>
              <div className={`flex items-center gap-1 tabular-nums ${chip.ink}`}>
                <span className="font-semibold">{fmtTime(v.starts_at)}</span>
                <span className={chip.meta}>· {kindLabel}</span>
              </div>
              {height >= 30 && horseNames && (
                <div className={`mt-0.5 truncate font-medium ${chip.ink}`}>{horseNames}</div>
              )}
              {height >= 56 && v.farrier_name && (
                <div className={`mt-0.5 truncate ${chip.meta}`}>{v.farrier_name}</div>
              )}
            </div>
          </div>
        );
      })}

      {/* Personal + Google events — overnight-aware segments. Rendered
          before lessons so a stable lesson still paints on top when they
          overlap. Clickable → open the event dialog. --------------- */}
      {eventSegments.map((seg) => {
        const gridStartMin = HOUR_START * 60;
        const gridEndMin = HOUR_END * 60;
        const ev = seg.event;
        if (ev.all_day) {
          const hex = eventHex(ev);
          return (
            <button
              key={`ev-${ev.id}`}
              type="button"
              data-lesson-card
              onClick={(e) => { e.stopPropagation(); onEventClick?.(ev); }}
              title={ev.title}
              className="absolute inset-x-[2px] top-0 z-[5] rounded-lg overflow-hidden text-left"
              style={{ height: 20, background: `${hex}22`, borderLeft: `3px solid ${hex}` }}
            >
              <div className="px-2 text-[11px] font-semibold truncate" style={{ color: hex }}>
                {ev.title}
              </div>
            </button>
          );
        }
        const clampedStart = Math.max(seg.startMin, gridStartMin);
        const clampedEnd = Math.min(seg.endMin, gridEndMin);
        if (clampedEnd <= clampedStart) return null;
        const top = ((clampedStart - gridStartMin) / 60) * HOUR_HEIGHT;
        const height = Math.max(((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT, 20);
        const hex = eventHex(ev);
        const overnight = seg.continuesUp || seg.continuesDown;
        return (
          <button
            key={`ev-${ev.id}-${seg.dayKey}`}
            type="button"
            data-lesson-card
            onClick={(e) => { e.stopPropagation(); onEventClick?.(ev); }}
            title={`${ev.title} · ${fmtTime(ev.starts_at)}–${fmtTime(ev.ends_at)}${overnight ? " (overnight)" : ""}`}
            className="absolute left-[2px] right-[2px] z-[5] rounded-lg overflow-hidden text-left hover:shadow-soft transition-shadow"
            style={{ top, height, background: `${hex}1f`, borderLeft: `3px solid ${hex}` }}
          >
            <div className="h-full px-2 py-1 leading-tight">
              <div className="flex items-center gap-1 tabular-nums" style={{ color: hex }}>
                {overnight && <span aria-hidden>🌙</span>}
                <span className="font-semibold">{seg.continuesUp ? "00:00" : fmtTime(ev.starts_at)}</span>
              </div>
              {height >= 28 && (
                <div className="mt-0.5 truncate font-medium" style={{ color: hex }}>{ev.title}</div>
              )}
              {height >= 52 && ev.source === "google" && (
                <div className="mt-0.5 truncate text-[10px]" style={{ color: hex, opacity: 0.8 }}>
                  {ev.calendar_name ? `Google · ${ev.calendar_name}` : "Google"}
                </div>
              )}
            </div>
          </button>
        );
      })}

      {/* Lessons --------------------------------------------------- */}
      {layout.placed.map((p) => {
        const s = STATUS_STYLE[p.lesson.status];
        const widthPct = 100 / p.cols;
        const leftPct  = p.col * widthPct;
        const payment = p.lesson.payment_status;
        // Sprint 5e: arena color overrides the status stripe colour so
        // multi-arena yards can pick a lesson's arena at a glance.
        const arenaColor =
          (p.lesson as typeof p.lesson & { arena?: { color?: string } | null })
            .arena?.color ?? null;
        return (
          <button
            key={p.lesson.id}
            type="button"
            data-lesson-card
            draggable={editable && !!onLessonDrop}
            onDragStart={
              editable && onLessonDrop
                ? (e) => {
                    // Compute where in the card the user grabbed, so on
                    // drop we can anchor the new start to that offset.
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    const offsetWithinCard = e.clientY - rect.top;
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData(
                      "application/x-longrein-lesson",
                      JSON.stringify({ lessonId: p.lesson.id, offsetWithinCard }),
                    );
                  }
                : undefined
            }
            onClick={(e) => {
              e.stopPropagation();
              onLessonClick(p.lesson);
            }}
            aria-label={ariaLabelForLesson(p.lesson)}
            className={`absolute rounded-lg overflow-hidden text-left ${s.bg} ${s.border} ${s.dashed ? "border-dashed" : ""}
                        ${p.lesson.over_limit_reason ? "ring-1 ring-amber-300" : ""}
                        ${editable && onLessonDrop ? "cursor-grab active:cursor-grabbing" : ""}
                        hover:shadow-soft transition-shadow border-l-[3px] ${s.stripe}`}
            style={{
              top:    p.top,
              height: Math.max(p.height, 22),
              left:   `calc(${leftPct}% + 2px)`,
              width:  `calc(${widthPct}% - 4px)`,
              ...(arenaColor ? { borderLeftColor: arenaColor } : {}),
            }}
          >
            {/* Tiny payment indicator — top-right corner. Uses one
                glyph + one tone so it reads at a glance even on a
                short 22px lesson. */}
            <PaymentDot status={payment} compact={p.height < 56} />

            {/* Welfare-override marker — only when this lesson runs the
                horse over its cap. Tiny amber triangle, top-left under
                the stripe, so it's visible but doesn't compete with
                the payment dot. */}
            {p.lesson.over_limit_reason && (
              <span
                aria-hidden
                title="Booked over horse welfare cap"
                className="absolute top-1 left-1.5 text-amber-600 text-[11px] leading-none select-none pointer-events-none"
              >
                ⚠
              </span>
            )}
            <div className={`h-full px-2 py-1.5 leading-tight ${fullDetail ? "" : "text-[11px]"}`}>
              <div className={`flex items-center gap-1 tabular-nums ${s.ink}`}>
                <span className="font-semibold">{fmtTime(p.lesson.starts_at)}</span>
                {p.height >= 32 && (
                  <>
                    <span className={s.meta}>–</span>
                    <span className={s.meta}>{fmtTime(p.lesson.ends_at)}</span>
                  </>
                )}
              </div>
              {p.height >= 30 && (
                <div className={`mt-0.5 truncate font-medium ${s.ink}`}>
                  {lessonTitle(p.lesson)}
                </div>
              )}
              {p.height >= 56 && (
                <div className={`mt-0.5 truncate ${s.meta}`}>
                  {p.lesson.horse?.name ?? "—"}
                  {fullDetail ? ` · ${p.lesson.trainer?.full_name ?? "—"}` : ""}
                </div>
              )}
              {fullDetail && p.height >= 78 && (
                <div className="mt-1">
                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-medium ${s.pill} ${s.pillInk}`}>
                    {STATUS_LABEL[p.lesson.status]}
                  </span>
                </div>
              )}
            </div>
          </button>
        );
      })}

      {/* Overflow chip --------------------------------------------- */}
      {layout.overflow > 0 && onOverflowClick && (
        <button
          type="button"
          data-overflow-chip
          onClick={(e) => {
            e.stopPropagation();
            onOverflowClick();
          }}
          aria-label={`Show ${layout.overflow} more lessons on this day`}
          className="absolute bottom-1 left-1 right-1 rounded-md bg-navy-900/85 hover:bg-navy-900 text-white text-[10px] font-medium px-2 py-1 text-center"
        >
          +{layout.overflow} more
        </button>
      )}
    </div>
  );
}

// Build a screen-reader friendly label for a lesson card.
// Visible text already covers most of this, but a single `aria-label`
// reads cleaner than a stack of nested spans for assistive tech.
function ariaLabelForLesson(l: CalendarLesson): string {
  const start  = fmtTime(l.starts_at);
  const end    = fmtTime(l.ends_at);
  const client = lessonTitle(l);
  const horse  = l.horse?.name ?? "no horse";
  const status = l.status.replace("_", " ");
  const payment =
    l.payment_status === "package"  ? "covered by package" :
    l.payment_status === "paid"     ? "paid" :
    l.payment_status === "partial"  ? "partially paid" :
                                      "unpaid";
  const welfare = l.over_limit_reason ? ", over welfare cap" : "";
  return `Edit ${status} lesson, ${start} to ${end}, ${client}, ${horse}, ${payment}${welfare}`;
}

// Tiny payment indicator rendered top-right on each lesson card.
//
//   package   → brand "PKG" pill (or "P" when compact)
//   paid      → emerald check dot
//   partial   → amber half dot
//   unpaid    → ink hollow dot (low-emphasis, doesn't shout)
//
// `compact` uses a single character / dot so it reads on tiny lesson
// cards; non-compact gets a 2-char chip on roomy day-grid cards.
export function PaymentDot({
  status,
  compact = false,
}: {
  status: LessonPaymentStatus;
  compact?: boolean;
}) {
  // We position absolutely so the dot floats over the lesson body's
  // padded layout — the parent button has overflow:hidden so it
  // can't escape the rounded corners.
  const base = "absolute top-1 right-1 inline-flex items-center justify-center select-none pointer-events-none";

  if (status === "package") {
    return (
      <span
        className={`${base} rounded-md bg-brand-600 text-white text-[9px] font-bold leading-none tracking-wide ${
          compact ? "w-4 h-4" : "h-4 px-1.5"
        }`}
        aria-hidden
      >
        {compact ? "P" : "PKG"}
      </span>
    );
  }

  if (status === "paid") {
    return (
      <span
        className={`${base} rounded-full bg-emerald-600 text-white text-[10px] font-bold leading-none w-3.5 h-3.5`}
        aria-hidden
      >
        ✓
      </span>
    );
  }

  if (status === "partial") {
    return (
      <span
        className={`${base} rounded-full bg-amber-500 ring-2 ring-amber-200 w-2.5 h-2.5`}
        aria-hidden
      />
    );
  }

  // unpaid — show only on roomier cards so we don't clutter tiny ones.
  if (compact) return null;
  return (
    <span
      className={`${base} rounded-full border border-ink-300 bg-white w-2.5 h-2.5`}
      aria-hidden
    />
  );
}

function HourSeparators() {
  const sep = [];
  for (let h = HOUR_START + 1; h <= HOUR_END; h++) {
    sep.push(
      <div
        key={h}
        className="absolute left-0 right-0 border-t"
        style={{
          top: (h - HOUR_START) * HOUR_HEIGHT,
          borderColor: "rgba(28,26,23,0.06)",
        }}
      />,
    );
  }
  return <>{sep}</>;
}

function NowLine() {
  // Computed at render time so it always reflects current time. Avoid
  // ticking state — re-rendering the calendar every minute would be
  // overkill. The shell remounts on navigation anyway.
  const now = new Date();
  const minutes = (now.getHours() - HOUR_START) * 60 + now.getMinutes();
  if (minutes < 0 || minutes > (HOUR_END - HOUR_START) * 60) return null;
  const top = (minutes / 60) * HOUR_HEIGHT;
  return (
    <div className="absolute left-0 right-0 z-10 pointer-events-none" style={{ top }}>
      <div className="relative">
        <span className="absolute -left-1 -top-[5px] w-2.5 h-2.5 rounded-full bg-brand-600 ring-2 ring-white" />
        <div className="border-t-2 border-brand-500" />
      </div>
    </div>
  );
}
