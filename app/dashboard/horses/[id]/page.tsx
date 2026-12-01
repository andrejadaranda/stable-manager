// /dashboard/horses/[id] — premium Horse Profile screen.
//
// Phase 1 scope:
//   - Sticky hero (photo, name, breed/age, status pill, owner badge,
//     KPI strip, primary action)
//   - Tabs: Overview / Sessions / Health / Goals / Media
//     (Health, Goals, Media render Coming-soon placeholders for now)
//   - Right rail with the 7-day schedule
//
// Visibility: staff only in Phase 1 (matches existing horses RLS).
// Owner-client and rider-client lenses come in Phase 2.

import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth/redirects";
import {
  getHorseProfileSummary,
  getHorseUpcomingLessons,
} from "@/services/horseProfile";
import { listSessions } from "@/services/sessions";
import { listClients, getClient } from "@/services/clients";
import { getHorse } from "@/services/horses";
import { getHealthSummary, listHealthRecords } from "@/services/horseHealth";
import { HorseHeader } from "@/components/horses/horse-header";
import { HorseTabPanels } from "@/components/horses/horse-tabs";
import { NextLessons, TrainingLog } from "@/components/horses/training-log";
import { LogSessionPanel } from "@/components/sessions/log-session-panel";
import { CareTab } from "@/components/horses/care-tab";
import { HorseCareSection } from "@/components/horses/HorseCareSection";
import { GuestContributorsPanel } from "@/components/horses/GuestContributorsPanel";
import { listGuestContributorTokens } from "@/services/guestContributors";
import { BoardingTab } from "@/components/horses/BoardingTab";
import { getCareVisitsForHorse } from "@/services/farrierVisits";
import { getHorseOutstanding } from "@/services/horseBalance";
import { HorseOutstandingCard } from "@/components/horses/HorseOutstandingCard";
import { WorkGoalCard } from "@/components/horses/work-goal-card";
import { CarePlan } from "@/components/horses/care-plan";
import { getCareDefaults } from "@/services/careSettings";
import { buildCarePlan, sanitizeIntervals, sanitizeManual } from "@/lib/care/plan";
import { listChargesForHorse } from "@/services/boarding";
import { listBoardingRates } from "@/services/boardingRates";
import { listChargesForHorse as listMiscChargesForHorse } from "@/services/clientCharges";
import { getOwnProfile } from "@/services/account";

export const dynamic = "force-dynamic";

type SearchParams = { tab?: string };

// 2026-12-01: Work · Care · Money · Info. Old tab names still resolve
// (links in emails, reminders, bookmarks).
type Tab = "work" | "care" | "money";
const TAB_ALIAS: Record<string, Tab> = {
  work: "work", sessions: "work", goals: "work",
  care: "care", health: "care",
  money: "money", boarding: "money",
  info: "work", overview: "work", media: "work",
};

