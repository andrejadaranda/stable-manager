// Green header for the Money sub-pages (Invoices, Reports, Horse
// profitability, Full breakdown) — same look as the Money hub, with a
// clear "‹ Money" back link and an optional month switcher.

import Link from "next/link";

export function MoneySubHeader({
  title,
  subtitle,
  back = "/dashboard/finance",
  backLabel = "Money",
  month,
  stats,
  children,
}: {
  title: string;
  subtitle?: string;
  back?: string;
  backLabel?: string;
  month?: { label: string; prevHref: string; nextHref: string };
  stats?: Array<{ label: string; value: string; tone?: "neg" | "pos" }>;
  children?: React.ReactNode;
}) {
  return (
    <header className="-mx-4 -mt-2 md:mx-0 md:mt-0 bg-brand-700 text-white px-4 pt-3 pb-4 rounded-b-[22px] md:rounded-3xl">
      <Link href={back} className="text-[13px] text-brand-200 hover:text-white">‹ {backLabel}</Link>
      <div className="flex items-center gap-2 mt-1.5">
        {month && <Link href={month.prevHref} aria-label="Previous month" className="w-8 h-8 shrink-0 rounded-lg border border-white/25 inline-flex items-center justify-center">‹</Link>}
        <div className="flex-1 min-w-0">
          <h1 className="font-serif text-[23px] font-semibold leading-tight truncate">{title}</h1>
          {(month || subtitle) && <div className="text-[12.5px] text-brand-200 truncate">{month ? month.label : subtitle}</div>}
        </div>
        {month && <Link href={month.nextHref} aria-label="Next month" className="w-8 h-8 shrink-0 rounded-lg border border-white/25 inline-flex items-center justify-center">›</Link>}
      </div>
      {month && subtitle && <div className="text-[12px] text-brand-200 mt-1.5">{subtitle}</div>}
      {stats && stats.length > 0 && (
        <div className={`grid gap-2 mt-3 ${stats.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl bg-white/10 px-3 py-2 min-w-0">
              <div className="text-[11px] text-brand-200 truncate">{s.label}</div>
              <div className={`text-[18px] font-bold truncate ${s.tone === "neg" ? "text-alert-200" : s.tone === "pos" ? "text-brand-100" : ""}`}>{s.value}</div>
            </div>
          ))}
        </div>
      )}
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export function shiftYm(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export function ymLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
export const eur0 = (n: number) => `${n < 0 ? "−" : ""}€${Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
