"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/lib/auth/actions";
import type { Role } from "@/lib/auth/session";
import type { StableFeatures, FeatureKey } from "@/services/features";
import { BrandIcon, Wordmark } from "@/components/brand/logo";

type Item = {
  href: string;
  label: string;
  icon: React.ReactNode;
  /** If set, hide nav item when this feature is disabled. */
  feature?: FeatureKey;
  /** Stable key for matching the live badge counts from layout props. */
  badgeKey?: "inbox";
  /** When set, render a small section heading above this item. */
  section?: string;
};

// Personal (B2C) owners get a trimmed nav — no clients, no inbox,
// no payments collected from other clients, no team. Just their own
// horses, calendar, sessions, expenses.
// Calendar is intentionally excluded — Personal owners have no clients,
// so the calendar UI would be an empty trap. Their workflow centers on
// horses + sessions logged after the fact, not scheduled lessons.
const PERSONAL_NAV: Item[] = [
  { href: "/dashboard",          label: "Overview",  icon: <IconHome /> },
  { href: "/dashboard/horses",   label: "My horses", icon: <IconHorse /> },
  { href: "/dashboard/sessions", label: "Sessions",  icon: <IconActivity />, feature: "sessions" },
  { href: "/dashboard/welfare",  label: "Welfare",   icon: <IconHeart /> },
  { href: "/dashboard/expenses", label: "Expenses",  icon: <IconReceipt /> },
];

const NAV: Record<Role, Item[]> = {
  owner: [
    { href: "/dashboard",               label: "Overview",      icon: <IconHome /> },
    { href: "/dashboard/calendar",      label: "Calendar",      icon: <IconCal />  },
    { href: "/dashboard/horses",        label: "Horses",        icon: <IconHorse /> },
    { href: "/dashboard/clients",         label: "Clients",         icon: <IconUsers /> },
    { href: "/dashboard/chat",            label: "Messages",        icon: <IconChat />, feature: "chat", badgeKey: "inbox" },
    // Money hub + the money tools, kept together at the bottom of the nav.
    { href: "/dashboard/finance",         label: "Money",           icon: <IconChart />, section: "Money" },
    { href: "/dashboard/team",            label: "Team",            icon: <IconShield />, section: "Manage" },
    { href: "/dashboard/settings",        label: "Settings",        icon: <IconCog /> },
    { href: "/dashboard/settings/profile", label: "My profile",     icon: <IconUsers /> },
  ],
  employee: [
    { href: "/dashboard",               label: "Overview",      icon: <IconHome /> },
    { href: "/dashboard/calendar",      label: "Calendar",      icon: <IconCal />  },
    { href: "/dashboard/horses",        label: "Horses",        icon: <IconHorse /> },
    { href: "/dashboard/clients",         label: "Clients",         icon: <IconUsers /> },
    { href: "/dashboard/chat",            label: "Messages",        icon: <IconChat />, feature: "chat", badgeKey: "inbox" },
    { href: "/dashboard/settings/profile", label: "My profile",     icon: <IconCog />, section: "Account" },
  ],
  client: [
    { href: "/dashboard/my-lessons",   label: "My Lessons",  icon: <IconCal />      },
    { href: "/dashboard/my-horses",    label: "My Horses",   icon: <IconHorse />    },
    { href: "/dashboard/my-sessions",  label: "My Rides",    icon: <IconActivity />, feature: "sessions" },
    { href: "/dashboard/my-payments",  label: "My Payments", icon: <IconCash />     },
    { href: "/dashboard/my-invoices",  label: "My Invoices", icon: <IconReceipt />  },
    { href: "/dashboard/chat",         label: "Messages",    icon: <IconChat />, feature: "chat" },
  ],
};

const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  employee: "Employee",
  client: "Client",
};

