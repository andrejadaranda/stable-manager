// /dashboard/settings — one clear hub (2026-12-01). Grouped by what you
// are trying to do, each row says in plain words what's inside. Rarely
// used tools sit in a closed "More" section at the bottom.

import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getStableFeatures, type FeatureKey } from "@/services/features";

export const dynamic = "force-dynamic";

type Row = { href: string; label: string; sub: string; icon: keyof typeof ICONS; ownerOnly?: boolean; feature?: FeatureKey };
type Group = { title: string; rows: Row[]; more?: boolean };

const GROUPS: Group[] = [
  {
    title: "Your stable",
    rows: [
      { href: "/dashboard/settings/stable", label: "Stable details", sub: "Name, public page, join link, data export", icon: "home", ownerOnly: true },
      { href: "/dashboard/settings/hours", label: "Hours & holidays", sub: "When lessons can be booked", icon: "clock", ownerOnly: true },
      { href: "/dashboard/settings/brand", label: "Logo & colours", sub: "Used on invoices and your public page", icon: "brush", ownerOnly: true },
    ],
  },
  {
    title: "Lessons & horses",
    rows: [
      { href: "/dashboard/settings/services", label: "Prices & services", sub: "Lesson types and what they cost", icon: "tag", ownerOnly: true, feature: "services" },
      { href: "/dashboard/settings/boarding", label: "Boarding rates", sub: "Monthly prices for boarders", icon: "barn", ownerOnly: true, feature: "boarding" },
      { href: "/dashboard/settings/arenas", label: "Arenas", sub: "Where lessons happen", icon: "grid", ownerOnly: true },
      { href: "/dashboard/horses", label: "Horse care intervals", sub: "Farrier, dentist, vet — open Horses › Care settings", icon: "heart", ownerOnly: true },
    ],
  },
  {
    title: "Money",
    rows: [
      { href: "/dashboard/settings/issuer", label: "Invoice details", sub: "Company name, code and bank shown on invoices", icon: "doc", ownerOnly: true },
      { href: "/dashboard/settings/billing", label: "Longrein plan", sub: "Your subscription", icon: "card", ownerOnly: true },
    ],
  },
  {
    title: "You",
    rows: [
      { href: "/dashboard/settings/profile", label: "My profile", sub: "Your name, photo and activity", icon: "user" },
      { href: "/dashboard/settings/security", label: "Password & login", sub: "Password and two-step login", icon: "lock" },
      { href: "/dashboard/settings/calendar", label: "Phone calendar sync", sub: "See lessons in Apple or Google Calendar", icon: "cal" },
    ],
  },
  {
    title: "More",
    more: true,
    rows: [
      { href: "/dashboard/settings/features", label: "Turn features on/off", sub: "Hide parts of the app you don't use", icon: "toggle", ownerOnly: true },
      { href: "/dashboard/settings/weather", label: "Weather alerts", sub: "Warnings before outdoor lessons", icon: "sun", ownerOnly: true },
      { href: "/dashboard/settings/session-types", label: "Ride types", sub: "Custom types for logged rides", icon: "list", ownerOnly: true },
      { href: "/dashboard/settings/integrations", label: "Integrations", sub: "Connected apps", icon: "plug" },
      { href: "/dashboard/settings/import", label: "Import data", sub: "Bring clients and horses from a spreadsheet", icon: "upload", ownerOnly: true },
      { href: "/dashboard/settings/activity", label: "Activity log", sub: "Who changed what", icon: "list", ownerOnly: true },
    ],
  },
];

export default async function SettingsHub() {
  const session = await getSession().catch(() => null);
  if (!session) redirect("/login");
  const owner = session.role === "owner";
  const features = owner ? await getStableFeatures().catch(() => null) : null;

  const groups = GROUPS.map((g) => ({
    ...g,
    rows: g.rows.filter((r) => (!r.ownerOnly || owner) && (!r.feature || !features || features[r.feature])),
  })).filter((g) => g.rows.length > 0);

  return (
    <div className="flex flex-col gap-5">
      <header className="pt-1">
        <h1 className="font-serif font-semibold text-[28px] text-ink-900 leading-tight">Settings</h1>
      </header>

      {groups.map((g) => {
        const list = (
          <div className="bg-white rounded-2xl border border-ink-100 overflow-hidden">
            {g.rows.map((r, i) => (
              <Link key={r.href} href={r.href} className={`flex items-center gap-3 px-4 py-3 hover:bg-ink-50/60 ${i ? "border-t border-ink-50" : ""}`}>
                <span className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 inline-flex items-center justify-center shrink-0">
                  <Icon name={r.icon} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-semibold text-ink-900">{r.label}</span>
                  <span className="block text-[12.5px] text-ink-500 truncate">{r.sub}</span>
                </span>
                <span aria-hidden className="text-ink-300 text-[18px]">›</span>
              </Link>
            ))}
          </div>
        );
        return g.more ? (
          <details key={g.title} className="group">
            <summary className="list-none cursor-pointer px-1 pb-1.5 text-[11px] font-bold tracking-wider text-ink-400 flex items-center gap-1">
              MORE <span className="transition-transform group-open:rotate-90">›</span>
            </summary>
            {list}
          </details>
        ) : (
          <section key={g.title}>
            <div className="px-1 pb-1.5 text-[11px] font-bold tracking-wider text-ink-400">{g.title.toUpperCase()}</div>
            {list}
          </section>
        );
      })}
    </div>
  );
}

const ICONS = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  clock: "M12 7v5l3 2M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z",
  brush: "M14 4l6 6-8 8H6v-6zM4 20h4",
  tag: "M3 12V4h8l10 10-8 8zM7.5 7.5h.01",
  barn: "M3 21V10l9-6 9 6v11M8 21v-6h8v6",
  grid: "M4 4h16v16H4zM4 12h16M12 4v16",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  card: "M3 6h18v12H3zM3 10h18",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  lock: "M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3",
  cal: "M4 6h16v15H4zM4 10h16M8 3v4M16 3v4",
  toggle: "M7 8h10a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8zM16 12h.01",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}
