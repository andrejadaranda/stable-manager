// /dashboard/welfare — single-screen workload status for every horse.
//
// This is Longrein's wedge: every other stable software treats welfare
// as a footnote on a horse profile. Here it's a top-level dashboard.
// Owner sees at-risk horses first (over cap → near cap → resting), with
// a 5-bucket counter strip across the top. Filter chips narrow the
// view to "At risk only" / "Resting" / "All".

import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePageRole } from "@/lib/auth/redirects";
import { getWelfareSnapshot, type WelfareState, type HorseWelfareCard, type WelfareSnapshot } from "@/services/welfare";
import { PageHeader, HelpHint } from "@/components/ui";

export const dynamic = "force-dynamic";

const STATE_LABEL: Record<WelfareState, string> = {
  over_cap: "Over cap",
  near_cap: "Near cap",
  resting:  "Resting",
  steady:   "Steady",
  light:    "Light",
};

const STATE_TONE: Record<WelfareState, { bg: string; chip: string; dot: string; text: string }> = {
  over_cap: { bg: "bg-rose-50",    chip: "bg-rose-100 text-rose-800",      dot: "bg-rose-500",    text: "text-rose-800"    },
  near_cap: { bg: "bg-amber-50",   chip: "bg-amber-100 text-amber-800",    dot: "bg-amber-500",   text: "text-amber-800"   },
  resting:  { bg: "bg-sky-50",     chip: "bg-sky-100 text-sky-800",        dot: "bg-sky-500",     text: "text-sky-800"     },
  steady:   { bg: "bg-emerald-50", chip: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500", text: "text-emerald-800" },
  light:    { bg: "bg-emerald-50", chip: "bg-emerald-50 text-emerald-700",  dot: "bg-emerald-300", text: "text-emerald-700" },
};

const STATE_BLURB: Record<WelfareState, string> = {
  over_cap: "At weekly limit — booking blocked unless overridden with a reason.",
  near_cap: "Approaching weekly limit. Plan rest before the cap is hit.",
  resting:  "Hasn't ridden in 7+ days. Healthy if planned, flag if not.",
  steady:   "Comfortably worked, well within weekly limit.",
  light:    "Capacity for more lessons this week.",
};

type Filter = "all" | "at_risk" | "resting" | "available" | "steady" | "light";

export default async function WelfarePage({
  searchParams,
}: {
  searchParams: { filter?: string };
}) {
  const who = await requirePageRole("owner", "employee");
  // 2026-12-01: welfare lives on the Horses hub for stables.
  if (who.accountType !== "personal") redirect("/dashboard/horses?f=attention");
  const snapshot = await getWelfareSnapshot();

  const filter: Filter =
    searchParams.filter === "at_risk"   ? "at_risk"   :
    searchParams.filter === "resting"   ? "resting"   :
    searchParams.filter === "available" ? "available" :
    searchParams.filter === "steady"    ? "steady"    :
    searchParams.filter === "light"     ? "light"     :
    "all";

  const filtered = snapshot.horses.filter((h) => {
    if (filter === "at_risk")   return h.state === "over_cap" || h.state === "near_cap";
    if (filter === "resting")   return h.state === "resting";
    if (filter === "steady")    return h.state === "steady";
    if (filter === "light")     return h.state === "light";
    if (filter === "available") return h.state === "steady"   || h.state === "light";
    return true;
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Welfare"
        subtitle={`Workload, rest & 8-week trends across every horse · week of ${snapshot.weekLabel}`}
        actions={
          <HelpHint
            title="Welfare board"
            body={
              <>
                <p>Five buckets per horse based on this week's lessons vs the weekly cap you set on the horse profile:</p>
                <ul className="list-disc pl-4 space-y-0.5 mt-1">
                  <li><strong>Over cap</strong> — at or past the weekly limit. New bookings blocked unless overridden.</li>
                  <li><strong>Near cap</strong> — 85% of cap. Plan rest soon.</li>
                  <li><strong>Resting</strong> — no lessons in 7+ days.</li>
                  <li><strong>Steady</strong> — 50–85% of cap.</li>
                  <li><strong>Light</strong> — under 50% of cap, capacity for more.</li>
                </ul>
                <p>Click any tile at the top to filter the list. Click any horse card to open the full profile.</p>
              </>
            }
          />
        }
      />

      {/* Barn welfare hero — headline insight + key stats + 8-week trend. */}
      <BarnInsight snapshot={snapshot} />

      {/* Bucket counter strip — clickable filter chips */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
        <BucketTile
          label="At risk"
          count={snapshot.byState.over_cap + snapshot.byState.near_cap}
          tone="rose"
          href="/dashboard/welfare?filter=at_risk"
          active={filter === "at_risk"}
        />
        <BucketTile
          label="Resting"
          count={snapshot.byState.resting}
          tone="sky"
          href="/dashboard/welfare?filter=resting"
          active={filter === "resting"}
        />
        <BucketTile
          label="Steady"
          count={snapshot.byState.steady}
          tone="emerald"
          href="/dashboard/welfare?filter=steady"
          active={filter === "steady"}
        />
        <BucketTile
          label="Light"
          count={snapshot.byState.light}
          tone="emerald-light"
          href="/dashboard/welfare?filter=light"
          active={filter === "light"}
        />
        <BucketTile
          label="All horses"
          count={snapshot.totalHorses}
          tone="navy"
          href="/dashboard/welfare"
          active={filter === "all"}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-soft px-6 py-12 text-center">
          <p className="text-sm font-semibold text-navy-900">
            No horses match this filter
          </p>
          <p className="text-[12.5px] text-ink-500 mt-1.5">
            {filter === "at_risk"
              ? "Nice — nothing's at risk right now. Keep an eye as the week progresses."
              : "Try a different filter or add more horses."}
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((h) => (
            <li key={h.id}>
              <HorseWelfareTile horse={h} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function fmtHrs(mins: number): string {
  if (mins <= 0) return "0h";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

// Mini bar sparkline — reused for the barn trend and per-horse trend.
function Sparkline({
  data,
  labels,
  barClass = "bg-brand-500",
  height = "h-10",
}: {
  data: number[];
  labels?: string[];
  barClass?: string;
  height?: string;
}) {
  const max = Math.max(1, ...data);
  return (
    <div className={`flex items-end gap-1 ${height}`} aria-hidden>
      {data.map((n, i) => (
        <div key={i} className="flex-1 flex flex-col justify-end" title={labels?.[i] ? `${labels[i]}: ${n}` : `${n}`}>
          <div
            className={`rounded-sm ${barClass}`}
            style={{ height: `${Math.max(6, (n / max) * 100)}%`, opacity: n === 0 ? 0.2 : i === data.length - 1 ? 1 : 0.7 }}
          />
        </div>
      ))}
    </div>
  );
}

// The hero: one-line health verdict + four key stats + barn trend.
function BarnInsight({ snapshot: s }: { snapshot: WelfareSnapshot }) {
  const atRisk = s.byState.over_cap + s.byState.near_cap;
  const headline =
    s.byState.over_cap > 0
      ? { text: `${s.byState.over_cap} ${s.byState.over_cap === 1 ? "horse is" : "horses are"} over cap this week — ease their load.`, tone: "text-rose-800", dot: "bg-rose-500" }
      : s.byState.near_cap > 0
      ? { text: `${s.byState.near_cap} ${s.byState.near_cap === 1 ? "horse is" : "horses are"} nearing their limit — plan rest soon.`, tone: "text-amber-800", dot: "bg-amber-500" }
      : { text: "Barn load looks healthy — every horse is within its weekly limit.", tone: "text-emerald-800", dot: "bg-emerald-500" };

  return (
    <section className="bg-white rounded-2xl shadow-soft p-5 md:p-6 flex flex-col gap-5">
      <div className="flex items-start gap-2.5">
        <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${headline.dot}`} />
        <p className={`text-[15px] md:text-base font-semibold leading-snug ${headline.tone}`}>{headline.text}</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCell label="At risk" value={String(atRisk)} sub={atRisk === 1 ? "horse" : "horses"} />
        <StatCell label="Avg load" value={`${s.avgLoadPct}%`} sub="of weekly cap" />
        <StatCell label="Saddle time · wk" value={fmtHrs(s.weeklyMinutesTotal)} sub="booked this week" />
        <StatCell
          label={s.longestRested ? "Longest rested" : "Resting"}
          value={s.longestRested ? `${s.longestRested.days}d` : String(s.byState.resting)}
          sub={s.longestRested ? s.longestRested.name : "horses idle 7d+"}
        />
      </div>

      <div>
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-[11px] uppercase tracking-[0.1em] text-ink-500 font-semibold">Barn workload · last 8 weeks</span>
          {s.mostWorked && (
            <span className="text-[11px] text-ink-500">Busiest: <span className="font-medium text-ink-700">{s.mostWorked.name}</span></span>
          )}
        </div>
        <Sparkline data={s.barnBuckets} labels={s.weekBucketLabels} barClass="bg-saddle-500" height="h-14" />
        <div className="flex justify-between mt-1">
          <span className="text-[10px] text-ink-400">{s.weekBucketLabels[0]}</span>
          <span className="text-[10px] text-ink-400">this week</span>
        </div>
      </div>
    </section>
  );
}

function StatCell({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl bg-ink-50/60 px-3.5 py-3">
      <div className="text-[10px] uppercase tracking-[0.08em] text-ink-500 font-semibold">{label}</div>
      <div className="mt-1 font-display text-2xl text-navy-900 tabular-nums leading-none">{value}</div>
      <div className="text-[11px] text-ink-500 mt-1 truncate" title={sub}>{sub}</div>
    </div>
  );
}

function BucketTile({
  label,
  count,
  tone,
  href,
  active,
}: {
  label: string;
  count: number;
  tone:  "rose" | "amber" | "sky" | "emerald" | "emerald-light" | "navy";
  href:  string;
  active: boolean;
}) {
  const palette = {
    "rose":          { bg: "bg-rose-50",    text: "text-rose-800",    ring: "ring-rose-300" },
    "amber":         { bg: "bg-amber-50",   text: "text-amber-800",   ring: "ring-amber-300" },
    "sky":           { bg: "bg-sky-50",     text: "text-sky-800",     ring: "ring-sky-300" },
    "emerald":       { bg: "bg-emerald-50", text: "text-emerald-800", ring: "ring-emerald-300" },
    "emerald-light": { bg: "bg-emerald-50", text: "text-emerald-700", ring: "ring-emerald-200" },
    "navy":          { bg: "bg-navy-50",    text: "text-navy-900",    ring: "ring-navy-300" },
  }[tone];

  return (
    <Link
      href={href}
      className={`
        ${palette.bg} rounded-2xl px-4 py-3 transition-all
        ${active ? `ring-2 ${palette.ring}` : "hover:shadow-soft"}
      `}
    >
      <div className={`text-[10.5px] uppercase tracking-[0.08em] font-semibold ${palette.text} opacity-70`}>
        {label}
      </div>
      <div
        className={`mt-1 text-3xl tabular-nums ${palette.text}`}
        style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontWeight: 500 }}
      >
        {count}
      </div>
    </Link>
  );
}

function HorseWelfareTile({ horse }: { horse: HorseWelfareCard }) {
  const tone = STATE_TONE[horse.state];
  const initial = horse.name[0]?.toUpperCase() ?? "?";

  return (
    <Link
      href={`/dashboard/horses/${horse.id}`}
      className="block bg-white rounded-2xl shadow-soft hover:shadow-lift transition-shadow overflow-hidden"
    >
      <div className={`${tone.bg} px-4 py-3 flex items-center gap-3`}>
        <span
          className="w-10 h-10 rounded-xl shrink-0 inline-flex items-center justify-center"
          style={{ background: "#F5DDCB" }}
          aria-hidden
        >
          <span className="text-brand-700 text-lg font-semibold" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
            {initial}
          </span>
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-navy-900 truncate">{horse.name}</p>
          <p className={`text-[11px] font-medium ${tone.text}`}>
            {STATE_LABEL[horse.state]} · {horse.weekly_count}/{horse.weekly_lesson_limit}
          </p>
        </div>
      </div>

      {/* Load bar */}
      <div className="px-4 pt-3">
        <div className="h-1.5 rounded-full bg-ink-100 overflow-hidden">
          <div
            className={`h-full ${tone.dot} transition-all`}
            style={{ width: `${horse.load_pct}%` }}
          />
        </div>
        <div className="flex items-baseline justify-between mt-1.5">
          <span className="text-[11px] text-ink-500 tabular-nums">{horse.load_pct}% of weekly cap</span>
          <span className="text-[11px] text-ink-500 tabular-nums">
            {horse.weekly_count} {horse.weekly_count === 1 ? "lesson" : "lessons"} this week
          </span>
        </div>
      </div>

      {/* 8-week workload trend */}
      <div className="px-4 pt-3">
        <Sparkline data={horse.week_buckets} barClass={horse.state === "over_cap" ? "bg-rose-400" : horse.state === "near_cap" ? "bg-amber-400" : "bg-saddle-400"} height="h-8" />
        <p className="text-[10px] text-ink-400 mt-1">Lessons / week · last 8 weeks</p>
      </div>

      <div className="px-4 py-3 border-t border-ink-100 mt-3 flex items-center justify-between">
        <span className="text-[11px] text-ink-500">
          {horse.days_since_last == null
            ? "Never ridden"
            : horse.days_since_last === 0
              ? "Ridden today"
              : horse.days_since_last === 1
                ? "Yesterday"
                : `${horse.days_since_last} d ago`}
        </span>
        <span className="text-[11px] text-brand-700 font-medium">View →</span>
      </div>

      {/* State blurb on hover */}
      <p className="px-4 pb-3 text-[10.5px] text-ink-500 leading-relaxed sr-only md:not-sr-only">
        {STATE_BLURB[horse.state]}
      </p>
    </Link>
  );
}