// RFC-4122 UUID regex. We validate before touching the DB so a stray URL like
// /dashboard/horses/new (or any junk in the slot where an id belongs) returns
// a clean 404 instead of crashing Postgres with an "invalid input syntax for
// type uuid" cast error and bubbling a 500 to the user.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function HorseDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: SearchParams;
}) {
  const session = await requirePageRole("owner", "employee");

  if (!UUID_RE.test(params.id)) notFound();

  const tab: Tab = TAB_ALIAS[searchParams.tab ?? ""] ?? "work";
  const canManageCare = session.role === "owner" || session.role === "employee";

  // Everything for all three tabs in ONE parallel round — tab switches are
  // then instant in the browser (no server trip per tab).
  const [
    horse, upcomingLessons, outstanding, careVisits, rawHorse,
    sessions, clients, charges, miscCharges, ownProfile, boardingRates,
    summary, records, guestTokens, careDefaults,
  ] = await Promise.all([
    getHorseProfileSummary(params.id),
    getHorseUpcomingLessons(params.id, 14).catch(() => []),
    getHorseOutstanding(params.id).catch(() => ({ total_cents: 0, lines: [] })),
    getCareVisitsForHorse(params.id).catch(() => []),
    getHorse(params.id).catch(() => null),
    listSessions({ horseId: params.id, limit: 100 }).catch(() => []),
    listClients({ activeOnly: true }).catch(() => []),
    listChargesForHorse(params.id).catch(() => []),
    listMiscChargesForHorse(params.id).catch(() => []),
    getOwnProfile().catch(() => null),
    listBoardingRates({ activeOnly: true }).catch(() => []),
    getHealthSummary(params.id),
    listHealthRecords(params.id).catch(() => []),
    canManageCare ? listGuestContributorTokens(params.id).catch(() => []) : Promise.resolve([]),
    getCareDefaults().catch(() => ({})),
  ]);
  if (!horse) notFound();

  const flags = rawHorse as unknown as {
    exclude_from_lessons?: boolean; available_for_lessons?: boolean; care_overrides?: unknown; care_next?: unknown;
    work_goal?: string | null; weekly_target?: number | null; weekly_lesson_limit?: number | null;
  } | null;
  // "Used in stable lessons" — boarders opt in, stable horses opt out.
  const inLessons = horse.owner_client_id ? !!flags?.available_for_lessons : !flags?.exclude_from_lessons;
  const ownerClient = horse.owner_client_id
    ? (clients.find((c) => c.id === horse.owner_client_id) ?? (await getClient(horse.owner_client_id).catch(() => null)))
    : null;
  const clientOpts = clients.map((c) => ({ id: c.id, full_name: c.full_name }));

  // ---- Work ----
  const vk = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const todayK = vk(new Date().toISOString());
  const dow = (new Date(`${todayK}T12:00:00Z`).getUTCDay() + 6) % 7;
  const mondayK = new Date(Date.parse(`${todayK}T12:00:00Z`) - dow * 86400000).toISOString().slice(0, 10);
  const ownSessions = sessions.filter((s) => {
    const r = s as unknown as { lesson_id?: string | null; started_at?: string };
    if (r.lesson_id || !r.started_at) return false;
    const k = vk(r.started_at);
    return k >= mondayK && k <= todayK;
  }).length;
  const lessonsWeek = horse.week?.lesson_count ?? 0;
  const work = (
    <div className="flex flex-col gap-4">
      <WorkGoalCard
        horseId={params.id}
        goal={flags?.work_goal ?? null}
        weeklyTarget={flags?.weekly_target ?? null}
        ridesThisWeek={lessonsWeek + ownSessions}
        weeklyLimit={flags?.weekly_lesson_limit ?? null}
        lessonsThisWeek={lessonsWeek}
      />
      <NextLessons lessons={upcomingLessons} />
      <TrainingLog
        sessions={sessions}
        action={<LogSessionPanel horses={[{ id: horse.id, name: horse.name }]} clients={clientOpts} />}
      />
    </div>
  );

  // ---- Care ----
  const planRows = buildCarePlan({
    today: todayK,
    records: records.map((r) => ({ kind: r.kind, title: r.title, occurred_on: r.occurred_on, next_due_on: r.next_due_on })),
    visits: careVisits.map((v) => ({ kind: v.kind, date: vk(v.starts_at), next_due_on: v.next_due_on ?? null })),
    defaults: careDefaults,
    overrides: sanitizeIntervals(flags?.care_overrides),
    manual: sanitizeManual(flags?.care_next),
  });
  const appOrigin = process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.longrein.eu";
  const care = (
    <div className="flex flex-col gap-4">
      <CareTab horseId={params.id} summary={summary} records={records} visits={careVisits}
        carePlan={<CarePlan horseId={params.id} rows={planRows} defaults={careDefaults} today={todayK} editable={canManageCare} />} />
      {canManageCare && (
        <details className="bg-white rounded-2xl border border-ink-100 px-4 py-3">
          <summary className="cursor-pointer text-[13px] font-semibold text-ink-700">Share a link with the farrier or vet</summary>
          <div className="mt-3">
            <GuestContributorsPanel horseId={params.id} initialTokens={guestTokens} appOrigin={appOrigin} />
          </div>
        </details>
      )}
    </div>
  );

  // ---- Money ----
  const money = (
    <div className="flex flex-col gap-4">
      {outstanding.total_cents > 0 && <HorseOutstandingCard outstanding={outstanding} />}
      {careVisits.length > 0 && (
        <HorseCareSection visits={careVisits} horseId={params.id} editable={canManageCare} stableOwned={!horse.owner_client_id} />
      )}
      <BoardingTab
        horseId={params.id}
        horseName={horse.name}
        ownerClient={ownerClient ? { id: ownerClient.id, full_name: ownerClient.full_name } : null}
        monthlyFee={horse.monthly_boarding_fee != null ? Number(horse.monthly_boarding_fee) : null}
        boardingStartDate={(horse as { boarding_start_date?: string | null }).boarding_start_date ?? null}
        boardingEndDate={(horse as { boarding_end_date?: string | null }).boarding_end_date ?? null}
        availableForLessons={horse.available_for_lessons}
        charges={charges}
        miscCharges={miscCharges}
        clients={clientOpts}
        rates={boardingRates.map((r) => ({ id: r.id, name: r.name, amount: Number(r.amount) }))}
        isOwner={session.role === "owner"}
        accountType={session.accountType === "personal" ? "personal" : "business"}
        selfDisplayName={ownProfile?.full_name ?? undefined}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-4 max-w-3xl w-full mx-auto pb-24">
      <HorseHeader horse={horse} tab={tab} outstandingCents={outstanding.total_cents} inLessons={inLessons} />
      <HorseTabPanels initial={tab} work={work} care={care} money={money} />
    </div>
  );
}
