"use client";

// Money (2026-12-01): Finance + Payments + Expenses in one screen.
// Overview · Owed · In & out, switched instantly in the browser; month in
// the URL. Every number comes from the same services the old pages used.

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OwedClient, ActivityRow, TrendPoint } from "@/services/moneyHub";
import { settleClientAction, addExpenseQuickAction, deleteExpenseAction } from "@/app/dashboard/finance/money-actions";
import { PaymentRowActions } from "@/components/payments/payment-row-actions";
import { ExportPdfButton } from "@/components/payments/export-pdf-button";

type Tab = "overview" | "owed" | "activity";
type Bar = { name: string; amount: number };

const eur = (n: number) => {
  const r = Math.round(n * 100) / 100;
  const s = Math.abs(r) >= 1000 ? Math.round(r).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") : (r % 1 ? r.toFixed(2) : String(r));
  return `€${s}`;
};
const dayLabel = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const EXP_CATS: Array<[string, string]> = [
  ["hay", "Hay"], ["feed", "Feed"], ["bedding", "Bedding"], ["farrier", "Farrier"], ["vet", "Vet"], ["supplements", "Supplements"],
  ["equipment", "Equipment"], ["tack", "Tack"], ["repair", "Repairs"], ["maintenance", "Maintenance"], ["transport", "Transport"],
  ["utilities", "Utilities"], ["insurance", "Insurance"], ["staff", "Staff"], ["competition", "Competition"], ["registration", "Registration"], ["other", "Other"],
];

