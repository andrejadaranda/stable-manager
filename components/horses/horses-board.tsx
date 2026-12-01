"use client";

// Horses (2026-12-01): roster + welfare + sessions + care due in one
// screen. Cards open the full horse profile.

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { BoardHorse, HorseBoard, DayMark } from "@/services/horseBoard";

type Filter = "all" | "attention" | "stable" | "boarders" | "departed";

const MARK: Record<DayMark, { t: string; cls: string }> = {
  L:  { t: "L",  cls: "bg-brand-100 text-brand-800" },
  T:  { t: "T",  cls: "bg-saddle-100 text-saddle-800" },
  LT: { t: "LT", cls: "bg-brand-200 text-brand-900" },
  R:  { t: "–",  cls: "bg-ink-100/70 text-ink-400" },
  "": { t: "",   cls: "bg-white border border-ink-100" },
};
const STATUS: Record<BoardHorse["status"], string> = {
  care: "bg-alert-50 text-alert-700",
  cap: "bg-alert-50 text-alert-700",
  behind: "bg-saddle-50 text-saddle-700",
  idle: "bg-saddle-50 text-saddle-700",
  ok: "bg-brand-50 text-brand-700",
  boarder: "bg-ink-100 text-ink-600",
  inactive: "bg-ink-100 text-ink-500",
};
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const ini = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

