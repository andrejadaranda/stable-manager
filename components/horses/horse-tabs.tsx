"use client";

// Instant Work / Care / Money switching: all three panels arrive with the
// page; the nav just flips which one shows and keeps ?tab= in the URL.

import { useEffect, useState } from "react";

type Tab = "work" | "care" | "money";
const EVT = "longrein:horse-tab";
const TABS: Array<[Tab, string]> = [["work", "Work"], ["care", "Care"], ["money", "Money"]];

export function HorseTabNav({ horseId, initial }: { horseId: string; initial: Tab }) {
  const [tab, setTab] = useState<Tab>(initial);
  useEffect(() => {
    const on = (e: Event) => setTab((e as CustomEvent<Tab>).detail);
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  function go(t: Tab) {
    setTab(t);
    window.dispatchEvent(new CustomEvent(EVT, { detail: t }));
    try {
      const url = t === "work" ? `/dashboard/horses/${horseId}` : `/dashboard/horses/${horseId}?tab=${t}`;
      window.history.replaceState(window.history.state, "", url);
    } catch { /* ignore */ }
  }
  return (
    <nav aria-label="Horse sections" className="flex bg-white/10 rounded-[10px] p-[3px] mt-3">
      {TABS.map(([k, label]) => (
        <button key={k} type="button" onClick={() => go(k)} aria-current={tab === k ? "page" : undefined}
          className={`flex-1 h-8 rounded-lg text-[13px] font-semibold ${tab === k ? "bg-white text-brand-700" : "text-brand-100 hover:text-white"}`}>
          {label}
        </button>
      ))}
    </nav>
  );
}

export function HorseTabPanels({ initial, work, care, money }: { initial: Tab; work: React.ReactNode; care: React.ReactNode; money: React.ReactNode }) {
  const [tab, setTab] = useState<Tab>(initial);
  useEffect(() => {
    const on = (e: Event) => { setTab((e as CustomEvent<Tab>).detail); window.scrollTo({ top: 0 }); };
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  return (
    <div className="min-w-0">
      <div hidden={tab !== "work"}>{work}</div>
      <div hidden={tab !== "care"}>{care}</div>
      <div hidden={tab !== "money"}>{money}</div>
    </div>
  );
}
