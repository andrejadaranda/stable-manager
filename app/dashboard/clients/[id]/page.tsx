import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth/redirects";
import { getClient, getClientOnboarding, type SkillLevel } from "@/services/clients";
import { ONBOARDING_ENABLED } from "@/lib/config/onboarding";
import { getClientLessons, type ClientLessonRow } from "@/services/lessons";
import { getClientBalance, listClientOwedItems, getClientStatement, getClientAvailableCredit } from "@/services/payments";
import { listClientPackages } from "@/services/packages";
import { listTrainers } from "@/services/profiles";
import { MoveToPackageButton } from "@/components/clients/move-to-package-button";
import { listChargesForClient, ensureBoardingForCurrentMonth } from "@/services/boarding";
import { listClientAgreements } from "@/services/agreements";
import { listClientCharges } from "@/services/clientCharges";
import { fmtTime } from "@/lib/utils/dates";
import { EditClientButton } from "@/components/clients/edit-client-dialog";
import { DeleteClientButton } from "@/components/clients/delete-client-button";
import { PackagePanel } from "@/components/clients/package-panel";
import { ClientBoardingSection } from "@/components/clients/client-boarding-section";
import { AgreementsPanel } from "@/components/clients/agreements-panel";
import { ChargesPanel } from "@/components/clients/charges-panel";
import { OwesBreakdown } from "@/components/clients/owes-breakdown";
import { PaymentHistoryPanel } from "@/components/clients/payment-history-panel";
import { BarterCreditPanel } from "@/components/clients/barter-credit-panel";
import { CreditApplyPanel } from "@/components/clients/credit-apply-panel";
import { BarterToggle } from "@/components/clients/barter-toggle";
import { GiftVoucherPanel } from "@/components/clients/gift-voucher-panel";
import { listGiftVouchers } from "@/services/giftVouchers";
import { listBarterCredits, getBarterCreditTotal } from "@/services/barterCredits";
import { ClientBackButton } from "@/components/clients/client-back-button";
import { GenerateBillButton } from "@/components/finance/generate-bill-button";
import { InviteToAppButton } from "@/components/clients/invite-to-app-button";
import { OnboardingInviteButton } from "@/components/clients/onboarding-invite-button";
import { getPendingInviteForClient } from "@/services/invitations";
import { generateClientInvoiceAction } from "./invoice-actions";

const SKILL_LABEL: Record<SkillLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  pro: "Pro",
};