export function MoneyHub({
  initialTab, monthLabel, prevHref, nextHref, inTotal, outTotal, expected, forecast, owed, activity, income, costs, trend, horses, paymentPanel, today,
}: {
  forecast: { received: number; pending: number; projected: number; expected: number };
  initialTab: Tab;
  monthLabel: string;
  prevHref: string;
  nextHref: string;
  inTotal: number;
  outTotal: number;
  expected: number;
  owed: OwedClient[];
  activity: ActivityRow[];
  income: Bar[];
  costs: Bar[];
  trend: TrendPoint[];
  horses: Array<{ id: string; name: string }>;
  paymentPanel: React.ReactNode;
  today: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const owedTotal = owed.reduce((s, c) => s + c.total, 0);
  const [fabOpen, setFabOpen] = useState(false);
  const [expOpen, setExpOpen] = useState(false);
  const payRef = useRef<HTMLDivElement>(null);

  function go(t: Tab) {
    setTab(t);
    try {
      const u = new URL(window.location.href);
      if (t === "overview") u.searchParams.delete("tab"); else u.searchParams.set("tab", t);
      window.history.replaceState(window.history.state, "", u.pathname + u.search);
    } catch { /* ignore */ }
    window.scrollTo({ top: 0 });
  }
  function openPayment() {
    setFabOpen(false);
    payRef.current?.querySelector("button")?.click();
  }

  const tabs: Array<[Tab, string]> = [["overview", "Overview"], ["owed", owedTotal > 0 ? `Owed · ${eur(owedTotal)}` : "Owed"], ["activity", "In & out"]];
  const left = inTotal - outTotal;
  void expected;

  return (
    <div className="flex flex-col gap-4 -mx-4 -mt-2 md:mx-auto md:mt-0 md:max-w-3xl md:w-full pb-28">
      <div className="bg-brand-700 text-white px-4 pt-4 pb-4 rounded-b-[22px] md:rounded-3xl">
        <div className="flex items-center gap-2">
          <Link href={prevHref} aria-label="Previous month" className="w-8 h-8 rounded-lg border border-white/25 inline-flex items-center justify-center">‹</Link>
          <h1 className="flex-1 min-w-0 font-serif text-[23px] font-semibold truncate">Money · {monthLabel}</h1>
          <Link href={nextHref} aria-label="Next month" className="w-8 h-8 rounded-lg border border-white/25 inline-flex items-center justify-center">›</Link>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3">
          <div className="rounded-xl bg-white/10 px-3 py-2"><div className="text-[11px] text-brand-200">In</div><div className="text-[19px] font-bold">{eur(inTotal)}</div></div>
          <div className="rounded-xl bg-white/10 px-3 py-2"><div className="text-[11px] text-brand-200">Out</div><div className="text-[19px] font-bold">{eur(outTotal)}</div></div>
          <div className="rounded-xl bg-white/10 px-3 py-2"><div className="text-[11px] text-brand-200">Left</div><div className={`text-[19px] font-bold ${left < 0 ? "text-alert-200" : "text-brand-100"}`}>{eur(left)}</div></div>
        </div>
        <nav aria-label="Money sections" className="flex bg-white/10 rounded-[10px] p-[3px] mt-3">
          {tabs.map(([k, l]) => (
            <button key={k} type="button" onClick={() => go(k)} aria-current={tab === k ? "page" : undefined}
              className={`flex-1 h-8 rounded-lg text-[13px] font-semibold ${tab === k ? "bg-white text-brand-700" : "text-brand-100 hover:text-white"}`}>{l}</button>
          ))}
        </nav>
      </div>

      <div className="px-4 md:px-0 flex flex-col gap-3">
        {tab === "overview" && (
          <>
            {owedTotal > 0 && (
              <button type="button" onClick={() => go("owed")} className="text-left flex items-center gap-3 rounded-2xl bg-alert-50 px-4 py-3">
                <span className="flex-1 min-w-0">
                  <span className="block text-[14.5px] font-bold text-alert-800">{eur(owedTotal)} to collect from {owed.length} client{owed.length === 1 ? "" : "s"}</span>
                  <span className="block text-[12px] text-alert-700 truncate">{owed.slice(0, 3).map((c) => c.name.split(" ")[0]).join(", ")}{owed.length > 3 ? ` +${owed.length - 3}` : ""}</span>
                </span>
                <span className="text-[13px] font-bold text-alert-800">Open ›</span>
              </button>
            )}
            <MonthPlan f={forecast} prev={trend.length > 1 ? trend[trend.length - 2] : null} />
            {(income.some((r) => r.amount > 0) || costs.some((r) => r.amount > 0)) ? (
              <div className="grid md:grid-cols-2 gap-3">
                <Bars title="WHERE IT CAME FROM" rows={income} color="bg-brand-600" empty="No payments yet." />
                <Bars title="WHERE IT WENT" rows={costs} color="bg-saddle-500" empty="No expenses yet." />
              </div>
            ) : null}
            <Trend points={trend} />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {[
                ["/dashboard/finance/invoices", "Invoices"],
                ["/dashboard/reports", "Reports"],
                ["/dashboard/horses/profitability", "Horse profitability"],
                ["/dashboard/finance?detailed=1", "Full breakdown"],
              ].map(([h, l]) => (
                <Link key={h} href={h} className="h-11 rounded-xl bg-white border border-ink-100 text-[13px] font-semibold text-brand-700 inline-flex items-center justify-center">{l}</Link>
              ))}
            </div>
          </>
        )}

        {tab === "owed" && <OwedList owed={owed} onDone={() => router.refresh()} />}

        {tab === "activity" && <Activity rows={activity} onChanged={() => router.refresh()} />}
      </div>

      {/* Hidden real payment form (keeps all its allocation logic) */}
      <div ref={payRef} className="[&>button]:hidden">{paymentPanel}</div>

      {/* + */}
      {fabOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setFabOpen(false)}>
          <div className="absolute right-4 bottom-[96px] flex flex-col items-end gap-2" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={openPayment} className="h-11 px-4 rounded-full bg-white shadow-lift border border-ink-100 text-[14px] font-semibold text-brand-700">Money in · payment</button>
            <button type="button" onClick={() => { setFabOpen(false); setExpOpen(true); }} className="h-11 px-4 rounded-full bg-white shadow-lift border border-ink-100 text-[14px] font-semibold text-saddle-700">Money out · expense</button>
          </div>
        </div>
      )}
      <button type="button" aria-label="Add" onClick={() => setFabOpen((v) => !v)}
        className="fixed right-4 bottom-6 z-30 w-[58px] h-[58px] rounded-[18px] bg-brand-600 text-white inline-flex items-center justify-center shadow-lift">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden
          style={{ transform: fabOpen ? "rotate(45deg)" : "none", transition: "transform .15s" }}><path d="M12 5v14M5 12h14" /></svg>
      </button>
      {expOpen && <ExpenseSheet horses={horses} today={today} onClose={() => setExpOpen(false)} onSaved={() => { setExpOpen(false); router.refresh(); }} />}
    </div>
  );
}

