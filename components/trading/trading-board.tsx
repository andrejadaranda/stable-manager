"use client";

// Private horse trading ledger UI (2026-12-02).

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { TradingBoard, TradeRow } from "@/services/horseTrading";
import {
  addTripAction, deleteTripAction, addPurchaseAction, addTradeCostAction,
  markSoldAction, undoSaleAction, deleteTradeAction, setUpkeepAction, type TradeActionResult,
} from "@/app/dashboard/trading/actions";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const d = (s: string | null) => {
  if (!s) return "—";
  const [y, m, dd] = s.split("-").map(Number);
  return `${dd} ${MONTHS[m - 1]} ${y}`;
};
const eur = (n: number) => {
  const neg = n < 0;
  const v = Math.abs(n);
  const s = Number.isInteger(v) ? v.toLocaleString("en-US") : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${neg ? "−" : ""}€${s}`;
};

const COST_CATEGORIES: [string, string][] = [
  ["equipment", "Gear / inventory"], ["tack", "Tack (saddle, bridle…)"], ["vet", "Vet"], ["farrier", "Farrier"],
  ["transport", "Transport"], ["feed", "Extra feed"], ["supplements", "Supplements"],
  ["registration", "Papers"], ["competition", "Competition"], ["insurance", "Insurance"], ["other", "Other"],
];

type Sheet = null | "trip" | "buy" | { kind: "cost" | "sell" | "keep"; trade: TradeRow };

export function TradingBoardView({ board, today, openSheet }: { board: TradingBoard; today: string; openSheet: "trip" | "buy" | null }) {
  const [sheet, setSheet] = useState<Sheet>(openSheet);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<"stock" | "sold" | "trips">("stock");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function run(p: Promise<TradeActionResult>, close = true) {
    setErr(null);
    start(async () => {
      const r = await p;
      if (!r.ok) { setErr(r.error); return; }
      if (close) setSheet(null);
      router.refresh();
    });
  }
  const submit = (fn: (fd: FormData) => Promise<TradeActionResult>) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(fn(new FormData(e.currentTarget)));
  };

  const stock = board.trades.filter((t) => t.salePrice == null);
  const sold = board.trades.filter((t) => t.salePrice != null);
  const list = tab === "stock" ? stock : sold;

  return (
    <div className="-mx-4 -mt-2 md:mx-auto md:mt-0 md:max-w-3xl md:w-full pb-28">
      <header className="bg-brand-700 text-white px-4 pt-4 pb-4 rounded-b-[22px] md:rounded-3xl">
        <div className="text-[11px] font-bold tracking-wider text-brand-200">ONLY YOU CAN SEE THIS</div>
        <h1 className="font-serif font-semibold text-[26px] leading-tight mt-0.5">Horse trading</h1>
        <div className="grid grid-cols-3 gap-2 mt-3">
          <Stat label="In stock" value={String(board.stats.inStock)} />
          <Stat label="Money in them" value={eur(board.stats.investedInStock)} />
          <Stat label="Profit on sold" value={eur(board.stats.realized)} tone={board.stats.realized < 0 ? "neg" : "pos"} />
        </div>
        <div className="flex gap-2 mt-3">
          <button onClick={() => { setErr(null); setSheet("buy"); }} className="flex-1 h-11 rounded-2xl bg-white text-brand-800 text-[14.5px] font-semibold">+ Bought a horse</button>
          <button onClick={() => { setErr(null); setSheet("trip"); }} className="flex-1 h-11 rounded-2xl bg-white/10 border border-white/20 text-[14.5px] font-semibold">+ Viewing trip</button>
        </div>
      </header>

      <div className="px-4 md:px-0 mt-4 flex gap-2">
        {([["stock", `In stock · ${stock.length}`], ["sold", `Sold · ${sold.length}`], ["trips", `Trips · ${board.trips.length}`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`h-9 px-3.5 rounded-full text-[13px] font-semibold ${tab === k ? "bg-brand-700 text-white" : "bg-white border border-ink-100 text-ink-700"}`}>{l}</button>
        ))}
      </div>

      <div className="px-4 md:px-0 mt-3 flex flex-col gap-3">
        {tab !== "trips" && list.length === 0 && (
          <div className="bg-white rounded-2xl border border-ink-100 p-5 text-[14px] text-ink-600">
            {tab === "stock" ? "No horses in stock. Tap “Bought a horse” when you buy one — it is added to Horses too." : "Nothing sold yet."}
          </div>
        )}

        {tab !== "trips" && list.map((t) => {
          const open = openId === t.id;
          return (
            <article key={t.id} className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
              <button onClick={() => setOpenId(open ? null : t.id)} className="w-full text-left px-4 py-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-[16px] font-semibold text-ink-900 truncate">{t.name}</div>
                  <div className="text-[12.5px] text-ink-500">
                    {t.salePrice == null ? `Bought ${d(t.purchasedOn)} · ${t.daysOwned} days` : `Sold ${d(t.soldOn)} · kept ${t.daysOwned} days`}
                  </div>
                </div>
                <div className="text-right">
                  <div className={`text-[18px] font-bold tabular-nums ${t.result < 0 ? "text-alert-700" : "text-brand-800"}`}>{eur(t.result)}</div>
                  <div className="text-[11px] text-ink-400">{t.salePrice == null ? "so far" : "profit"}</div>
                </div>
              </button>

              {open && (
                <div className="px-4 pb-4 border-t border-ink-50">
                  <dl className="mt-2 text-[13.5px]">
                    <Line k={`Bought${t.seller ? ` from ${t.seller}` : ""}`} v={`−${eur(t.purchasePrice)}`} />
                    {t.tripShare > 0 && <Line k={`Trip share · ${t.tripTitle}`} v={`−${eur(t.tripShare)}`} />}
                    <Line k={`Keep · €${t.monthlyUpkeep}/month (auto)`} v={`−${eur(t.upkeepTotal)}`} />
                    <Line k={`Farrier & vet from calendar (${t.care.length})`} v={`−${eur(t.careTotal)}`} />
                    <Line k={`Other costs (${t.costs.length})`} v={`−${eur(t.costsTotal)}`} />
                    <Line k={`Earned in lessons (${t.lessons})`} v={`+${eur(t.earned)}`} good />
                    {t.salePrice != null && <Line k={`Sold${t.buyer ? ` to ${t.buyer}` : ""}`} v={`+${eur(t.salePrice)}`} good />}
                    <div className="flex justify-between pt-2 mt-1 border-t border-ink-100 font-bold">
                      <span>{t.salePrice == null ? "Result so far" : "Profit"}</span>
                      <span className={t.result < 0 ? "text-alert-700" : "text-brand-800"}>{eur(t.result)}</span>
                    </div>
                    {t.salePrice == null && (
                      <p className="text-[12px] text-ink-500 mt-1">To break even, sell for at least {eur(Math.max(0, t.invested - t.earned))}.</p>
                    )}
                  </dl>

                  {t.costs.length + t.care.length > 0 && (
                    <div className="mt-3 rounded-xl bg-ink-50/60 px-3 py-2">
                      {[...t.care, ...t.costs].sort((a, b) => (a.date < b.date ? 1 : -1)).map((c) => (
                        <div key={c.id} className="flex justify-between text-[12.5px] py-0.5">
                          <span className="text-ink-600 truncate">{d(c.date)} · {c.label}</span>
                          <span className="tabular-nums">{eur(c.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 mt-3">
                    <button onClick={() => { setErr(null); setSheet({ kind: "cost", trade: t }); }} className="h-10 rounded-xl bg-saddle-50 text-saddle-800 text-[13.5px] font-semibold">+ Add cost</button>
                    {t.salePrice == null ? (
                      <button onClick={() => { setErr(null); setSheet({ kind: "sell", trade: t }); }} className="h-10 rounded-xl bg-brand-700 text-white text-[13.5px] font-semibold">Mark sold</button>
                    ) : (
                      <button disabled={pending} onClick={() => run(undoSaleAction(t.id), false)} className="h-10 rounded-xl border border-ink-200 text-[13.5px] font-semibold text-ink-700">Undo sale</button>
                    )}
                  </div>
                  <button onClick={() => { setErr(null); setSheet({ kind: "keep", trade: t }); }} className="w-full mt-2 h-9 rounded-xl text-[12.5px] font-semibold text-ink-600 bg-ink-50">
                    Monthly keep: €{t.monthlyUpkeep} · change
                  </button>
                  <div className="flex justify-between mt-3 text-[12.5px]">
                    {t.horseId ? <a href={`/dashboard/horses/${t.horseId}`} className="font-semibold text-brand-700">Open horse profile ›</a> : <span />}
                    <button disabled={pending} onClick={() => { if (window.confirm(`Remove ${t.name} from trading? The horse stays in Horses.`)) run(deleteTradeAction(t.id), false); }} className="text-ink-400">Remove</button>
                  </div>
                </div>
              )}
            </article>
          );
        })}

        {tab === "trips" && (
          board.trips.length === 0 ? (
            <div className="bg-white rounded-2xl border border-ink-100 p-5 text-[14px] text-ink-600">No trips yet. Add a viewing trip with its cost — when you buy horses on it, the cost is split between them.</div>
          ) : (
            <div className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
              {board.trips.map((tr, i) => (
                <div key={tr.id} className={`px-4 py-3 flex items-center gap-3 ${i ? "border-t border-ink-50" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold text-ink-900 truncate">{tr.title}</div>
                    <div className="text-[12.5px] text-ink-500 truncate">
                      {d(tr.trip_on)} · {tr.horses.length ? `bought ${tr.horses.join(", ")}` : "nothing bought"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[15px] font-bold tabular-nums">{eur(tr.cost)}</div>
                    {tr.horses.length > 1 && <div className="text-[11px] text-ink-400">{eur(Math.round((tr.cost / tr.horses.length) * 100) / 100)} each</div>}
                  </div>
                  <button aria-label="Delete trip" disabled={pending} onClick={() => { if (window.confirm(`Delete trip “${tr.title}”?`)) run(deleteTripAction(tr.id), false); }} className="text-ink-300 text-[18px] px-1">×</button>
                </div>
              ))}
            </div>
          )
        )}
        {tab === "trips" && board.stats.emptyTrips > 0 && (
          <p className="text-[12px] text-ink-500 px-1">Trips where nothing was bought ({eur(board.stats.emptyTrips)}) are taken off “Profit on sold”.</p>
        )}
      </div>

      {sheet && (
        <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center">
          <button aria-label="Close" className="absolute inset-0 bg-black/40" onClick={() => setSheet(null)} />
          <div className="relative w-full md:max-w-md bg-white rounded-t-3xl md:rounded-3xl p-5 pb-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[19px] font-semibold text-ink-900">
                {sheet === "trip" ? "Viewing trip" : sheet === "buy" ? "Bought a horse" : sheet.kind === "cost" ? `Cost · ${sheet.trade.name}` : sheet.kind === "keep" ? `Monthly keep · ${sheet.trade.name}` : `Sold · ${sheet.trade.name}`}
              </h2>
              <button onClick={() => setSheet(null)} className="w-9 h-9 rounded-full bg-ink-50 text-ink-500">✕</button>
            </div>

            {sheet === "trip" && (
              <form onSubmit={submit(addTripAction)} className="flex flex-col gap-3">
                <Field label="Where / what"><input name="title" required placeholder="e.g. Kaunas — 2 Žemaitukai" className={inp} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Date"><input name="trip_on" type="date" defaultValue={today} className={inp} /></Field>
                  <Field label="Trip cost €"><input name="cost" inputMode="decimal" placeholder="20" className={inp} /></Field>
                </div>
                <Field label="Note (optional)"><input name="notes" placeholder="Fuel, food, ferry…" className={inp} /></Field>
                <Submit pending={pending} label="Save trip" />
              </form>
            )}

            {sheet === "buy" && <BuyForm board={board} today={today} pending={pending} onSubmit={submit(addPurchaseAction)} />}

            {sheet !== "trip" && sheet !== "buy" && sheet.kind === "cost" && (
              <form onSubmit={submit(addTradeCostAction)} className="flex flex-col gap-3">
                <input type="hidden" name="trade_id" value={sheet.trade.id} />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Amount €"><input name="amount" inputMode="decimal" required autoFocus className={inp} /></Field>
                  <Field label="Date"><input name="date" type="date" defaultValue={today} className={inp} /></Field>
                </div>
                <Field label="Type">
                  <select name="category" defaultValue="other" className={inp}>
                    {COST_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </Field>
                <Field label="What for (optional)"><input name="label" placeholder="e.g. vet check, passport" className={inp} /></Field>
                <p className="text-[12px] text-ink-500">Also saved in Money as an expense for this horse. Farrier and vet visits come in automatically from the calendar — no need to add them here.</p>
                <Submit pending={pending} label="Add cost" />
              </form>
            )}

            {sheet !== "trip" && sheet !== "buy" && sheet.kind === "sell" && (
              <form onSubmit={submit(markSoldAction)} className="flex flex-col gap-3">
                <input type="hidden" name="trade_id" value={sheet.trade.id} />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Sold for €"><input name="sale_price" inputMode="decimal" required autoFocus className={inp} /></Field>
                  <Field label="Date"><input name="sold_on" type="date" defaultValue={today} className={inp} /></Field>
                </div>
                <Field label="Buyer (optional)"><input name="buyer" className={inp} /></Field>
                <p className="text-[12px] text-ink-500">Break-even price: {eur(Math.max(0, sheet.trade.invested - sheet.trade.earned))}. The horse moves to Departed in Horses.</p>
                <Submit pending={pending} label="Mark sold" />
              </form>
            )}

            {sheet !== "trip" && sheet !== "buy" && sheet.kind === "keep" && (
              <form onSubmit={submit(setUpkeepAction)} className="flex flex-col gap-3">
                <input type="hidden" name="trade_id" value={sheet.trade.id} />
                <Field label="Keep per month € (hay, bedding…)"><input name="monthly_upkeep" inputMode="decimal" defaultValue={String(sheet.trade.monthlyUpkeep)} autoFocus className={inp} /></Field>
                <p className="text-[12px] text-ink-500">Counted automatically for every day you own the horse.</p>
                <Submit pending={pending} label="Save" />
              </form>
            )}

            {err && <p className="mt-3 text-[13px] font-semibold text-alert-700">{err}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function BuyForm({ board, today, pending, onSubmit }: { board: TradingBoard; today: string; pending: boolean; onSubmit: (e: React.FormEvent<HTMLFormElement>) => void }) {
  const [existing, setExisting] = useState(false);
  const traded = new Set(board.trades.map((t) => t.horseId));
  const choices = board.horses.filter((h) => !traded.has(h.id));
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="flex gap-2">
        <button type="button" onClick={() => setExisting(false)} className={`flex-1 h-9 rounded-full text-[13px] font-semibold ${!existing ? "bg-brand-700 text-white" : "bg-ink-50 text-ink-700"}`}>New horse</button>
        <button type="button" onClick={() => setExisting(true)} className={`flex-1 h-9 rounded-full text-[13px] font-semibold ${existing ? "bg-brand-700 text-white" : "bg-ink-50 text-ink-700"}`}>Already in Horses</button>
      </div>
      {existing ? (
        <Field label="Horse">
          <select name="horse_id" required className={inp} defaultValue="">
            <option value="" disabled>Choose…</option>
            {choices.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </Field>
      ) : (
        <Field label="Horse name"><input name="name" required className={inp} /></Field>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Price €"><input name="price" inputMode="decimal" required className={inp} /></Field>
        <Field label="Date"><input name="purchased_on" type="date" defaultValue={today} className={inp} /></Field>
      </div>
      <Field label="From trip (cost is split)">
        <select name="trip_id" className={inp} defaultValue={board.trips[0]?.id ?? ""}>
          <option value="">No trip</option>
          {board.trips.map((t) => <option key={t.id} value={t.id}>{t.title} · €{t.cost}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Seller (optional)"><input name="seller" className={inp} /></Field>
        <Field label="Keep €/month"><input name="monthly_upkeep" inputMode="decimal" defaultValue="50" className={inp} /></Field>
      </div>
      {!existing && <p className="text-[12px] text-ink-500">The horse is added to your Horses as a stable horse and can be booked for lessons straight away.</p>}
      <Submit pending={pending} label="Save purchase" />
    </form>
  );
}

const inp = "w-full h-11 rounded-xl border border-ink-200 bg-white px-3 text-[15px] text-ink-900 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[12px] font-semibold text-ink-500">{label}</span>
      {children}
    </label>
  );
}
function Submit({ pending, label }: { pending: boolean; label: string }) {
  return <button type="submit" disabled={pending} className="h-12 rounded-2xl bg-brand-700 text-white text-[15px] font-semibold disabled:opacity-60 mt-1">{pending ? "Saving…" : label}</button>;
}
function Stat({ label, value, tone }: { label: string; value: string; tone?: "neg" | "pos" }) {
  return (
    <div className="rounded-2xl bg-white/10 px-3 py-2.5">
      <div className="text-[11px] text-brand-100/80">{label}</div>
      <div className={`text-[17px] font-bold tabular-nums ${tone === "neg" ? "text-saddle-200" : ""}`}>{value}</div>
    </div>
  );
}
function Line({ k, v, good }: { k: string; v: string; good?: boolean }) {
  return (
    <div className="flex justify-between py-1">
      <span className="text-ink-600 truncate pr-2">{k}</span>
      <span className={`tabular-nums font-semibold ${good ? "text-brand-700" : "text-ink-800"}`}>{v}</span>
    </div>
  );
}