// RFC-4122 UUID guard — see /horses/[id]/page.tsx for rationale.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ClientDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { lessons?: string };
}) {
  // ?lessons=N — how many past lessons to show ("Show more" adds 20).
  const recentLimit = Math.min(Math.max(Number.parseInt(searchParams?.lessons ?? "", 10) || 10, 10), 500);
  // Owner + employee may view the page. Balance is gated below.
  const session = await requirePageRole("owner", "employee");

  if (!UUID_RE.test(params.id)) notFound();

  const client = await getClient(params.id);
  if (!client) notFound();

  // Make sure THIS month's boarding charges exist before we read them, so a
  // boarder's current-month fee shows as owed on their profile without the
  // owner having to open the Boarding page first. Owner-only + idempotent +
  // best-effort inside; a no-op for employees.
  await ensureBoardingForCurrentMonth().catch(() => {});

  const [upcoming, recent, packages, boardingCharges, agreements, miscCharges] = await Promise.all([
    getClientLessons(params.id, { direction: "upcoming", limit: 10 }),
    getClientLessons(params.id, { direction: "recent",   limit: recentLimit }),
    listClientPackages(params.id),
    listChargesForClient(params.id),
    listClientAgreements(params.id),
    listClientCharges(params.id),
  ]);

  // Oldest non-expired package with lessons left — target of the per-lesson
  // "Move to package" button in the lesson log (same FIFO rule as calendar).
  const activePackage =
    [...(packages ?? [])]
      .filter((p) => !p.is_expired && p.lessons_remaining > 0)
      .sort((a, b) => +new Date(a.purchased_at) - +new Date(b.purchased_at))[0] ?? null;
  const moveTarget = activePackage
    ? { clientId: params.id, remaining: activePackage.lessons_remaining, total: activePackage.total_lessons }
    : null;
  // Single-trainer stable → don't repeat "with <trainer>" on every lesson.
  const trainerCount = await listTrainers().then((t) => (t ?? []).length).catch(() => 2);
  const showTrainer = trainerCount > 1;

  // Owner-only: payment balance + owes breakdown + pending invite check.
  // The owes breakdown is only worth fetching when the client actually
  // owes money (balance < 0). Pending-invite is needed to decide whether
  // to render "Invite to app" vs "Resend invite".
  let balance: number | null = null;
  let owedItems: Awaited<ReturnType<typeof listClientOwedItems>> = [];
  let ledger: Awaited<ReturnType<typeof getClientStatement>> = [];
  let availableCredit = 0;
  let barterEntries: Awaited<ReturnType<typeof listBarterCredits>> = [];
  let barterTotal = 0;
  let vouchers: Awaited<ReturnType<typeof listGiftVouchers>> = [];
  let hasPendingInvite = false;
  if (session.role === "owner") {
    balance = await getClientBalance(params.id);
    // Always load owed items for the owner: they drive both the "Owes"
    // breakdown (balance < 0) AND the one-tap "spend credit" panel, which is
    // useful even when the overall balance is positive — e.g. a barter client
    // sitting on credit who still has individual unpaid lessons to settle.
    [ledger, availableCredit, barterEntries, barterTotal, owedItems] = await Promise.all([
      getClientStatement(params.id).catch(() => []),
      getClientAvailableCredit(params.id).catch(() => 0),
      listBarterCredits(params.id).catch(() => []),
      getBarterCreditTotal(params.id).catch(() => 0),
      listClientOwedItems(params.id).catch(() => []),
    ]);
    vouchers = await listGiftVouchers(params.id).catch(() => []);
    const pending = await getPendingInviteForClient(params.id).catch(() => null);
    hasPendingInvite = pending !== null;
  }

  // Onboarding-invitation state (Phase 1) — staff (owner + employee) can
  // send the first-lesson invitation. Best-effort; never blocks the page.
  // Parked behind ONBOARDING_ENABLED while we decide where onboarding lives.
  const onboarding = ONBOARDING_ENABLED
    ? await getClientOnboarding(params.id).catch(() => null)
    : null;

  const initial = client.full_name?.[0]?.toUpperCase() ?? "?";

  // Role shape drives the layout. A client who owns boarded horses but
  // books no lessons is a "horse owner / boarder" — leading their profile
  // with empty lesson lists looks broken, so we surface boarding instead.
  const isHorseOwner = boardingCharges.length > 0;
  const hasLessons = upcoming.length > 0 || recent.length > 0;
  const isHorseOwnerOnly = isHorseOwner && !hasLessons;

  // ---------- Layout B: hero → summary tiles → lessons → collapsible details ----------
  const TZ = "Europe/Vilnius";
  const monthKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ }).slice(0, 7);
  const thisMonth = monthKey(new Date().toISOString());
  const monthLessons = [...upcoming, ...recent].filter(
    (l) => l.status !== "cancelled" && monthKey(l.starts_at) === thisMonth,
  );
  const isUnbilled = (l: ClientLessonRow) =>
    l.status !== "cancelled" && !l.isGroupShare && (l.payState === "none" || l.payState === "unpaid") && l.paid <= 0;
  const unbilledRecent = recent.filter(isUnbilled);
  const nextLesson = upcoming.find((l) => l.status !== "cancelled") ?? null;
  const pastPackages = (packages ?? []).filter((p) => p !== activePackage);
  const owes = balance !== null && balance < 0;
  const fmtDay = (iso: string) =>
    new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
  const fmtShort = (iso: string) =>
    new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: TZ });
  const g = client as typeof client & {
    guardian_name?: string | null;
    guardian_phone?: string | null;
    guardian_relation?: string | null;
  };
  const guardianLabel = g.guardian_relation === "mother" ? "Mother"
    : g.guardian_relation === "father" ? "Father"
    : g.guardian_relation === "guardian" ? "Guardian"
    : "Parent";
  // Phone to call / text: the client's own, else the parent's for a child.
  const contactPhone = (client.phone || g.guardian_phone || "").replace(/\s+/g, "") || null;
  const roleLabel = isHorseOwnerOnly
    ? "Horse owner"
    : isHorseOwner
      ? "Rider + owner"
      : `Rider${client.skill_level && hasLessons ? ` · ${SKILL_LABEL[client.skill_level]}` : ""}`;
  // A gift voucher with lessons is backed by a package row — label it as the
  // voucher it is, not as a bought package.
  const activeVoucher = activePackage ? vouchers.find((v) => v.package_id === activePackage.id) ?? null : null;
  const voucherUnstarted = !!activeVoucher && activePackage!.lessons_remaining === activePackage!.total_lessons;
  const pkgPct = activePackage && activePackage.total_lessons > 0
    ? Math.round((activePackage.lessons_remaining / activePackage.total_lessons) * 100)
    : 0;

  const lessonsBlock = (
    <section id="recent-lessons" className="flex flex-col gap-3 scroll-mt-24">
      {upcoming.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-500 px-1">Upcoming</h2>
          <LessonList lessons={upcoming} empty="No upcoming lessons." moveTarget={moveTarget} showTrainer={showTrainer} />
        </div>
      )}
      <div className="flex flex-col gap-2">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-500 px-1">Recent</h2>
        <LessonList lessons={recent} empty="No past lessons yet." moveTarget={moveTarget} showTrainer={showTrainer} />
        {recent.length >= recentLimit && (
          <Link
            href={`/dashboard/clients/${params.id}?lessons=${recentLimit + 20}`}
            scroll={false}
            className="self-center mt-1 text-[13px] font-semibold text-brand-700 bg-white border border-ink-100 rounded-full px-4 py-2 shadow-soft hover:border-brand-200"
          >
            Show more
          </Link>
        )}
      </div>
    </section>
  );

  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      <ClientBackButton />

      {/* Hero — compact, dark green */}
      <header className="bg-brand-700 text-white rounded-3xl px-5 py-5 shadow-soft">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 shrink-0 rounded-full bg-brand-100 text-brand-700 inline-flex items-center justify-center font-serif font-semibold text-[22px]">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif font-semibold text-[24px] leading-tight truncate">{client.full_name}</h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-[13px] text-brand-200">
              <span className="inline-flex items-center gap-1.5">
                <span className={`w-[7px] h-[7px] rounded-full ${client.active ? "bg-brand-200" : "bg-ink-400"}`} />
                {client.active ? "Active" : "Inactive"}
              </span>
              <span aria-hidden>·</span>
              <span>{roleLabel}</span>
            </div>
          </div>
          <EditClientButton client={client} />
        </div>

        <div className="grid grid-cols-4 gap-2 mt-4">
          {contactPhone ? (
            <a href={`tel:${contactPhone}`}
              className="h-11 rounded-xl bg-white text-brand-700 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>
              Call
            </a>
          ) : null}
          {contactPhone ? (
            <a href={`sms:${contactPhone}`}
              className="h-11 rounded-xl bg-white text-brand-700 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>
              SMS
            </a>
          ) : null}
          {client.email ? (
            <a href={`mailto:${client.email}`}
              className="h-11 rounded-xl bg-white/10 text-white text-[13px] font-semibold inline-flex items-center justify-center">
              Email
            </a>
          ) : null}
          <Link href="/dashboard/calendar?view=week"
            className={`h-11 rounded-xl bg-white/10 text-white text-[13px] font-semibold inline-flex items-center justify-center ${!client.email && contactPhone ? "col-span-2" : !contactPhone && !client.email ? "col-span-4" : !contactPhone ? "col-span-3" : ""}`}>
            + Lesson
          </Link>
        </div>

        {(client.emergency_contact_phone || g.guardian_phone) && (
          <div className="mt-3 flex flex-col gap-1 text-[12.5px] text-brand-100">
            {g.guardian_phone && (
              <span>
                {guardianLabel}: {g.guardian_name ? `${g.guardian_name} · ` : ""}
                <a href={`tel:${g.guardian_phone.replace(/\s+/g, "")}`} className="text-white font-semibold underline-offset-2 hover:underline tabular-nums">{g.guardian_phone}</a>
              </span>
            )}
            {client.emergency_contact_phone && (
              <span>
                Emergency: {client.emergency_contact_name ? `${client.emergency_contact_name} · ` : ""}
                <a href={`tel:${client.emergency_contact_phone.replace(/\s+/g, "")}`} className="text-white font-semibold underline-offset-2 hover:underline tabular-nums">{client.emergency_contact_phone}</a>
              </span>
            )}
          </div>
        )}
      </header>

      {/* Summary tiles */}
      <div className="grid grid-cols-2 gap-2.5">
        <a href="#packages" className="bg-white rounded-2xl border border-ink-100 p-3.5 flex items-center gap-3 hover:border-brand-200">
          {activePackage ? (
            <>
              <div className="w-11 h-11 shrink-0 rounded-full inline-flex items-center justify-center"
                style={{ background: `conic-gradient(#2D5440 0 ${pkgPct}%, #EFEBE3 ${pkgPct}% 100%)` }}>
                <div className="w-[34px] h-[34px] rounded-full bg-white inline-flex items-center justify-center font-mono font-semibold text-[14px] text-ink-900">
                  {activePackage.lessons_remaining}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-500">{activeVoucher ? "Gift voucher" : "Package"}</div>
                <div className="text-[13px] font-semibold text-ink-900">
                  {voucherUnstarted ? `${activePackage.total_lessons} lessons · not used yet` : `of ${activePackage.total_lessons} left`}
                </div>
                {activePackage.expires_at && (
                  <div className="text-[11.5px] text-ink-500 truncate">{voucherUnstarted ? "start by" : "till"} {fmtShort(activePackage.expires_at)}</div>
                )}
              </div>
            </>
          ) : (
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-500">Package</div>
              <div className="text-[14px] font-semibold text-ink-900 mt-1">None active</div>
              <div className="text-[11.5px] text-brand-700 font-semibold">+ New package</div>
            </div>
          )}
        </a>

        {session.role === "owner" ? (
          <a href="#payments" className="bg-white rounded-2xl border border-ink-100 p-3.5 hover:border-brand-200">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-500">Balance</div>
            <div className={`font-mono font-semibold text-[20px] mt-1 ${owes ? "text-alert-700" : "text-brand-700"}`}>
              {balance == null ? "—" : `€${Math.abs(balance).toFixed(2)}`}
            </div>
            <div className="text-[11.5px] text-ink-500">
              {balance == null ? "" : balance < 0 ? "owes" : balance > 0 ? "credit" : "settled"}
            </div>
          </a>
        ) : (
          <div className="bg-white rounded-2xl border border-ink-100 p-3.5">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-500">Last lesson</div>
            <div className="text-[14px] font-semibold text-ink-900 mt-1">{recent[0] ? fmtDay(recent[0].starts_at) : "—"}</div>
          </div>
        )}

        {nextLesson ? (
          <Link
            href={`/dashboard/calendar?view=day&date=${new Date(nextLesson.starts_at).toLocaleDateString("en-CA", { timeZone: TZ })}`}
            className="bg-white rounded-2xl border border-ink-100 p-3.5 hover:border-brand-200"
          >
            <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-500">Next lesson</div>
            <div className="text-[14px] font-semibold text-ink-900 mt-1">{fmtDay(nextLesson.starts_at)}</div>
            <div className="text-[11.5px] text-ink-500 truncate">
              {fmtTime(nextLesson.starts_at)}{nextLesson.horse?.name ? ` · ${nextLesson.horse.name}` : ""}
            </div>
          </Link>
        ) : (
          <Link href="/dashboard/calendar?view=week" className="bg-white rounded-2xl border border-ink-100 p-3.5 hover:border-brand-200">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-500">Next lesson</div>
            <div className="text-[14px] font-semibold text-ink-900 mt-1">None booked</div>
            <div className="text-[11.5px] text-brand-700 font-semibold">Book one</div>
          </Link>
        )}

        <a href="#recent-lessons" className="bg-white rounded-2xl border border-ink-100 p-3.5 hover:border-brand-200">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-500">This month</div>
          <div className="text-[14px] font-semibold text-ink-900 mt-1">
            {monthLessons.length} lesson{monthLessons.length === 1 ? "" : "s"}
          </div>
          <div className={`text-[11.5px] ${unbilledRecent.length ? "text-alert-700 font-semibold" : "text-ink-500"}`}>
            {unbilledRecent.length ? `${unbilledRecent.length} not billed` : "all billed"}
          </div>
        </a>
      </div>

      {unbilledRecent.length > 0 && moveTarget && (
        <a href="#recent-lessons" className="bg-saddle-50 border border-saddle-100 rounded-2xl px-4 py-3 text-[13px] text-saddle-900 hover:border-saddle-200">
          <strong>{unbilledRecent.length === 1 ? fmtShort(unbilledRecent[0].starts_at) : `${unbilledRecent.length} lessons`}</strong>{" "}
          {unbilledRecent.length === 1 ? "isn't billed" : "aren't billed"} — tap <strong>Move to package</strong> below.
        </a>
      )}

      {isHorseOwnerOnly ? (
        <Section id="boarding" title="Boarding" summary={`${boardingCharges.length} month${boardingCharges.length === 1 ? "" : "s"} on record`} defaultOpen>
          <ClientBoardingSection charges={boardingCharges} />
        </Section>
      ) : (
        lessonsBlock
      )}

      {/* Details — collapsed, one line each */}
      <div className="flex flex-col gap-2">
        <h2 className="font-serif font-semibold text-[18px] text-ink-900 px-1 mt-1">Details</h2>

        {session.role === "owner" && (
          <Section
            id="payments"
            title="Payments & balance"
            summary={balance == null ? "—" : owes ? `Owes €${Math.abs(balance).toFixed(2)}` : balance > 0 ? `Credit €${balance.toFixed(2)}` : "Settled"}
            tone={owes ? "alert" : undefined}
            defaultOpen={owes}
          >
            <div className="flex flex-wrap gap-2">
              <form action={generateClientInvoiceAction}>
                <input type="hidden" name="client_id" value={client.id} />
                <button type="submit" className="h-10 px-4 rounded-xl text-sm font-medium text-brand-700 bg-brand-50 hover:bg-brand-100">
                  Create invoice
                </button>
              </form>
            </div>
            {owes && (
              <OwesBreakdown clientId={client.id} items={owedItems} totalOwedFromBalance={Math.abs(balance as number)} />
            )}
            <PaymentHistoryPanel entries={ledger} availableCredit={availableCredit} />
            <GenerateBillButton clientId={client.id} />
          </Section>
        )}

        <Section
          id="packages"
          title="Packages"
          summary={activePackage
            ? `${activeVoucher ? "Gift voucher · " : ""}${activePackage.lessons_remaining} of ${activePackage.total_lessons} left${pastPackages.length ? ` · ${pastPackages.length} past` : ""}`
            : (packages ?? []).length ? `${(packages ?? []).length} past` : "None yet"}
        >
          <PackagePanel clientId={client.id} packages={packages} isOwner={session.role === "owner"} availableCredit={availableCredit} />
        </Section>

        {!isHorseOwnerOnly && boardingCharges.length > 0 && (
          <Section id="boarding" title="Boarding" summary={`${boardingCharges.length} month${boardingCharges.length === 1 ? "" : "s"} on record`}>
            <ClientBoardingSection charges={boardingCharges} />
          </Section>
        )}

        {/* Farrier/vet/transport charges only apply to horse owners — riders
            without their own horse never see this section (unless an old
            charge already exists on their account). */}
        {(isHorseOwner || miscCharges.length > 0) && (
          <Section id="charges" title="Other charges" summary={miscCharges.length ? `${miscCharges.length} on record` : "Farrier, vet, transport…"}>
            <ChargesPanel clientId={client.id} charges={miscCharges} isOwner={session.role === "owner"} />
          </Section>
        )}

        <Section id="agreements" title="Agreements" summary={agreements.length ? `${agreements.length} on record` : "None signed yet"}>
          <AgreementsPanel clientId={client.id} agreements={agreements} hasBoardedHorses={boardingCharges.length > 0} isOwner={session.role === "owner"} />
        </Section>

        {session.role === "owner" && (
          <Section
            id="vouchers"
            title="Vouchers & barter"
            summary={[
              vouchers.length ? `${vouchers.length} voucher${vouchers.length === 1 ? "" : "s"}` : null,
              client.barter_enabled ? "barter on" : null,
            ].filter(Boolean).join(" · ") || "Gift vouchers, work-for-credit"}
          >
            <GiftVoucherPanel clientId={client.id} vouchers={vouchers} />
            {client.barter_enabled ? (
              <>
                <BarterCreditPanel
                  clientId={client.id}
                  entries={barterEntries}
                  barterTotal={barterTotal}
                  availableCredit={availableCredit}
                  statementHref={`/dashboard/clients/${client.id}/statement`}
                />
                <CreditApplyPanel clientId={client.id} items={owedItems} availableCredit={availableCredit} />
                <div className="px-1"><BarterToggle clientId={client.id} enabled /></div>
              </>
            ) : (
              <div className="px-1"><BarterToggle clientId={client.id} enabled={false} /></div>
            )}
          </Section>
        )}

        {client.notes && (
          <Section id="notes" title="Notes" summary={client.notes.split("\n")[0].slice(0, 60)}>
            <p className="text-sm whitespace-pre-wrap text-ink-800 bg-white rounded-2xl border border-ink-100 p-4">{client.notes}</p>
          </Section>
        )}

        <Section id="profile" title="Contact & account" summary={client.email ?? client.phone ?? "Phone, email, app access"}>
          <div className="bg-white rounded-2xl border border-ink-100 p-4 flex flex-col gap-3 text-sm">
            <div className="flex justify-between gap-3"><span className="text-ink-500">Phone</span>
              {client.phone ? <a href={`tel:${client.phone.replace(/\s+/g, "")}`} className="font-medium text-ink-900">{client.phone}</a> : <span className="text-ink-300">—</span>}
            </div>
            <div className="flex justify-between gap-3"><span className="text-ink-500">Email</span>
              {client.email ? <a href={`mailto:${client.email}`} className="font-medium text-ink-900 break-all text-right">{client.email}</a> : <span className="text-ink-300">—</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {onboarding && (
                <OnboardingInviteButton clientId={client.id} status={onboarding.status} sentAt={onboarding.sent_at} sentTo={onboarding.sent_to} />
              )}
              {session.role === "owner" && (
                <InviteToAppButton clientId={client.id} hasPortalAccount={Boolean(client.profile_id)} hasPendingInvite={hasPendingInvite} hasEmail={Boolean(client.email)} />
              )}
              {session.role === "owner" && <DeleteClientButton clientId={client.id} />}
            </div>
          </div>
        </Section>

        {isHorseOwnerOnly && (
          <p className="text-[12px] text-ink-500 bg-ink-50/60 rounded-xl px-4 py-3">
            This client boards {boardingCharges.length === 1 ? "a horse" : "horses"} but isn&apos;t enrolled in lessons.
          </p>
        )}
      </div>
    </div>
  );
}