function MonthPlan({ f, prev }: { f: { received: number; pending: number; projected: number; expected: number }; prev: TrendPoint | null }) {
  const total = Math.max(1, f.expected);
  const seg = (n: number) => `${Math.max(0, (n / total) * 100)}%`;
  return (
    <section className="bg-white rounded-2xl border border-ink-100 px-4 py-3">
      <div className="flex items-baseline justify-between">
        <div className="text-[11px] font-bold tracking-wider text-ink-400">THIS MONTH</div>
        <div className="text-[12px] text-ink-500">expected <b className="text-ink-900">{eur(f.expected)}</b></div>
      </div>
      <div className="flex h-3 rounded-full overflow-hidden bg-ink-100 mt-2.5">
        <div className="bg-brand-600" style={{ width: seg(f.received) }} />
        <div className="bg-alert-500" style={{ width: seg(f.pending) }} />
        <div className="bg-ink-300" style={{ width: seg(f.projected) }} />
      </div>
      <div className="grid grid-cols-3 gap-2 mt-2.5">
        <div><div className="text-[16px] font-bold text-brand-800">{eur(f.received)}</div><div className="text-[11px] text-ink-500 flex items-center gap-1"><i className="w-2 h-2 rounded-sm bg-brand-600" />received</div></div>
        <div><div className="text-[16px] font-bold text-alert-700">{eur(f.pending)}</div><div className="text-[11px] text-ink-500 flex items-center gap-1"><i className="w-2 h-2 rounded-sm bg-alert-500" />owed now</div></div>
        <div><div className="text-[16px] font-bold text-ink-700">{eur(f.projected)}</div><div className="text-[11px] text-ink-500 flex items-center gap-1"><i className="w-2 h-2 rounded-sm bg-ink-300" />booked ahead</div></div>
      </div>
      {prev && (prev.revenue > 0 || prev.expenses > 0) && (
        <div className="text-[12px] text-ink-500 mt-2.5 pt-2.5 border-t border-ink-50">
          {prev.label}: in <b className="text-ink-800">{eur(prev.revenue)}</b> · out <b className="text-ink-800">{eur(prev.expenses)}</b> · left <b className="text-ink-800">{eur(prev.revenue - prev.expenses)}</b>
        </div>
      )}
    </section>
  );
}

