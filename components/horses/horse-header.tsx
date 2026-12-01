// Horse profile header (2026-12-01): green band matching the Horses hub —
// back link, photo/initials, name, the facts that matter, money badge,
// Edit, and the Work · Care · Money · Info tabs.

import Link from "next/link";
import type { HorseProfileSummary } from "@/services/horseProfile";
import { EditHorseButton } from "./edit-horse-dialog";
import { horseAsHorseRow } from "./HorseProfileHero";
import { LessonUseToggle } from "./lesson-use-toggle";

const TABS: Array<{ key: string; label: string }> = [
  { key: "work", label: "Work" },
  { key: "care", label: "Care" },
  { key: "money", label: "Money" },
];
const SEX: Record<string, string> = { mare: "mare", gelding: "gelding", stallion: "stallion", colt: "colt", filly: "filly" };

export function HorseHeader({
  horse,
  tab,
  outstandingCents,
  inLessons,
}: {
  horse: HorseProfileSummary;
  tab: string;
  outstandingCents: number;
  inLessons: boolean;
}) {
  const age = horse.date_of_birth
    ? Math.floor((Date.now() - new Date(horse.date_of_birth).getTime()) / (365.25 * 86400000))
    : null;
  const hx = horse as HorseProfileSummary & {
    color?: string | null; height_cm?: number | null; microchip_id?: string | null; passport_no?: string | null;
    sire_name?: string | null; dam_name?: string | null; fei_id?: string | null; discipline?: string | null; unique_number?: string | null;
  };
  const meta = [horse.breed, age != null && age >= 0 ? `${age} yrs` : null, horse.sex ? SEX[horse.sex] ?? horse.sex : null,
    hx.height_cm ? `${hx.height_cm} cm` : null, hx.color, hx.discipline]
    .filter(Boolean).join(" · ");
  const papers: Array<[string, string]> = ([
    ["Chip", hx.microchip_id], ["Passport", hx.passport_no], ["FEI", hx.fei_id],
    ["Sire", hx.sire_name], ["Dam", hx.dam_name], ["Stable no.", hx.unique_number],
  ] as Array<[string, string | null | undefined]>).filter(([, v]) => v && String(v).trim()) as Array<[string, string]>;
  const initials = horse.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  const boarder = !!horse.owner_client_id;

  return (
    <header className="-mx-4 -mt-2 md:mx-0 md:mt-0 bg-brand-700 text-white px-4 pt-3 pb-3 rounded-b-[22px] md:rounded-3xl">
      <Link href="/dashboard/horses" className="text-[13px] text-brand-200 hover:text-white">‹ Horses</Link>
      <div className="flex items-center gap-3 mt-2">
        {horse.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={horse.photo_url} alt="" className="w-14 h-14 rounded-2xl object-cover ring-2 ring-white/20" />
        ) : (
          <span className="w-14 h-14 rounded-2xl bg-brand-100 text-brand-800 font-bold text-[18px] inline-flex items-center justify-center">{initials}</span>
        )}
        <div className="flex-1 min-w-0">
          <h1 className="font-serif text-[26px] font-semibold leading-tight truncate">{horse.name}</h1>
          {meta && <div className="text-[12.5px] text-brand-200">{meta}</div>}
        </div>
        <div className="shrink-0">
          <EditHorseButton horse={horseAsHorseRow(horse)} className="h-9 px-3.5 rounded-xl border border-white/30 bg-white/10 text-white text-[13px] font-semibold hover:bg-white/20" />
        </div>
      </div>

      {(papers.length > 0 || horse.notes) && (
        <details className="mt-2 group">
          <summary className="list-none cursor-pointer text-[12px] text-brand-200 hover:text-white select-none">
            <span className="inline-block transition-transform group-open:rotate-90 mr-1">›</span>
            Papers &amp; notes
          </summary>
          <div className="mt-1.5 text-[12px] text-brand-100 leading-relaxed">
            {papers.length > 0 && <div>{papers.map(([k, v]) => `${k} ${v}`).join(" · ")}</div>}
            {horse.notes && <div className="mt-1 whitespace-pre-wrap text-brand-200">{horse.notes}</div>}
          </div>
        </details>
      )}

      <div className="flex flex-wrap gap-1.5 mt-2.5">
        {!horse.active && <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-white/15">Inactive</span>}
        {boarder ? (
          <Link href={`/dashboard/clients/${horse.owner_client_id}`} className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25">
            Boarder · {horse.owner_client_name ?? "owner"}
          </Link>
        ) : (
          <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-white/15">Stable horse</span>
        )}

        {outstandingCents > 0 && (
          <Link href={`/dashboard/horses/${horse.id}?tab=money`} className="text-[11.5px] font-bold px-2 py-0.5 rounded-full bg-alert-100 text-alert-800">
            Owes €{(outstandingCents / 100).toFixed(0)}
          </Link>
        )}
      </div>

      <LessonUseToggle horseId={horse.id} initial={inLessons} boarder={boarder} />

      <nav aria-label="Horse sections" className="flex bg-white/10 rounded-[10px] p-[3px] mt-3">
        {TABS.map((t) => (
          <Link key={t.key} href={t.key === "work" ? `/dashboard/horses/${horse.id}` : `/dashboard/horses/${horse.id}?tab=${t.key}`}
            scroll={false} aria-current={tab === t.key ? "page" : undefined}
            className={`flex-1 h-8 rounded-lg text-[13px] font-semibold inline-flex items-center justify-center ${tab === t.key ? "bg-white text-brand-700" : "text-brand-100 hover:text-white"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