/** Collapsible detail row — native <details>, no client JS. */
function Section({
  id,
  title,
  summary,
  tone,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  tone?: "alert";
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details id={id} open={defaultOpen} className="group scroll-mt-24">
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer flex items-center gap-3 min-h-[54px] px-4 py-2.5 rounded-2xl bg-white border border-ink-100 hover:border-brand-200 group-open:rounded-b-none group-open:border-b-ink-50">
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-semibold text-ink-900">{title}</span>
          <span className={`block text-[12px] truncate ${tone === "alert" ? "text-alert-700 font-semibold" : "text-ink-500"}`}>{summary}</span>
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7B7167" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="transition-transform group-open:rotate-90"><path d="M9 6l6 6-6 6"/></svg>
      </summary>
      <div className="flex flex-col gap-3 bg-ink-50/60 border border-t-0 border-ink-100 rounded-b-2xl p-3">
        {children}
      </div>
    </details>
  );
}

// ---------- helpers ----------
function BalanceLine({ balance }: { balance: number | null }) {
  if (balance == null) {
    return <p className="text-sm text-neutral-500">—</p>;
  }
  const formatted = balance.toFixed(2);
  if (balance < 0) {
    return <p className="text-sm text-red-700 font-medium">Owes {Math.abs(balance).toFixed(2)}</p>;
  }
  if (balance > 0) {
    return <p className="text-sm text-emerald-700 font-medium">Credit {formatted}</p>;
  }
  return <p className="text-sm text-neutral-700">Settled (0.00)</p>;
}