function Bars({ title, rows, color, empty }: { title: string; rows: Bar[]; color: string; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  const shown = rows.filter((r) => r.amount > 0);
  return (
    <section className="bg-white rounded-2xl border border-ink-100 px-4 py-3">
      <div className="text-[11px] font-bold tracking-wider text-ink-400">{title}</div>
      {shown.length === 0 ? <p className="text-[13px] text-ink-500 mt-2">{empty}</p> : shown.map((r) => (
        <div key={r.name} className="mt-2.5">
          <div className="flex justify-between text-[13.5px]"><span className="font-semibold text-ink-800">{r.name}</span><span className="font-bold text-ink-900">{eur(r.amount)}</span></div>
          <div className="h-[7px] rounded bg-ink-100 mt-1 overflow-hidden"><div className={`h-[7px] ${color}`} style={{ width: `${Math.max(3, (r.amount / max) * 100)}%` }} /></div>
        </div>
      ))}
    </section>
  );
}

function Trend({ points }: { points: TrendPoint[] }) {
  const max = Math.max(1, ...points.flatMap((p) => [p.revenue, p.expenses]));
  return (
    <section className="bg-white rounded-2xl border border-ink-100 px-4 py-3">
      <div className="flex items-baseline justify-between">
        <div className="text-[11px] font-bold tracking-wider text-ink-400">LAST 6 MONTHS</div>
        <div className="text-[11.5px] text-ink-500"><span className="inline-block w-2 h-2 rounded-sm bg-brand-600 mr-1" />in <span className="inline-block w-2 h-2 rounded-sm bg-saddle-300 ml-2 mr-1" />out</div>
      </div>
      <div className="flex items-end gap-2 h-[120px] mt-2">
        {points.map((p) => (
          <div key={p.yearMonth} className="flex-1 flex flex-col items-center gap-1">
            <div className="flex items-end gap-[3px] h-[96px]">
              <div className="w-3 rounded-t bg-brand-600" style={{ height: `${Math.max(2, (p.revenue / max) * 96)}px` }} title={`In ${eur(p.revenue)}`} />
              <div className="w-3 rounded-t bg-saddle-300" style={{ height: `${Math.max(2, (p.expenses / max) * 96)}px` }} title={`Out ${eur(p.expenses)}`} />
            </div>
            <div className="text-[10.5px] font-semibold text-ink-500">{p.label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function OwedList({ owed, onDone }: { owed: OwedClient[]; onDone: () => void }) {
  const [sort, setSort] = useState<"oldest" | "biggest">("oldest");
  const [open, setOpen] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const list = useMemo(() => [...owed].sort((a, b) => sort === "oldest" ? b.oldestDays - a.oldestDays : b.total - a.total), [owed, sort]);

  function settle(cid: string, method: "cash" | "card" | "transfer") {
    setErr(null);
    start(async () => {
      const r = await settleClientAction(cid, method);
      if (!r.ok) { setErr(r.error); return; }
      setPaying(null);
      onDone();
    });
  }

  if (owed.length === 0) return <div className="bg-white rounded-2xl border border-ink-100 p-5 text-[14px] text-ink-600">Nobody owes anything right now.</div>;

  return (
    <>
      <div className="flex gap-1.5">
        {(["oldest", "biggest"] as const).map((s) => (
          <button key={s} type="button" onClick={() => setSort(s)}
            className={`h-9 px-3.5 rounded-full text-[12.5px] font-semibold border ${sort === s ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`}>
            {s === "oldest" ? "Oldest first" : "Biggest first"}
          </button>
        ))}
      </div>
      {err && <p className="text-[13px] text-alert-700 bg-alert-50 rounded-xl px-3 py-2">{err}</p>}
      {list.map((c) => {
        const ini = c.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
        const phone = (c.phone ?? "").replace(/\s+/g, "");
        const ageTone = c.oldestDays >= 14 ? "text-alert-700" : c.oldestDays >= 3 ? "text-saddle-700" : "text-ink-500";
        return (
          <div key={c.clientId} className="bg-white rounded-2xl border border-ink-100 px-3.5 py-3">
            <button type="button" onClick={() => setOpen(open === c.clientId ? null : c.clientId)} className="w-full flex items-center gap-3 text-left">
              <span className="w-9 h-9 shrink-0 rounded-full bg-ink-100 text-ink-700 text-[12.5px] font-bold inline-flex items-center justify-center">{ini}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-semibold text-ink-900 truncate">{c.name}</span>
                <span className="block text-[12px] text-ink-500 truncate">{c.lines.slice(0, 2).map((l) => l.label).join(" · ")}{c.lines.length > 2 ? ` +${c.lines.length - 2}` : ""}</span>
              </span>
              <span className="text-right shrink-0">
                <span className="block text-[16px] font-bold text-alert-800">{eur(c.total)}</span>
                <span className={`block text-[11px] font-semibold ${ageTone}`}>{c.oldestDays === 0 ? "today" : `${c.oldestDays} days`}</span>
              </span>
            </button>
            {open === c.clientId && (
              <div className="mt-2 border-t border-ink-50 pt-2">
                {c.lines.map((l) => (
                  <div key={`${l.kind}-${l.id}`} className="flex justify-between text-[13px] py-1">
                    <span className="text-ink-700">{l.label} · {dayLabel(l.date)}</span><span className="font-semibold">{eur(l.owed)}</span>
                  </div>
                ))}
              </div>
            )}
            {paying === c.clientId ? (
              <div className="mt-2.5">
                <div className="text-[12px] text-ink-500 mb-1.5">Paid {eur(c.total)} — how?</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(["cash", "card", "transfer"] as const).map((m) => (
                    <button key={m} type="button" disabled={busy} onClick={() => settle(c.clientId, m)}
                      className="h-10 rounded-xl bg-brand-600 text-white text-[13px] font-semibold capitalize disabled:opacity-50">{m}</button>
                  ))}
                  <button type="button" onClick={() => setPaying(null)} className="h-10 rounded-xl bg-ink-50 text-[13px] font-semibold text-ink-600">Cancel</button>
                </div>
              </div>
            ) : (
              <div className="flex gap-1.5 mt-2.5">
                <button type="button" onClick={() => setPaying(c.clientId)} className="flex-1 h-10 rounded-xl bg-brand-600 text-white text-[13px] font-semibold">Mark all paid</button>
                {phone ? (
                  <a href={`sms:${phone}`} className="flex-1 h-10 rounded-xl bg-ink-50 text-brand-700 text-[13px] font-semibold inline-flex items-center justify-center">SMS</a>
                ) : <span className="flex-1 h-10 rounded-xl bg-ink-50 text-ink-400 text-[13px] font-semibold inline-flex items-center justify-center">No phone</span>}
                <Link href={`/dashboard/clients/${c.clientId}`} className="h-10 px-3.5 rounded-xl bg-ink-50 text-brand-700 text-[13px] font-semibold inline-flex items-center justify-center">Open ›</Link>
              </div>
            )}
          </div>
        );
      })}
      <p className="text-[12px] text-ink-500 px-1">Paid only part? Open the client and record that amount — it fills the oldest items first.</p>
    </>
  );
}

function Activity({ rows, onChanged }: { rows: ActivityRow[]; onChanged: () => void }) {
  const [f, setF] = useState<"all" | "in" | "out">("all");
  const [busy, start] = useTransition();
  const shown = rows.filter((r) => f === "all" || r.type === f);
  const days = useMemo(() => {
    const m = new Map<string, ActivityRow[]>();
    for (const r of shown) { const a = m.get(r.date) ?? []; a.push(r); m.set(r.date, a); }
    return Array.from(m.entries());
  }, [shown]);
  const totalIn = shown.filter((r) => r.type === "in").reduce((s, r) => s + r.amount, 0);
  const totalOut = shown.filter((r) => r.type === "out").reduce((s, r) => s + r.amount, 0);

  function delExpense(id: string) {
    if (!confirm("Delete this expense?")) return;
    start(async () => {
      const r = await deleteExpenseAction(id);
      if (!r.ok) alert(r.error); else onChanged();
    });
  }

  return (
    <>
      <div className="flex gap-1.5 flex-wrap">
        {([["all", "All"], ["in", "Money in"], ["out", "Money out"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setF(k)}
            className={`h-9 px-3.5 rounded-full text-[12.5px] font-semibold border ${f === k ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`}>{l}</button>
        ))}
        <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-500">Money in <ExportPdfButton basePath="/dashboard/payments/export" /></span>
        <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-500">Money out <ExportPdfButton basePath="/dashboard/expenses/export" /></span>
      </div>
      <div className="text-[12.5px] text-ink-500 px-1">In {eur(totalIn)} · out {eur(totalOut)}</div>
      {days.length === 0 && <div className="bg-white rounded-2xl border border-ink-100 p-5 text-[14px] text-ink-600">Nothing recorded this month.</div>}
      {days.map(([d, rs]) => {
        const net = rs.reduce((s, r) => s + (r.type === "in" ? r.amount : -r.amount), 0);
        return (
          <div key={d} className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
            <div className="flex justify-between px-4 py-2 bg-ink-50/60 text-[12.5px] font-bold"><span>{dayLabel(d)}</span><span className="text-ink-500">{net >= 0 ? "+" : "−"}{eur(Math.abs(net))}</span></div>
            {rs.map((r) => (
              <div key={r.key} className="flex items-center gap-2.5 px-4 py-2.5 border-t border-ink-50">
                <span className={`w-7 h-7 shrink-0 rounded-full inline-flex items-center justify-center text-[14px] font-bold ${r.type === "in" ? "bg-brand-100 text-brand-800" : "bg-saddle-100 text-saddle-800"}`}>{r.type === "in" ? "+" : "−"}</span>
                <span className="flex-1 min-w-0">
                  {r.clientId ? (
                    <Link href={`/dashboard/clients/${r.clientId}`} className="block text-[14px] font-semibold text-ink-900 truncate hover:underline">{r.title}</Link>
                  ) : <span className="block text-[14px] font-semibold text-ink-900 truncate">{r.title}</span>}
                  <span className="block text-[12px] text-ink-500 truncate">{r.sub}</span>
                </span>
                <span className={`text-[14.5px] font-bold shrink-0 ${r.type === "in" ? "text-brand-800" : "text-saddle-800"}`}>{eur(r.amount)}</span>
                {r.payment ? (
                  <span className="shrink-0"><PaymentRowActions payment={r.payment} /></span>
                ) : (
                  <button type="button" disabled={busy} onClick={() => delExpense(r.id)} aria-label="Delete expense" className="shrink-0 text-[12px] text-ink-400 hover:text-alert-700 px-1">✕</button>
                )}
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}

function ExpenseSheet({ horses, today, onClose, onSaved }: { horses: Array<{ id: string; name: string }>; today: string; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState("");
  const [cat, setCat] = useState("");
  const [horse, setHorse] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const chip = (on: boolean) => `h-9 px-3.5 rounded-full text-[13px] font-semibold border ${on ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`;

  function save() {
    setErr(null);
    start(async () => {
      const r = await addExpenseQuickAction({ category: cat, amount: Number(amount.replace(",", ".")), date, horseId: horse || null, note });
      if (!r.ok) { setErr(r.error); return; }
      onSaved();
    });
  }

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="New expense">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-ink-900/40" />
      <div className="absolute inset-x-0 bottom-0 md:inset-auto md:left-1/2 md:top-16 md:-translate-x-1/2 md:w-[520px] bg-white rounded-t-[22px] md:rounded-2xl max-h-[92dvh] flex flex-col">
        <div className="px-4 pt-3 pb-2 border-b border-ink-100 flex items-center justify-between">
          <div className="font-serif text-[20px] font-semibold text-ink-900">Money out</div>
          <button type="button" onClick={onClose} className="h-9 px-3 rounded-full bg-ink-50 text-[13px] font-semibold text-ink-700">Close</button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-4">
          <label className="flex items-baseline gap-2 border-b-2 border-brand-700 pb-1.5">
            <span className="text-[28px] font-bold text-ink-400">€</span>
            <input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" aria-label="Amount"
              className="flex-1 min-w-0 text-[32px] font-bold outline-none bg-transparent text-ink-900" />
          </label>
          <div>
            <div className="text-[11px] font-bold tracking-wider text-ink-400 mb-1.5">FOR WHAT</div>
            <div className="flex flex-wrap gap-1.5">
              {EXP_CATS.map(([k, l]) => <button key={k} type="button" onClick={() => setCat(k)} className={chip(cat === k)}>{l}</button>)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold tracking-wider text-ink-400 mb-1.5">HORSE (OPTIONAL)</div>
            <div className="flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-1">
              <button type="button" onClick={() => setHorse("")} className={chip(horse === "")}>Whole stable</button>
              {horses.map((h) => <button key={h.id} type="button" onClick={() => setHorse(h.id)} className={chip(horse === h.id)}>{h.name}</button>)}
            </div>
          </div>
          <div className="grid grid-cols-[1fr_1.4fr] gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 rounded-xl border border-ink-200 px-3 text-[15px]" />
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note, e.g. 20 bales" className="h-11 rounded-xl border border-ink-200 px-3 text-[15px]" />
          </div>
          {err && <p className="text-[13px] text-alert-700 bg-alert-50 rounded-xl px-3 py-2">{err}</p>}
        </div>
        <div className="px-4 pt-2 pb-[max(16px,env(safe-area-inset-bottom))] border-t border-ink-100">
          <button type="button" disabled={busy} onClick={save} className="w-full h-12 rounded-2xl bg-brand-700 text-white text-[15px] font-semibold disabled:opacity-50">{busy ? "Saving…" : "Save expense"}</button>
        </div>
      </div>
    </div>
  );
}
