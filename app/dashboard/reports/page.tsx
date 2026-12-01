// Reports (2026-12-01 refresh): trainer hours + horse use for a month,
// in the Money look. Same data as before (trainerMonthly, horseUtilization).

import Link from "next/link";
import { requirePageRole } from "@/lib/auth/redirects";
import { trainerMonthly, horseUtilization } from "@/services/reports";
import { MoneySubHeader, shiftYm, ymLabel, eur0 } from "@/components/finance/money-subheader";

export const dynamic = "force-dynamic";

function currentYearMonth(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
}

const STATUS: Record<string, { label: string; cls: string }> = {
  idle:  { label: "Not used", cls: "bg-alert-50 text-alert-700" },
  under: { label: "Light", cls: "bg-saddle-50 text-saddle-700" },
  ok:    { label: "Good", cls: "bg-brand-50 text-brand-700" },
  over:  { label: "Overworked", cls: "bg-alert-50 text-alert-700" },
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: { period?: string };
}) {
  await requirePageRole("owner");
  const period = /^\d{4}-\d{2}$/.test(searchParams.period ?? "")
    ? (searchParams.period as string)
    : currentYearMonth();

  const [trainers, horses] = await Promise.all([
    trainerMonthly(period),
    horseUtilization(period),
  ]);

  const totalLessons = trainers.reduce((acc, t) => acc + t.lessons, 0);
  const totalHours   = trainers.reduce((acc, t) => acc + t.hours,   0);
  const totalRevenue = trainers.reduce((acc, t) => acc + t.revenue, 0);
  const maxHorseHours = Math.max(1, ...horses.map((h) => h.hours));

  return (
    <div className="flex flex-col gap-4 md:max-w-3xl md:mx-auto md:w-full pb-24">
      <MoneySubHeader
        title="Reports"
        month={{ label: ymLabel(period), prevHref: `/dashboard/reports?period=${shiftYm(period, -1)}`, nextHref: `/dashboard/reports?period=${shiftYm(period, 1)}` }}
        stats={[
          { label: "Lessons", value: String(totalLessons) },
          { label: "Hours", value: totalHours.toFixed(1) },
          { label: "Lesson revenue", value: eur0(totalRevenue) },
        ]}
      />

      <section className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
        <div className="flex items-baseline justify-between px-4 pt-3 pb-1.5">
          <div className="text-[11px] font-bold tracking-wider text-ink-400">TRAINER HOURS</div>
          <div className="text-[11.5px] text-ink-400">for payroll</div>
        </div>
        {trainers.length === 0 ? (
          <p className="px-4 pb-4 text-[13px] text-ink-500">No lessons this month.</p>
        ) : trainers.map((t) => (
          <div key={t.trainer_id ?? "unassigned"} className="flex items-center gap-3 px-4 py-2.5 border-t border-ink-50">
            <div className="flex-1 min-w-0">
              <div className="text-[14.5px] font-semibold text-ink-900 truncate">{t.trainer_name}</div>
              <div className="text-[12px] text-ink-500">{t.lessons} lesson{t.lessons === 1 ? "" : "s"} · {eur0(t.revenue)}</div>
            </div>
            <div className="text-[18px] font-bold text-ink-900 tabular-nums">{t.hours.toFixed(1)} h</div>
          </div>
        ))}
      </section>

      <section className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
        <div className="flex items-baseline justify-between px-4 pt-3 pb-1.5">
          <div className="text-[11px] font-bold tracking-wider text-ink-400">HORSE USE</div>
          <Link href="/dashboard/horses" className="text-[12px] font-semibold text-brand-700">Horses ›</Link>
        </div>
        {horses.length === 0 ? (
          <p className="px-4 pb-4 text-[13px] text-ink-500">No horses on the roster.</p>
        ) : horses.map((h) => {
          const s = STATUS[h.status] ?? STATUS.ok;
          return (
            <Link key={h.horse_id} href={`/dashboard/horses/${h.horse_id}`} className="block px-4 py-2.5 border-t border-ink-50 hover:bg-ink-50/50">
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-[14.5px] font-semibold text-ink-900 truncate">{h.horse_name}</div>
                  <div className="text-[12px] text-ink-500">
                    {h.lessons} lesson{h.lessons === 1 ? "" : "s"} · {h.hours.toFixed(1)} h · last {h.last_used ? new Date(h.last_used).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/Vilnius" }) : "—"}
                  </div>
                </div>
                <span className={`shrink-0 text-[11px] font-bold px-2 py-1 rounded-full ${s.cls}`}>{s.label}</span>
              </div>
              <div className="h-1.5 rounded bg-ink-100 mt-2 overflow-hidden">
                <div className="h-1.5 bg-brand-600" style={{ width: `${Math.max(2, (h.hours / maxHorseHours) * 100)}%` }} />
              </div>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
