"use client";

// Owner cockpit — /dashboard layout "A v2" (2026-12-01).
// Order = importance: brief + first action → Needs you → this week → money →
// horses → clients → recent → notes. Every block links somewhere.

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { OverviewData } from "@/services/overview";

export type CockpitSuggestion = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  tone: "danger" | "warning" | "info" | "ok";
};

type Need = {
  key: string;
  badge: string;
  danger: boolean;
  title: string;
  sub: string;
  value: string;
  rows: { a: string; b: string; href?: string }[];
  action: { label: string; href: string };
};

const QUICK: { href: string; label: string; d: string; primary?: boolean }[] = [
  { href: "/dashboard/calendar?view=week", label: "Lesson", d: "M12 5v14M5 12h14", primary: true },
  { href: "/dashboard/payments", label: "Payment", d: "M2 8h20M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" },
  { href: "/dashboard/chat", label: "Message", d: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" },
  { href: "/dashboard/reminders", label: "Note", d: "M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z" },
];

const eur = (n: number) => `€${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

export function Cockpit({
  firstName,
  dateLabel,
  isOwner,
  outstanding,
  data,
  suggestions,
  inbox,
  notes,
}: {
  firstName: string;
  dateLabel: string;
  isOwner: boolean;
  outstanding: number;
  data: OverviewData;
  suggestions: CockpitSuggestion[];
  inbox: ReactNode;
  notes: ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const todayIdx = Math.max(0, data.week.findIndex((d) => d.isToday));
  const [dayIdx, setDayIdx] = useState(todayIdx);
  const [moneyTab, setMoneyTab] = useState<"this" | "prev">("this");

  // ---------- Needs you (ordered by money first, then urgency) ----------
  const needs = useMemo<Need[]>(() => {
    const out: Need[] = [];
    // Package riders who haven't booked a lesson for the coming week — a
    // nudge for Andrėja to remind them (weekly-rhythm riders).
    const notBooked = data.packages.filter((p) => p.left > 0 && !p.bookedNext7 && !(p.isVoucher && p.left === p.total));
    if (notBooked.length > 0) {
      out.push({
        key: "notbooked", badge: String(notBooked.length), danger: false,
        title: `${notBooked.length} package rider${notBooked.length === 1 ? " hasn't" : "s haven't"} booked this week`,
        sub: "Remind them to book their weekly lesson",
        value: "Remind",
        rows: notBooked.slice(0, 6).map((p) => ({ a: p.clientName, b: `${p.left} of ${p.total} left`, href: `/dashboard/clients/${p.clientId}` })),
        action: { label: "Open messages", href: "/dashboard/chat" },
      });
    }
    if (isOwner && data.boarding.total > 0) {
      const days = data.boarding.owners.reduce((m, o) => Math.max(m, o.oldestDays), 0);
      out.push({
        key: "board", badge: "€", danger: true,
        title: "Boarding unpaid",
        sub: `${data.boarding.owners.length} owner${data.boarding.owners.length === 1 ? "" : "s"}${days > 0 ? ` · oldest ${days} days` : ""}`,
        value: eur(data.boarding.total),
        rows: data.boarding.owners.map((o) => ({ a: `${o.name} · ${o.months} month${o.months === 1 ? "" : "s"}`, b: eur(o.amount), href: `/dashboard/clients/${o.clientId}#payments` })),
        action: { label: "Open owner", href: data.boarding.owners[0] ? `/dashboard/clients/${data.boarding.owners[0].clientId}#payments` : "/dashboard/finance" },
      });
    }
    if (isOwner && outstanding - data.boarding.total > 0.5) {
      out.push({
        key: "owed", badge: "€", danger: true,
        title: "Lessons & charges unpaid", sub: "Clients owe for delivered services",
        value: eur(outstanding - data.boarding.total), rows: [],
        action: { label: "Open finance", href: "/dashboard/finance" },
      });
    }
    // Only "about to run out" when it truly is: ≤2 lessons left AND the
    // package expires within 10 days (monthly passes are used ~1×/week).
    const ending = data.packages.filter((p) => !p.isVoucher && p.left <= 2 && p.expiresInDays !== null && p.expiresInDays <= 10);
    if (ending.length > 0) {
      out.push({
        key: "renew", badge: String(ending.length), danger: false,
        title: ending.length === 1 ? "Package about to run out" : `${ending.length} packages about to run out`,
        sub: ending.map((p) => `${p.total}-pass · ${p.left} left · ${p.expiresInDays} day${p.expiresInDays === 1 ? "" : "s"}`).join(" · "),
        value: "Renew",
        rows: ending.map((p) => ({ a: p.clientName, b: `${p.left} of ${p.total} left`, href: `/dashboard/clients/${p.clientId}#packages` })),
        action: { label: "Open client", href: `/dashboard/clients/${ending[0].clientId}#packages` },
      });
    }
    for (const s of suggestions) {
      // Covered above, or moved out of "Needs you" (owner feedback 2026-12-01):
      // idle-horse and lapsed-client signals live in their own sections.
      if (["package_expiring", "client_balance", "welfare_risk", "horse_resting", "client_lapsed"].includes(s.kind)) continue;
      out.push({
        key: s.id, badge: s.kind.startsWith("health") ? "+" : s.kind === "client_lapsed" ? "↺" : "!",
        danger: s.tone === "danger", title: s.title, sub: s.body, value: "", rows: [],
        action: { label: "Open", href: s.href },
      });
    }
    return out;
  }, [data, suggestions, isOwner, outstanding]);

  // ---------- one-sentence brief ----------
  const brief = useMemo(() => {
    const parts: string[] = [];
    if (data.next7Booked === 0) parts.push("Nothing is booked for the next 7 days");
    else parts.push(`${data.next7Booked} lesson${data.next7Booked === 1 ? "" : "s"} booked for the next 7 days`);
    if (data.packageLessonsLeft > 0) parts.push(`${data.packages.length} riders still have ${data.packageLessonsLeft} prepaid lessons`);
    let s = parts.join(", while ") + ".";
    if (isOwner && outstanding > 0) s += ` ${eur(outstanding)} is waiting to be collected.`;
    return s;
  }, [data, isOwner, outstanding]);
  const headline =
    data.next7Booked === 0 ? "A quiet week ahead" : data.next7Booked >= data.last7Lessons ? "A busy week ahead" : "A lighter week ahead";

  const first = needs[0];
  const lapsed = suggestions.find((s) => s.kind === "client_lapsed") ?? null;
  const jumps: { id: string; label: string; n: number }[] = [
    { id: "needs", label: "Needs you", n: needs.length },
    { id: "week", label: "Week", n: 0 },
    ...(isOwner ? [{ id: "money", label: "Money", n: 0 }] : []),
    { id: "horses", label: "Horses", n: 0 },
    { id: "clients", label: "Packages", n: 0 },
  ];
  const day = data.week[dayIdx] ?? data.week[0];
  const m = moneyTab === "this" ? data.thisMonth : data.prevMonth;
  // Pace vs last month at the same day-of-month — only once there is
  // something to compare (avoids a scary "-100%" on the 1st).
  const delta = moneyTab === "this" && data.prevToDate > 0 && m.received > 0
    ? Math.round(((m.received - data.prevToDate) / data.prevToDate) * 100)
    : null;
  const maxMonth = Math.max(data.thisMonth.received, data.prevMonth.received, 1);

  return (
    <div className="flex flex-col gap-4 pb-24 lg:pb-0">
      {/* BRIEF */}
      <header className="rounded-3xl bg-brand-700 text-white px-5 py-5 shadow-soft">
        <div className="text-[11.5px] font-bold uppercase tracking-[0.07em] text-brand-200">{dateLabel}</div>
        <h1 className="font-serif font-semibold text-[25px] md:text-[30px] leading-tight mt-1.5">
          {headline}{firstName ? `, ${firstName}` : ""}.
        </h1>
        <p className="text-[13.5px] md:text-[14.5px] leading-relaxed text-brand-100 mt-1.5 max-w-2xl">{brief}</p>
        {first && (
          <button
            type="button"
            onClick={() => { setOpen(first.key); document.getElementById("needs")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
            className="mt-3.5 w-full md:w-auto min-h-[48px] rounded-2xl bg-white text-brand-700 text-[14px] font-bold flex items-center justify-between gap-4 px-4 hover:bg-brand-50"
          >
            <span className="text-left">Start here: {first.title.toLowerCase()}</span>
            <span className="text-[12px] font-semibold text-brand-500 shrink-0">Show ›</span>
          </button>
        )}
      </header>

      {/* JUMP */}
      <nav aria-label="Jump to" className="flex gap-1.5 overflow-x-auto -mx-1 px-1 lg:hidden">
        {jumps.map((j) => (
          <a key={j.id} href={`#${j.id}`} className="shrink-0 h-8 px-3 rounded-full bg-white border border-ink-200 text-[12.5px] font-semibold text-ink-800 inline-flex items-center gap-1.5">
            {j.label}
            {j.n ? <span className="bg-alert-50 text-alert-700 rounded-full px-1.5 text-[11px]">{j.n}</span> : null}
          </a>
        ))}
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4">
        <div className="flex flex-col gap-4 min-w-0">
          {/* NEEDS YOU */}
          <section id="needs" className="scroll-mt-24 bg-white rounded-2xl border border-ink-100 overflow-hidden">
            <div className="px-4 pt-3.5 pb-2 flex items-baseline justify-between">
              <h2 className="font-serif font-semibold text-[19px] text-ink-900">Needs you</h2>
              <span className="text-[12px] text-ink-500">{needs.length ? `${needs.length} item${needs.length === 1 ? "" : "s"}` : "All clear"}</span>
            </div>
            {needs.length === 0 && <p className="px-4 pb-4 text-[13.5px] text-ink-500">Nothing needs you right now.</p>}
            {needs.map((n) => {
              const isOpen = open === n.key;
              return (
                <div key={n.key} className={`border-t border-ink-50 ${isOpen ? "bg-ink-50/50" : ""}`}>
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : n.key)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left">
                    <span className={`w-9 h-9 shrink-0 rounded-xl inline-flex items-center justify-center font-mono font-semibold text-[12.5px] ${n.danger ? "bg-alert-50 text-alert-700" : "bg-saddle-50 text-saddle-700"}`}>{n.badge}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-semibold text-ink-900">{n.title}</span>
                      <span className="block text-[12px] text-ink-500 truncate">{n.sub}</span>
                    </span>
                    {n.value && <span className="text-[12.5px] font-bold text-ink-900 shrink-0">{n.value}</span>}
                  </button>
                  {isOpen && (
                    <div className="pl-16 pr-4 pb-3.5 flex flex-col gap-1.5">
                      {n.rows.map((r, i) =>
                        r.href ? (
                          <Link key={i} href={r.href} className="flex justify-between gap-3 text-[13px] text-ink-700 hover:text-brand-700">
                            <span className="truncate">{r.a}</span><span className="font-semibold shrink-0">{r.b}</span>
                          </Link>
                        ) : (
                          <div key={i} className="flex justify-between gap-3 text-[13px] text-ink-700"><span>{r.a}</span><span className="font-semibold">{r.b}</span></div>
                        ),
                      )}
                      <div className="flex gap-2 mt-1.5">
                        <Link href={n.action.href} className="h-9 px-4 rounded-full bg-brand-600 text-white text-[12.5px] font-semibold inline-flex items-center hover:bg-brand-700">{n.action.label}</Link>
                        <button type="button" onClick={() => setOpen(null)} className="h-9 px-3.5 rounded-full border border-ink-200 bg-white text-ink-600 text-[12.5px] font-semibold">Later</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {inbox}

          {/* WEEK */}
          <section id="week" className="scroll-mt-24 bg-white rounded-2xl border border-ink-100 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-serif font-semibold text-[19px] text-ink-900">This week</h2>
              <Link href={`/dashboard/calendar?view=day&date=${day.key}`} className="text-[12.5px] font-semibold text-brand-700">Open day ›</Link>
            </div>
            <div className="grid grid-cols-7 gap-1.5 mt-3">
              {data.week.map((d, i) => {
                const on = i === dayIdx;
                return (
                  <button key={d.key} type="button" aria-pressed={on} onClick={() => setDayIdx(i)}
                    className={`rounded-xl py-2 flex flex-col items-center gap-0.5 border ${on ? "bg-brand-700 border-brand-700 text-white" : d.isToday ? "bg-white border-brand-200" : "bg-white border-ink-100"}`}>
                    <span className={`text-[10.5px] font-semibold ${on ? "text-brand-200" : "text-ink-500"}`}>{d.weekday}</span>
                    <span className="text-[15px] font-bold">{d.day}</span>
                    <span className={`text-[10px] font-semibold ${on ? "text-brand-100" : "text-ink-400"}`}>{d.lessons.length || "·"}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-2">
              {day.lessons.map((l) => (
                <Link key={l.id} href={`/dashboard/calendar?view=day&date=${day.key}`} className="flex items-center gap-3 py-2.5 border-t border-ink-50">
                  <span className="font-mono text-[13px] font-semibold w-11 text-brand-700">{l.time}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14px] font-semibold text-ink-900 truncate">{l.client}</span>
                    <span className="block text-[12px] text-ink-500 truncate">{l.horse ?? "No horse set"}</span>
                  </span>
                  <span className={`shrink-0 text-[11px] font-bold px-2 py-1 rounded-full ${l.tone === "ok" ? "bg-brand-50 text-brand-700" : l.tone === "due" ? "bg-alert-50 text-alert-700" : "bg-ink-100 text-ink-600"}`}>{l.badge}</span>
                </Link>
              ))}
              {day.lessons.length === 0 && (
                <div className="flex items-center gap-3 pt-3 border-t border-ink-50">
                  <span className="flex-1 text-[13px] text-ink-500">
                    Free day.{data.packageLessonsLeft > 0 ? ` ${data.packages.length} package riders could take this slot.` : ""}
                  </span>
                  <Link href={`/dashboard/calendar?view=day&date=${day.key}`} className="h-9 px-3.5 rounded-full border border-brand-200 bg-brand-50 text-brand-700 text-[12.5px] font-semibold inline-flex items-center">+ Book</Link>
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          {/* MONEY */}
          {isOwner && (
            <section id="money" className="scroll-mt-24 bg-white rounded-2xl border border-ink-100 p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif font-semibold text-[19px] text-ink-900">Money</h2>
                <div role="tablist" className="flex gap-0.5 bg-ink-100 rounded-lg p-0.5">
                  {([["this", data.thisMonth.label], ["prev", data.prevMonth.label]] as const).map(([k, label]) => (
                    <button key={k} type="button" role="tab" aria-selected={moneyTab === k} onClick={() => setMoneyTab(k)}
                      className={`h-7 px-2.5 rounded-md text-[12px] font-semibold ${moneyTab === k ? "bg-white text-brand-700 shadow-sm" : "text-ink-600"}`}>{label}</button>
                  ))}
                </div>
              </div>
              <Link href="/dashboard/finance" className="block mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono font-semibold text-[26px] text-ink-900">{eur(m.received)}</span>
                  <span className="text-[12.5px] text-ink-500">received · {m.lessonCount} lesson{m.lessonCount === 1 ? "" : "s"}</span>
                </div>
                {delta !== null && (
                  <div className={`text-[12px] font-semibold mt-0.5 ${delta >= 0 ? "text-brand-700" : "text-saddle-700"}`}>
                    {delta >= 0 ? "+" : ""}{delta}% vs same point in {data.prevMonth.label}
                  </div>
                )}
                <div className="mt-3 flex flex-col gap-1.5">
                  {[data.prevMonth, data.thisMonth].map((mm) => (
                    <div key={mm.label} className="flex items-center gap-2 text-[11.5px] text-ink-500">
                      <span className="w-16 shrink-0">{mm.label}</span>
                      <span className="flex-1 h-2 rounded-full bg-ink-100 overflow-hidden">
                        <span className="block h-2 rounded-full bg-brand-600" style={{ width: `${Math.round((mm.received / maxMonth) * 100)}%` }} />
                      </span>
                      <span className="w-14 text-right font-mono text-ink-800">{eur(mm.received)}</span>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5 mt-3">
                  {([["Packages", m.packages], ["Lessons", m.lessons], ["Boarding & other", m.other]] as [string, number][]).map(([l, v]) => (
                    <div key={l} className="bg-ink-50 rounded-xl px-2.5 py-2">
                      <div className="text-[10px] font-bold uppercase tracking-[0.05em] text-ink-500 truncate">{l}</div>
                      <div className="text-[14px] font-semibold text-ink-900 mt-0.5">{eur(v)}</div>
                    </div>
                  ))}
                </div>
              </Link>
            </section>
          )}

          {/* HORSES */}
          <section id="horses" className="scroll-mt-24 bg-white rounded-2xl border border-ink-100 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-serif font-semibold text-[19px] text-ink-900">Horses</h2>
              <span className="text-[12px] text-ink-500">rides · last 4 weeks</span>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              {data.horses.map((h) => {
                const max = Math.max(1, ...h.weeks);
                const idle = h.rides === 0;
                return (
                  <Link key={h.id} href={`/dashboard/horses/${h.id}`}
                    className={`rounded-xl border p-2.5 hover:border-brand-200 ${idle && h.idleDays !== null ? "border-saddle-100 bg-saddle-50/40" : "border-ink-100"}`}>
                    <div className="flex justify-between items-center gap-2">
                      <strong className="text-[13.5px] text-ink-900 truncate">{h.name}</strong>
                      <span className={`text-[10px] font-bold ${idle ? (h.idleDays !== null ? "text-saddle-700" : "text-ink-400") : "text-brand-600"}`}>
                        {idle ? (h.idleDays !== null ? "IDLE" : "NEW") : "OK"}
                      </span>
                    </div>
                    <div className="flex items-end gap-0.5 h-6 mt-1.5" aria-hidden>
                      {h.weeks.map((w, i) => (
                        <span key={i} className={`flex-1 rounded-sm ${w ? "bg-brand-600" : "bg-ink-100"}`} style={{ height: w ? `${Math.max(20, (w / max) * 100)}%` : "3px" }} />
                      ))}
                    </div>
                    <div className={`text-[11.5px] mt-1 ${idle && h.idleDays !== null ? "text-saddle-700" : "text-ink-500"}`}>
                      {idle ? (h.idleDays !== null ? `${h.idleDays} days without work` : "No rides logged yet") : `${h.rides} ride${h.rides === 1 ? "" : "s"} in 30 days`}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* CLIENTS */}
          <section id="clients" className="scroll-mt-24 bg-white rounded-2xl border border-ink-100 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-serif font-semibold text-[19px] text-ink-900">Packages & vouchers</h2>
              <Link href="/dashboard/clients" className="text-[12.5px] font-semibold text-brand-700">Clients ›</Link>
            </div>
            {data.packages.length === 0 ? (
              <p className="text-[13px] text-ink-500 mt-2">No active packages.</p>
            ) : (
              <div className="mt-2">
                {data.packages.map((p) => (
                  <Link key={p.id} href={`/dashboard/clients/${p.clientId}`} className="flex items-center gap-3 py-2 border-t border-ink-50">
                    <span className="flex-1 min-w-0 text-[13.5px] text-ink-900 truncate">
                      {p.clientName}
                      {p.isVoucher && <span className="ml-1.5 text-[10.5px] font-bold uppercase tracking-[0.05em] text-saddle-700 bg-saddle-50 px-1.5 py-0.5 rounded">Voucher</span>}
                    </span>
                    <span className="w-20 h-1.5 rounded-full bg-ink-100 overflow-hidden"><span className="block h-1.5 bg-brand-600" style={{ width: `${Math.round((p.left / p.total) * 100)}%` }} /></span>
                    <span className={`w-16 text-right text-[12px] font-semibold ${p.left <= 2 ? "text-saddle-700" : "text-ink-700"}`}>{p.left}/{p.total} left</span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {lapsed && (
            <Link href={lapsed.href} className="bg-white rounded-2xl border border-ink-100 px-4 py-3 flex items-center gap-3 hover:border-brand-200">
              <span className="w-9 h-9 shrink-0 rounded-xl bg-ink-100 text-ink-600 inline-flex items-center justify-center font-semibold">↺</span>
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-semibold text-ink-900">{lapsed.title}</span>
                <span className="block text-[12px] text-ink-500 truncate">{lapsed.body}</span>
              </span>
              <span className="text-ink-400">›</span>
            </Link>
          )}

          {/* RECENT */}
          {data.recent.length > 0 && (
            <section className="bg-white rounded-2xl border border-ink-100 p-4">
              <h2 className="font-serif font-semibold text-[19px] text-ink-900 mb-1.5">Recently</h2>
              {data.recent.map((r, i) => (
                <div key={i} className="flex gap-2.5 py-2 border-t border-ink-50 text-[13px]">
                  <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${r.kind === "payment" ? "bg-brand-500" : r.kind === "agreement" ? "bg-brand-700" : "bg-saddle-500"}`} />
                  <span className="flex-1 min-w-0 text-ink-800">{r.text}</span>
                  <span className="text-[12px] text-ink-400 shrink-0">
                    {r.dateLabel}
                  </span>
                </div>
              ))}
            </section>
          )}

          {notes}
        </div>
      </div>

      {/* Quick actions — sticky on phones, inline on desktop */}
      <div className="fixed lg:static bottom-3 right-3 left-20 lg:left-auto z-30 bg-ink-900 lg:bg-transparent rounded-2xl p-1.5 lg:p-0 grid grid-cols-4 gap-1 shadow-lift lg:shadow-none">
        {QUICK.map((q) => (
          <Link key={q.label} href={q.href}
            className={`h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold ${q.primary ? "bg-brand-600 text-white" : "text-white lg:bg-white lg:text-ink-800 lg:border lg:border-ink-100"}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={q.d} /></svg>
            {q.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
