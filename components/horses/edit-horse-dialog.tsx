"use client";

import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import {
  updateHorseAction,
  type UpdateHorseState,
} from "@/app/dashboard/horses/actions";
import type { HorseRow } from "@/services/horses";
import { HorsePhotoField } from "@/components/horses/horse-photo-field";

const initial: UpdateHorseState = { error: null, success: false };

export function EditHorseButton({ horse, className }: { horse: HorseRow; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-800 hover:bg-neutral-100"}
      >
        Edit
      </button>
      {open && <EditHorseDialog horse={horse} onClose={() => setOpen(false)} />}
    </>
  );
}

function EditHorseDialog({
  horse,
  onClose,
}: {
  horse: HorseRow;
  onClose: () => void;
}) {
  const [state, formAction] = useFormState<UpdateHorseState, FormData>(
    updateHorseAction,
    initial,
  );
  const h = horse as HorseRow & {
    breed?: string | null; date_of_birth?: string | null; color?: string | null; sex?: string | null;
    height_cm?: number | null; discipline?: string | null; microchip_id?: string | null; passport_no?: string | null;
    fei_id?: string | null; sire_name?: string | null; dam_name?: string | null; photo_url?: string | null;
    backup_contact_name?: string | null; backup_contact_phone?: string | null; backup_contact_relation?: string | null;
  };
  const [sex, setSex] = useState<string>(h.sex ?? "");
  const [active, setActive] = useState<boolean>(!!horse.active);

  useEffect(() => {
    if (state.success) onClose();
  }, [state.success, onClose]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  const chip = (on: boolean) =>
    `h-9 px-3.5 rounded-full text-[13px] font-semibold border ${on ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Edit horse">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-ink-900/40" />
      <form
        action={formAction}
        className="absolute inset-x-0 bottom-0 md:inset-auto md:left-1/2 md:top-10 md:-translate-x-1/2 md:w-[560px] bg-white rounded-t-[22px] md:rounded-2xl max-h-[94dvh] md:max-h-[calc(100dvh-5rem)] flex flex-col"
      >
        <div className="px-4 pt-3 pb-2.5 border-b border-ink-100 flex items-center justify-between gap-3">
          <div className="font-serif text-[20px] font-semibold text-ink-900">Edit {horse.name}</div>
          <button type="button" onClick={onClose} className="h-9 px-3 rounded-full bg-ink-50 text-[13px] font-semibold text-ink-700">Close</button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-5">
          <input type="hidden" name="horse_id" value={horse.id} />
          <input type="hidden" name="sex" value={sex} />
          <input type="hidden" name="status" value={active ? "active" : "inactive"} />

          {/* BASICS */}
          <section className="flex flex-col gap-3">
            <HorsePhotoField horseId={horse.id} initialUrl={h.photo_url ?? null} />
            <Field label="Name" name="name" type="text" required defaultValue={horse.name} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Breed" name="breed" type="text" defaultValue={h.breed ?? ""} placeholder="e.g. Trakehner" />
              <Field label="Born" name="date_of_birth" type="date" defaultValue={h.date_of_birth ?? ""} />
            </div>
            <div>
              <div className={LABEL}>Sex</div>
              <div className="flex flex-wrap gap-1.5">
                {[["mare", "Mare"], ["gelding", "Gelding"], ["stallion", "Stallion"], ["colt", "Colt"], ["filly", "Filly"]].map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setSex(sex === v ? "" : v)} className={chip(sex === v)}>{l}</button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Colour" name="color" type="text" defaultValue={h.color ?? ""} placeholder="bay, grey…" />
              <Field label="Height (cm)" name="height_cm" type="number" min="80" max="220" step="1" inputMode="numeric"
                defaultValue={h.height_cm != null ? String(h.height_cm) : ""} placeholder="165" />
            </div>
          </section>

          {/* WORK */}
          <section className="flex flex-col gap-3">
            <div className="text-[11px] font-bold tracking-wider text-ink-400">WORK</div>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setActive(true)} className={chip(active)}>Active</button>
              <button type="button" onClick={() => setActive(false)} className={chip(!active)}>Inactive / retired</button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Max lessons a day" name="daily_lesson_limit" type="number" min="0" step="1" inputMode="numeric" defaultValue={String(horse.daily_lesson_limit)} />
              <Field label="Max lessons a week" name="weekly_lesson_limit" type="number" min="0" step="1" inputMode="numeric" defaultValue={String(horse.weekly_lesson_limit)} />
            </div>
          </section>

          {/* PAPERS */}
          <details className="group rounded-2xl border border-ink-100 px-3.5 py-3">
            <summary className="list-none cursor-pointer flex items-center justify-between text-[14px] font-semibold text-ink-900">
              Papers &amp; pedigree <span className="text-ink-400 transition-transform group-open:rotate-90">›</span>
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Microchip" name="microchip_id" type="text" defaultValue={h.microchip_id ?? ""} placeholder="15 digits" />
                <Field label="Passport no." name="passport_no" type="text" defaultValue={h.passport_no ?? ""} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Sire (father)" name="sire_name" type="text" defaultValue={h.sire_name ?? ""} />
                <Field label="Dam (mother)" name="dam_name" type="text" defaultValue={h.dam_name ?? ""} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Discipline" name="discipline" type="text" defaultValue={h.discipline ?? ""} placeholder="jumping, dressage…" />
                <Field label="FEI ID" name="fei_id" type="text" defaultValue={h.fei_id ?? ""} placeholder="if registered" />
              </div>
            </div>
          </details>

          {/* NOTES */}
          <details className="group rounded-2xl border border-ink-100 px-3.5 py-3">
            <summary className="list-none cursor-pointer flex items-center justify-between text-[14px] font-semibold text-ink-900">
              Notes &amp; client bio <span className="text-ink-400 transition-transform group-open:rotate-90">›</span>
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className={LABEL}>Private notes (staff only)</span>
                <textarea name="notes" rows={3} defaultValue={horse.notes ?? ""} className={INPUT + " py-2 h-auto"} />
              </label>
              <label className="flex flex-col gap-1">
                <span className={LABEL}>Bio clients see</span>
                <textarea name="public_bio" rows={3} maxLength={600} defaultValue={horse.public_bio ?? ""}
                  placeholder="e.g. Chestnut mare with a white blaze, loves carrots, great with beginners."
                  className={INPUT + " py-2 h-auto"} />
              </label>
            </div>
          </details>

          {/* BACKUP CONTACT */}
          <details className="group rounded-2xl border border-ink-100 px-3.5 py-3">
            <summary className="list-none cursor-pointer flex items-center justify-between text-[14px] font-semibold text-ink-900">
              Emergency contact <span className="text-ink-400 transition-transform group-open:rotate-90">›</span>
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              <p className="text-[12px] text-ink-500 -mt-1">Who to call if the owner can&apos;t be reached.</p>
              <Field label="Name" name="backup_contact_name" type="text" defaultValue={h.backup_contact_name ?? ""} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Phone" name="backup_contact_phone" type="tel" defaultValue={h.backup_contact_phone ?? ""} placeholder="+370 6…" />
                <Field label="Who is it" name="backup_contact_relation" type="text" defaultValue={h.backup_contact_relation ?? ""} placeholder="vet, partner…" />
              </div>
            </div>
          </details>

          {state.error && (
            <p role="alert" className="text-[13px] text-alert-700 bg-alert-50 rounded-xl px-3 py-2">{state.error}</p>
          )}
        </div>

        <div className="px-4 pt-2 pb-[max(16px,env(safe-area-inset-bottom))] border-t border-ink-100">
          <Submit />
        </div>
      </form>
    </div>
  );
}

const LABEL = "text-[11px] font-bold tracking-wider text-ink-400 uppercase mb-1";
const INPUT = "h-11 rounded-xl border border-ink-200 bg-white px-3 text-[15px] text-ink-900 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-brand-200";

function Field(
  props: React.InputHTMLAttributes<HTMLInputElement> & { label: string },
) {
  const { label, ...rest } = props;
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className={LABEL}>{label}</span>
      <input className={INPUT + " w-full"} {...rest} />
    </label>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full h-12 rounded-2xl bg-brand-700 text-white text-[15px] font-semibold disabled:opacity-50"
    >
      {pending ? "Saving…" : "Save"}
    </button>
  );
}