export function Sidebar({
  role,
  accountType = "business",
  email,
  fullName = null,
  features,
  photoUrl,
  inboxCount = 0,
  trading = false,
}: {
  role: Role;
  /** Personal accounts get a trimmed nav (no clients, inbox, team). */
  accountType?: "business" | "personal";
  email: string;
  /** Display name; falls back to email when absent. */
  fullName?: string | null;
  features: StableFeatures;
  photoUrl?: string | null;
  /** Sum of pending lesson_requests + care_requests + join_requests.
   *  Only owners/employees of business stables see this — the layout
   *  short-circuits the queries for personal accounts + clients. */
  inboxCount?: number;
  /** Private horse-trading ledger (owner profiles with trading_enabled). */
  trading?: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Personal (B2C) owners short-circuit the role NAV — they're technically
  // "owner" of a personal stable but should only see the solo-mode menu.
  const baseItems = accountType === "personal" && role === "owner" ? PERSONAL_NAV : NAV[role];
  const filtered = baseItems.filter((it) => !it.feature || features[it.feature]);
  const moneyIdx = filtered.findIndex((it) => it.href === "/dashboard/finance");
  const items: Item[] = trading && moneyIdx >= 0
    ? [...filtered.slice(0, moneyIdx + 1), { href: "/dashboard/trading", label: "Horse trading", icon: <IconHorse /> }, ...filtered.slice(moneyIdx + 1)]
    : filtered;

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (open) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => { document.body.style.overflow = prev; };
    }
  }, [open]);

  const initial = ((fullName || email)?.[0] || "?").toUpperCase();

  return (
    <>
      {/* MOBILE TOP BAR ----------------------------------------------- */}
      <div className="md:hidden sticky top-0 z-20 flex items-center justify-between px-4 py-3 bg-surface/80 backdrop-blur-md border-b border-ink-200/60">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          className="p-1 -ml-1 rounded-lg text-ink-700 hover:bg-ink-100/60"
        >
          <Hamburger />
        </button>
        <Brand small />
        <Avatar initial={initial} small />
      </div>

      {/* BACKDROP ----------------------------------------------------- */}
      {open && (
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close menu"
          className="md:hidden fixed inset-0 z-30 bg-ink-900/40 backdrop-blur-sm"
        />
      )}

      {/* SIDEBAR ------------------------------------------------------ */}
      <aside
        className={`
          fixed md:sticky md:top-0 inset-y-0 left-0 z-40
          w-72 md:w-64 h-screen h-[100dvh]
          bg-surface/90 backdrop-blur-md md:bg-transparent
          border-r border-navy-100/40
          flex flex-col
          transform transition-transform duration-200 ease-out
          ${open ? "translate-x-0" : "-translate-x-full"}
          md:translate-x-0
        `}
      >
        <div className="px-5 pt-6 pb-4 hidden md:flex items-center gap-2">
          <Brand />
        </div>

        <Link
          href="/dashboard/settings/profile"
          className="mx-3 mt-4 md:mt-2 mb-2 px-3 py-3 rounded-xl bg-white shadow-soft hover:shadow-lift transition-shadow flex items-center gap-3 group"
        >
          <Avatar initial={initial} photoUrl={photoUrl} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink-900 truncate">{fullName || email}</p>
            <p className="text-[10.5px] uppercase tracking-[0.14em] text-ink-500 mt-0.5">
              {ROLE_LABEL[role]}
            </p>
          </div>
          <span className="hidden md:inline text-ink-400 group-hover:text-brand-600 transition-colors">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2L10 21h4l.6-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>
            </svg>
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close menu"
          className="md:hidden absolute top-3 right-3 w-9 h-9 rounded-full bg-white/80 hover:bg-white text-ink-500 hover:text-ink-900 inline-flex items-center justify-center shadow-soft"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="6" y1="6" x2="18" y2="18" />
            <line x1="6" y1="18" x2="18" y2="6" />
          </svg>
        </button>

        <div className="mx-5 my-2 h-px bg-navy-100/50" aria-hidden />

        {/* Search trigger — opens the Cmd+K palette via custom event so
            the click works without re-using a global keyboard binding. */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("longrein:open-search"))}
          className="
            mx-3 mb-2 px-3 py-2 rounded-xl
            flex items-center gap-3 text-sm text-ink-500
            bg-white/40 hover:bg-white/80 transition-colors
          "
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.5" y2="16.5" />
          </svg>
          <span className="flex-1 text-left">Search…</span>
          <kbd className="hidden md:inline-flex items-center px-1.5 h-5 rounded border border-ink-200 text-[10px] font-medium text-ink-500">⌘K</kbd>
        </button>

        <nav className="flex-1 px-3 py-2 flex flex-col gap-0.5 overflow-y-auto">
          {items.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== "/dashboard" && pathname.startsWith(item.href + "/") &&
                !items.some((o) => o.href !== item.href && o.href.startsWith(item.href + "/") && (pathname === o.href || pathname.startsWith(o.href + "/")))) ||
              (item.href === "/dashboard" && pathname === "/dashboard");
            // Live badge count for this nav item. Only "inbox" is wired today;
            // additional badgeKey values can plug into the same prop API later.
            const badge = item.badgeKey === "inbox" ? inboxCount : 0;
            return (
              <div key={item.href} className="contents">
              {item.section && (
                <p className="px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-400">
                  {item.section}
                </p>
              )}
              <Link
                href={item.href}
                className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
                  isActive
                    ? "bg-brand-700 text-white font-medium shadow-sm"
                    : "text-ink-700 hover:bg-white/70 hover:text-brand-700"
                }`}
              >
                <span
                  className={`shrink-0 transition-colors ${
                    isActive ? "text-brand-300" : "text-ink-400 group-hover:text-navy-600"
                  }`}
                >
                  {item.icon}
                </span>
                <span className="flex-1 min-w-0 truncate">{item.label}</span>
                {badge > 0 && (
                  <span
                    aria-label={`${badge} pending`}
                    className={`shrink-0 inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full text-[11px] font-semibold leading-none tabular-nums ${
                      isActive
                        ? "bg-white text-brand-700"
                        : "bg-brand-600 text-white"
                    }`}
                  >
                    {badge > 99 ? "99+" : badge}
                  </span>
                )}
              </Link>
              </div>
            );
          })}
        </nav>

        <div className="px-3 pt-3 pb-28 md:pb-3 border-t border-ink-200/50 flex flex-col gap-1">
          {role === "owner" && (
            <div className="hidden md:block">
            <Link
              href="/dashboard/settings"
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] text-ink-600 hover:bg-white/70 hover:text-ink-900 transition-colors"
            >
              <span className="text-ink-400"><IconCog /></span>
              Settings
            </Link>
            </div>
          )}
          <form action={logoutAction}>
            <button
              type="submit"
              className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] text-ink-500 hover:bg-white/70 hover:text-ink-900 transition-colors"
            >
              <span className="text-ink-400"><IconExit /></span>
              Sign out
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}

function Brand({ small }: { small?: boolean }) {
  // Shared brand mark — see components/brand/logo.tsx. The "small"
  // prop maps to the sidebar's collapsed mobile chrome.
  const size = small ? "sm" : "md";
  return (
    <div className="flex items-center gap-2.5">
      <BrandIcon size={size} />
      <Wordmark  size={size} />
    </div>
  );
}

function Avatar({
  initial,
  small,
  photoUrl,
}: {
  initial: string;
  small?: boolean;
  photoUrl?: string | null;
}) {
  const size = small ? "w-8 h-8 text-sm" : "w-9 h-9 text-sm";
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt=""
        className={`${size} shrink-0 rounded-full object-cover ring-1 ring-white`}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`${size} shrink-0 inline-flex items-center justify-center rounded-full bg-brand-500 text-white font-semibold`}
    >
      {initial}
    </span>
  );
}

function Hamburger() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
    </svg>
  );
}

/* ------- nav glyphs (kept simple to avoid icon-lib dependency) ------- */
function IconHome() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11.5L12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>;
}
function IconCal() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>;
}
function IconHorse() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 19c0-3 2-5 5-5h4l3-3 2 1-1 3-2 1v3"/><path d="M5 19h13"/><path d="M9 8l-2-2 2-2 2 2"/></svg>;
}
function IconUsers() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><circle cx="17" cy="9" r="2.5"/><path d="M21 19c0-2-1.5-4-4-4"/></svg>;
}
function IconCash() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>;
}
function IconReceipt() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3h14v18l-3-2-3 2-2-2-3 2-3-2z"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>;
}
function IconChart() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20V4"/><path d="M4 20h16"/><rect x="7" y="12" width="3" height="5"/><rect x="12" y="8" width="3" height="9"/><rect x="17" y="5" width="3" height="12"/></svg>;
}
function IconShield() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/></svg>;
}
function IconCog() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2L10 21h4l.6-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/></svg>;
}
function IconExit() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></svg>;
}
function IconChat() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H8l-4 3z"/></svg>;
}
function IconActivity() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>;
}
function IconHeart() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6.5 5.5 5.5 0 0 1 21.5 12C19 16.5 12 21 12 21z"/></svg>;
}
function IconWrench() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-7 7 2 2 7-7a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.4-2.4z"/></svg>;
}
function IconInbox() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 13l3-9h12l3 9"/><path d="M3 13v6a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-6"/><path d="M8 13h2a2 2 0 0 0 4 0h2"/></svg>;
}
