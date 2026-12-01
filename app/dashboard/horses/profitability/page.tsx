// /dashboard/horses/profitability — per-horse P&L (2026-12-01 refresh in
// the Money look). Same numbers as before: getMonthFinancials().perHorse
// for the month + the two before it.
//
// Owner only — exposes per-horse cost data that staff don't need.

import Link from "next/link";
import { requirePageRole } from "@/lib/auth/redirects";
import { getMonthFinancials, type PerHorseFinancial } from "@/services/finance";
import { MoneySubHeader, shiftYm, ymLabel, eur0 } from "@/components/finance/money-subheader";
import { getHorseLessonWork, type HorseLessonWork } from "@/services/moneyHub";

export const dynamic = "force-dynamic";

function thisYearMonth(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
}
const short = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
};

export default async function PerHorseProfitabilityPage({
  searchParams,
}: {
  searchParams: { period?: string };
}) {
  await requirePageRole("owner");

  const ym = /^\d{4}-\d{2}$/.test(searchParams.period ?? "")
    ? (searchParams.period as string)
    : thisYearMonth();
  const ym1 = shiftYm(ym, -1);
  const ym2 = shiftYm(ym, -2);

  const [thisMonth, prev1, prev2, work0, work1, work2] = await Promise.all([
    getMonthFinancials(ym),
    getMonthFinancials(ym1),
    getMonthFinancials(ym2),
    getHorseLessonWork(ym),
    getHorseLessonWork(ym1),
    getHorseLessonWork(ym2),
  ]);

  // Cash per horse (lesson payments + boarding) + the share of package
  // lessons the horse actually worked that month.
  function merge(fin: PerHorseFinancial[], work: HorseLessonWork[]): Array<PerHorseFinancial & { lessons: number }> {
    const m = new Map<string, PerHorseFinancial & { lessons: number }>();
    for (const r of fin) m.set(r.horseId, { ...r, lessons: 0 });
    for (const w of work) {
      const e = m.get(w.horseId) ?? { horseId: w.horseId, horseName: w.horseName, revenue: 0, expenses: 0, net: 0, lessons: 0 };
      e.lessons = w.lessons;
      e.revenue += w.packageValue;
      e.net = e.revenue - e.expenses;
      m.set(w.horseId, e);
    }
    return Array.from(m.values());
  }
  const cur = merge(thisMonth.perHorse, work0);
  type Row = PerHorseFinancial & { lessons: number };
  const byHorse = new Map<string, { name: string; horseId: string; cur: Row | null; p1: Row | null; p2: Row | null }>();
  function ingest(rows: Row[], slot: "cur" | "p1" | "p2") {
    for (const r of rows) {
      const e = byHorse.get(r.horseId) ?? { name: r.horseName, horseId: r.horseId, cur: null, p1: null, p2: null };
      e.name = r.horseName || e.name;
      e[slot] = r;
      byHorse.set(r.horseId, e);
    }
  }
  ingest(cur, "cur");
  ingest(merge(prev1.perHorse, work1), "p1");
  ingest(merge(prev2.perHorse, work2), "p2");
  const rows = Array.from(byHorse.values()).sort((a, b) => (b.cur?.net ?? 0) - (a.cur?.net ?? 0));

  const totals = {
    revenue: cur.reduce((a, r) => a + r.revenue, 0),
    expenses: cur.reduce((a, r) => a + r.expenses, 0),
    net: cur.reduce((a, r) => a + r.net, 0),
  };
  const maxAbs = Math.max(1, ...rows.flatMap((r) => [r.cur?.net, r.p1?.net, r.p2?.net].map((v) => Math.abs(v ?? 0))));

  return (
    <div className="flex flex-col gap-4 md:max-w-3xl md:mx-auto md:w-full pb-24">
      <MoneySubHeader
        title="Horse profitability"
        month={{ label: ymLabel(ym), prevHref: `/dashboard/horses/profitability?period=${ym1}`, nextHref: `/dashboard/horses/profitability?period=${shiftYm(ym, 1)}` }}
        stats={[
          { label: "Earned", value: eur0(totals.revenue) },
          { label: "Cost", value: eur0(totals.expenses) },
          { label: "Net", value: eur0(totals.net), tone: totals.net < 0 ? "neg" : "pos" },
        ]}
      />

      {rows.length === 0 ? (
        <div className="bg-white rounded-2xl border border-ink-100 p-5 text-[14px] text-ink-600">
          Nothing yet. Lessons need a horse, and expenses need to be tagged to a horse, for this to fill in.
        </div>
      ) : (
        <section className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
          <div className="flex items-baseline justify-between px-4 pt-3 pb-1.5">
            <div className="text-[11px] font-bold tracking-wider text-ink-400">PER HORSE</div>
            <div className="text-[11px] text-ink-400">{short(ym2)} · {short(ym1)} · {short(ym)}</div>
          </div>
          {rows.map((r) => {
            const net = r.cur?.net ?? 0;
            return (
              <Link key={r.horseId} href={`/dashboard/horses/${r.horseId}?tab=money`} className="flex items-center gap-3 px-4 py-3 border-t border-ink-50 hover:bg-ink-50/50">
                <div className="flex-1 min-w-0">
                  <div className="text-[14.5px] font-semibold text-ink-900 truncate">{r.name}</div>
                  <div className="text-[12px] text-ink-500">
                    {r.cur?.lessons ? `${r.cur.lessons} lesson${r.cur.lessons === 1 ? "" : "s"} · ` : ""}earned {eur0(r.cur?.revenue ?? 0)} · cost {eur0(r.cur?.expenses ?? 0)}
                  </div>
                </div>
                <div className="flex items-end gap-[3px] h-8 shrink-0" aria-hidden>
                  {[r.p2?.net, r.p1?.net, r.cur?.net].map((v, i) => (
                    <span key={i} className={`w-2 rounded-sm ${(v ?? 0) < 0 ? "bg-alert-400" : i === 2 ? "bg-brand-600" : "bg-brand-300"}`}
                      style={{ height: `${Math.max(2, (Math.abs(v ?? 0) / maxAbs) * 32)}px` }} />
                  ))}
                </div>
                <div className={`w-20 text-right text-[16px] font-bold tabular-nums ${net < 0 ? "text-alert-700" : "text-brand-800"}`}>{eur0(net)}</div>
              </Link>
            );
          })}
        </section>
      )}

      <p className="text-[12px] text-ink-500 px-1 leading-relaxed">
        Earned = paid single lessons on this horse + its boarding paid + package lessons ridden on it that month (each worth its share of the package price). Cost = expenses tagged to this horse.
      </p>
    </div>
  );
}