export function HorsesBoard({ board, actions }: { board: HorseBoard; actions?: React.ReactNode }) {
  const sp = useSearchParams();
  const [filter, setFilter] = useState<Filter>(sp?.get("f") === "attention" ? "attention" : "all");
  const [q, setQ] = useState("");

  const counts = useMemo(() => ({
    attention: board.horses.filter((h) => h.attention && !h.departed).length,
    boarders: board.horses.filter((h) => h.boarder && !h.departed).length,
    departed: board.horses.filter((h) => h.departed).length,
  }), [board.horses]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return board.horses.filter((h) => {
      if (filter === "departed") { if (!h.departed) return false; }
      else if (h.departed) return false;
      if (filter === "attention" && !h.attention) return false;
      if (filter === "stable" && h.boarder) return false;
      if (filter === "boarders" && !h.boarder) return false;
      if (needle && !h.name.toLowerCase().includes(needle) && !(h.ownerName ?? "").toLowerCase().includes(needle)) return false;
      return true;
    }).sort((a, b) => Number(b.attention) - Number(a.attention) || Number(a.active === false) - Number(b.active === false) || a.name.localeCompare(b.name));
  }, [board.horses, filter, q]);

  const chips: Array<[Filter, string]> = [
    ["all", "All"],
    ["attention", `Needs attention${counts.attention ? ` · ${counts.attention}` : ""}`],
    ["stable", "Stable horses"],
    ["boarders", `Boarders${counts.boarders ? ` · ${counts.boarders}` : ""}`],
    ...(counts.departed ? ([["departed", `Departed · ${counts.departed}`]] as Array<[Filter, string]>) : []),
  ];

  return (
    <div className="flex flex-col gap-4 -mx-4 -mt-2 md:mx-0 md:mt-0">
      {/* Header */}
      <div className="bg-brand-700 text-white px-4 pt-4 pb-4 rounded-b-[22px] md:rounded-3xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-[26px] font-semibold leading-tight">Horses</h1>
            <div className="text-[12.5px] text-brand-200">This week · {board.weekLabel}</div>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">{actions}</div>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3 max-w-xl">
          <button type="button" onClick={() => setFilter("stable")} className="text-left rounded-xl bg-white/10 px-3 py-2">
            <div className="text-[20px] font-bold">{board.stats.canWork}</div>
            <div className="text-[11px] text-brand-200">can work today</div>
          </button>
          <button type="button" onClick={() => setFilter("attention")} className="text-left rounded-xl bg-white/10 px-3 py-2">
            <div className={`text-[20px] font-bold ${board.stats.atCap ? "text-alert-200" : ""}`}>{board.stats.atCap}</div>
            <div className="text-[11px] text-brand-200">at weekly cap</div>
          </button>
          <button type="button" onClick={() => setFilter("attention")} className="text-left rounded-xl bg-white/10 px-3 py-2">
            <div className={`text-[20px] font-bold ${board.stats.careSoon ? "text-saddle-200" : ""}`}>{board.stats.careSoon}</div>
            <div className="text-[11px] text-brand-200">care due ≤ 7 days</div>
          </button>
        </div>
      </div>

      <div className="px-4 md:px-0 flex flex-col gap-4">
        {/* Care due */}
        {board.careDue.length > 0 && (
          <section className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
            <div className="px-4 pt-3 pb-1.5 text-[11px] font-bold tracking-wider text-ink-400">CARE DUE</div>
            {board.careDue.map((c, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-2.5 border-t border-ink-50">
                <span className={`w-2 h-2 rounded-full shrink-0 ${c.inDays < 0 ? "bg-alert-600" : c.inDays <= 7 ? "bg-saddle-500" : "bg-brand-400"}`} />
                <div className="flex-1 min-w-0">
                  <div className="text-[14px] font-semibold text-ink-900">{c.label}</div>
                  <div className="text-[12px] text-ink-500 truncate">{c.horses.join(", ")}</div>
                </div>
                <span className={`text-[12.5px] font-bold shrink-0 ${c.inDays < 0 ? "text-alert-700" : c.inDays <= 7 ? "text-saddle-700" : "text-ink-500"}`}>{c.when}</span>
              </div>
            ))}
          </section>
        )}

        {/* Filters + search */}
        <div className="flex gap-1.5 overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0 md:flex-wrap">
          {chips.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
              className={`shrink-0 h-9 px-3.5 rounded-full text-[12.5px] font-semibold border ${filter === k ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`}>
              {label}
            </button>
          ))}
        </div>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder={`Search ${board.horses.length} horses or owners…`}
          className="h-11 rounded-xl border border-ink-200 bg-white px-3.5 text-[15px] -mt-1" />

        {/* Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 pb-24">
          {list.length === 0 && <p className="text-[13px] text-ink-500 px-1">No horses here.</p>}
          {list.map((h) => (
            <Link key={h.id} href={`/dashboard/horses/${h.id}`}
              className={`block bg-white rounded-2xl border border-ink-100 px-3.5 py-3 hover:border-brand-200 transition-colors ${!h.active || h.departed ? "opacity-60" : ""}`}>
              <div className="flex items-center gap-3">
                <span className={`w-10 h-10 shrink-0 rounded-full inline-flex items-center justify-center text-[13px] font-bold ${h.boarder ? "bg-ink-100 text-ink-600" : "bg-brand-100 text-brand-700"}`}>{ini(h.name)}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-[15.5px] font-semibold text-ink-900 truncate">{h.name}</div>
                  <div className="text-[12px] text-ink-500 truncate">
                    {h.workGoal ? `Goal: ${h.workGoal}` : h.boarder ? `Boarder · ${h.ownerName ?? "owner"}${h.inLessons ? " · in lessons" : ""}` : h.breed ?? "Stable horse"}
                  </div>
                </div>
                <span className={`shrink-0 text-[11px] font-bold px-2 py-1 rounded-full ${STATUS[h.status]}`}>{h.statusLabel}</span>
              </div>
              {h.active && !h.departed && (
                <div className="flex items-center gap-1 mt-2.5">
                  {h.week.map((m, i) => (
                    <span key={i} className={`flex-1 h-6 rounded-md text-[10.5px] font-bold inline-flex items-center justify-center ${MARK[m].cls} ${i === board.todayIdx ? "ring-2 ring-brand-600/40" : ""}`}
                      title={DAYS[i]}>{MARK[m].t || DAYS[i]}</span>
                  ))}
                  <span className="w-14 text-right font-mono text-[12px] font-semibold text-brand-700">
                    {h.weeklyTarget ? `${h.rides}/${h.weeklyTarget}` : h.inLessons && h.weeklyLimit ? `${h.lessons}/${h.weeklyLimit}` : `${h.rides}`}
                  </span>
                </div>
              )}
              {(h.care || h.booked) && (
                <div className="text-[11.5px] font-semibold mt-2 truncate">
                  {h.booked && <span className="text-brand-700">{h.booked.label} booked {h.booked.when.toLowerCase()}</span>}
                  {h.booked && h.care && <span className="text-ink-300"> · </span>}
                  {h.care && (
                    <span className={h.care.inDays < 0 ? "text-alert-700" : h.care.inDays <= 14 ? "text-saddle-700" : "text-ink-500"}>
                      {h.care.label} {h.care.inDays < 0 ? `overdue ${-h.care.inDays} d` : h.care.inDays === 0 ? "due today" : `due ${h.care.inDays <= 14 ? `in ${h.care.inDays} d` : new Date(`${h.care.due}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`}
                    </span>
                  )}
                </div>
              )}
            </Link>
          ))}
        </div>
        <div className="hidden md:flex gap-4 text-[11.5px] text-ink-500 -mt-20 pb-6">
          <span><b className="text-brand-700">L</b> lesson</span><span><b className="text-saddle-700">T</b> training</span><span>– rest</span>
          <span>number = rides this week / goal (or lessons / weekly limit)</span>
        </div>
      </div>
    </div>
  );
}
