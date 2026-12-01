// Money (2026-12-01) — Finance + Payments + Expenses in one screen.
// ?period=YYYY-MM picks the month, ?tab=owed|activity the section.
// ?detailed=1 keeps the previous full finance breakdown reachable.
//
// Numbers come from the same services as before (getMonthFinancials,
// getMonthForecast, the client "Owes" rules, payments, expenses).

import { requireBusinessAccount } from "@/lib/auth/redirects";
import { getMonthFinancials, getRevenueTrend, getMonthInsight } from "@/services/finance";
import { getMonthForecast, getMonthForecastItems } from "@/services/billing";
import { ensureBoardingForCurrentMonth, listOutstandingBoardingCharges } from "@/services/boarding";
import { getOwedByClient, getMonthActivity, getMoneyTrend } from "@/services/moneyHub";
import { listClients } from "@/services/clients";
import { listHorses } from "@/services/horses";
import { getCalendar } from "@/services/lessons";
import { FinanceShell } from "@/components/finance/finance-shell";
import { ForecastStrip } from "@/components/finance/forecast-strip";
import { MonthInsight } from "@/components/finance/month-insight";
import { MoneyHub } from "@/components/finance/money-hub";
import { CreatePaymentPanel } from "@/components/payments/create-payment-form";
import { MoneySubHeader, shiftYm, ymLabel, eur0 } from "@/components/finance/money-subheader";

export const dynamic = "force-dynamic";

const EXP_LABEL: Record<string, string> = {
  feed: "Feed", hay: "Hay", bedding: "Bedding", supplements: "Supplements", vet: "Vet", farrier: "Farrier",
  tack: "Tack", equipment: "Equipment", repair: "Repairs", maintenance: "Maintenance", insurance: "Insurance",
  competition: "Competition", transport: "Transport", utilities: "Utilities", registration: "Registration", staff: "Staff", other: "Other",
};

function currentYearMonth(): string {
  const k = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius", year: "numeric", month: "2-digit" }).format(new Date());
  return k.slice(0, 7);
}
function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function FinancePage({
  searchParams,
}: {
  searchParams: { period?: string; tab?: string; detailed?: string };
}) {
  await requireBusinessAccount("owner");

  // Make sure this month's boarding charges exist before we tally finance.
  await ensureBoardingForCurrentMonth();

  const period = /^\d{4}-\d{2}$/.test(searchParams.period ?? "")
    ? (searchParams.period as string)
    : currentYearMonth();

  // ---- previous full breakdown, still one tap away ----
  if (searchParams.detailed === "1") {
    const [data, trend, forecast, forecastItems, insight] = await Promise.all([
      getMonthFinancials(period),
      getRevenueTrend(period, 6),
      getMonthForecast(period),
      getMonthForecastItems(period),
      getMonthInsight(period),
    ]);
    return (
      <div className="flex flex-col gap-5 pb-24">
        <MoneySubHeader
          title="Full breakdown"
          back={`/dashboard/finance?period=${period}`}
          month={{ label: ymLabel(period), prevHref: `/dashboard/finance?detailed=1&period=${shiftYm(period, -1)}`, nextHref: `/dashboard/finance?detailed=1&period=${shiftYm(period, 1)}` }}
          stats={[
            { label: "In", value: eur0(data.revenue.total) },
            { label: "Out", value: eur0(data.expenses.total) },
            { label: "Left", value: eur0(data.net), tone: data.net < 0 ? "neg" : "pos" },
          ]}
        />
        <ForecastStrip forecast={forecast} breakdown={forecastItems} />
        <MonthInsight insight={insight} />
        <FinanceShell data={data} trend={trend} hideHero />
      </div>
    );
  }

  const now = new Date();
  const from = new Date(now.getTime() - 60 * 86400000).toISOString();
  const to = new Date(now.getTime() + 60 * 86400000).toISOString();

  const [fin, forecast, owed, activity, trend, clients, lessons, horses, outstanding] = await Promise.all([
    getMonthFinancials(period),
    getMonthForecast(period).catch(() => ({ received: 0, pending: 0, projected: 0, expected: 0 })),
    getOwedByClient().catch(() => []),
    getMonthActivity(period).catch(() => []),
    getMoneyTrend(period, 6).catch(() => []),
    listClients({ activeOnly: true }).catch(() => []),
    getCalendar(from, to).catch(() => []),
    listHorses().catch(() => []),
    listOutstandingBoardingCharges().catch(() => []),
  ]);

  const income = [
    { name: "Lessons", amount: fin.revenue.byCategory.lessons },
    { name: "Packages", amount: fin.revenue.byCategory.packages },
    { name: "Boarding", amount: fin.revenue.byCategory.boarding },
    { name: "Other", amount: fin.revenue.byCategory.uncategorized },
  ].sort((a, b) => b.amount - a.amount);
  const costs = [...fin.expenses.byCategory]
    .sort((a, b) => b.amount - a.amount)
    .map((c) => ({ name: EXP_LABEL[c.category] ?? c.category, amount: c.amount }));

  const tab = searchParams.tab === "owed" ? "owed" : searchParams.tab === "activity" ? "activity" : "overview";
  const [py, pm] = period.split("-").map(Number);
  const monthLabel = new Date(Date.UTC(py, pm - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const keepTab = tab === "overview" ? "" : `&tab=${tab}`;

  return (
    <MoneyHub
      initialTab={tab}
      monthLabel={monthLabel}
      prevHref={`/dashboard/finance?period=${shiftMonth(period, -1)}${keepTab}`}
      nextHref={`/dashboard/finance?period=${shiftMonth(period, 1)}${keepTab}`}
      inTotal={fin.revenue.total}
      outTotal={fin.expenses.total}
      expected={forecast.expected}
      forecast={forecast}
      owed={owed}
      activity={activity}
      income={income}
      costs={costs}
      trend={trend}
      horses={(horses ?? []).filter((h) => h.active).map((h) => ({ id: h.id, name: h.name }))}
      today={today}
      paymentPanel={
        <CreatePaymentPanel
          clients={clients ?? []}
          lessons={lessons ?? []}
          horses={(horses ?? []).map((h) => ({ id: h.id, name: h.name }))}
          outstanding={(outstanding ?? []).map((c) => ({
            id: c.id,
            horse_id: c.horse_id,
            owner_client_id: c.owner_client_id,
            period_label: c.period_label,
            period_start: c.period_start,
            amount: c.amount,
            paid_amount: c.paid_amount,
          }))}
        />
      }
    />
  );
}