function LessonList({
  lessons,
  empty,
  moveTarget,
  showTrainer,
}: {
  lessons: ClientLessonRow[];
  empty: string;
  moveTarget: { clientId: string; remaining: number; total: number } | null;
  /** False for single-trainer stables — "with <trainer>" is noise there. */
  showTrainer: boolean;
}) {
  if (lessons.length === 0) {
    return <p className="text-[14.5px] text-ink-400 italic">{empty}</p>;
  }
  const STATUS_TAG: Record<string, { label: string; cls: string }> = {
    scheduled: { label: "Scheduled", cls: "text-saddle-700 bg-saddle-100" },
    completed: { label: "Completed", cls: "text-brand-700 bg-brand-50" },
    cancelled: { label: "Cancelled", cls: "text-ink-500 bg-ink-100" },
    no_show:   { label: "No show",   cls: "text-alert-700 bg-alert-100" },
  };
  return (
    <div className="flex flex-col gap-3">
      {lessons.map((l) => {
        const d = new Date(l.starts_at);
        const day = d.toLocaleDateString("en-GB", { day: "numeric", timeZone: "Europe/Vilnius" });
        const mon = d.toLocaleDateString("en-GB", { month: "short", timeZone: "Europe/Vilnius" });
        // en-CA gives YYYY-MM-DD — the calendar's ?date= param opens that day.
        const dayKey = d.toLocaleDateString("en-CA", { timeZone: "Europe/Vilnius" });
        const tag = STATUS_TAG[l.status] ?? STATUS_TAG.scheduled;
        // Un-billed own lesson (not a group share, nothing paid) + an active
        // package with lessons left → offer one-tap "Move to package".
        const canMove =
          !!moveTarget && !l.isGroupShare && l.status !== "cancelled" &&
          (l.payState === "none" || l.payState === "unpaid") && l.paid <= 0;
        return (
          <div
            key={l.id}
            className="bg-white border border-ink-100 rounded-2xl shadow-soft hover:border-brand-200 transition-all"
          >
          <Link
            href={`/dashboard/calendar?view=day&date=${dayKey}`}
            className="px-4 py-3.5 flex items-center gap-3.5 active:scale-[0.99] transition-transform"
            title="Open this day in the calendar"
          >
            <div className="w-[52px] text-center shrink-0">
              <div className="font-mono font-semibold text-[22px] text-brand-700 leading-none">{day}</div>
              <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-400 mt-1">{mon}</div>
            </div>
            <div className="flex-1 border-l border-ink-100 pl-3.5 min-w-0">
              <div className="text-[15px] font-bold text-ink-900 truncate">
                {fmtTime(l.starts_at)} · {l.horse?.name ?? "—"}
              </div>
              {showTrainer && (
                <div className="text-[13px] text-ink-500 mt-0.5 truncate">
                  with {l.trainer?.full_name ?? "—"}
                </div>
              )}
              {l.status !== "cancelled" && (
                <div className="text-[12px] mt-1 truncate">
                  {l.payState === "package" ? (
                    <span className="text-brand-700 font-semibold">
                      Package
                      {l.package_position != null && l.package_total != null
                        ? ` · ${l.package_position} of ${l.package_total}`
                        : ""}
                    </span>
                  ) : l.payState === "none" ? (
                    <span className="text-ink-400">No price set</span>
                  ) : l.payState === "paid" ? (
                    <span className="text-brand-700 font-semibold">Paid · €{l.billedPrice.toFixed(2)}</span>
                  ) : l.payState === "partial" ? (
                    <span className="text-saddle-700 font-semibold">
                      Part-paid · €{l.paid.toFixed(2)} of €{l.billedPrice.toFixed(2)}
                    </span>
                  ) : (
                    <span className="text-alert-700 font-semibold">Unpaid · €{l.billedPrice.toFixed(2)}</span>
                  )}
                </div>
              )}
            </div>
            <span className={`shrink-0 text-[11px] font-bold uppercase tracking-[0.06em] px-2.5 py-1.5 rounded-full ${tag.cls}`}>
              {tag.label}
            </span>
          </Link>
          {canMove && moveTarget && (
            <div className="px-4 pb-3.5 -mt-1 pl-[86px]">
              <MoveToPackageButton
                lessonId={l.id}
                clientId={moveTarget.clientId}
                remaining={moveTarget.remaining}
                total={moveTarget.total}
              />
            </div>
          )}
          </div>
        );
      })}
    </div>
  );
}
