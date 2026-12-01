"use client";

// Mobile "New lesson" bottom sheet (2026-12-01). Private lesson in one
// screen: Who · When · Horse · Payment · Repeat · Note. Group lessons and
// rarer options open the full form via "Group lesson or more options".

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createLessonAction, type CreateLessonState } from "@/app/dashboard/calendar/actions";
import type { PackageSummaryRow } from "@/services/packages";
import type { ServiceRow } from "@/services/services";

type ClientOpt = { id: string; full_name: string; default_lesson_price?: number | null };
const pad = (n: number) => String(n).padStart(2, "0");
const TIMES: string[] = [];
for (let m = 7 * 60; m <= 21 * 60 + 45; m += 15) TIMES.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
const DURATIONS = [30, 45, 60, 90];

function nowRounded(): Date {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15);
  return d;
}

export function LessonCreateSheet({
  clients,
  horses,
  trainers,
  services = [],
  arenas = [],
  activePackagesByClient = {},
  initial,
  prefill,
  onClose,
  onFullForm,
}: {
  clients: ClientOpt[];
  horses: Array<{ id: string; name: string }>;
  trainers: Array<{ id: string; full_name: string | null; role: string }>;
  services?: ServiceRow[];
  arenas?: Array<{ id: string; name: string; color: string }>;
  activePackagesByClient?: Record<string, PackageSummaryRow>;
  initial?: { startsLocal?: string; endsLocal?: string };
  prefill?: { clientId?: string; horseId?: string; serviceId?: string; price?: number | null };
  onClose: () => void;
  onFullForm: () => void;
}) {
  const router = useRouter();
  const seed = initial?.startsLocal ? new Date(initial.startsLocal) : nowRounded();
  const seedDur = initial?.startsLocal && initial?.endsLocal
    ? Math.max(15, Math.round((+new Date(initial.endsLocal) - +new Date(initial.startsLocal)) / 60000))
    : 45;

  const [clientId, setClientId] = useState(prefill?.clientId ?? "");
  const [query, setQuery] = useState("");
  const [newClient, setNewClient] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [date, setDate] = useState(`${seed.getFullYear()}-${pad(seed.getMonth() + 1)}-${pad(seed.getDate())}`);
  const [time, setTime] = useState(`${pad(seed.getHours())}:${pad(seed.getMinutes())}`);
  const [dur, setDur] = useState(seedDur);
  const [horseId, setHorseId] = useState(prefill?.horseId ?? "");
  const [serviceId, setServiceId] = useState(prefill?.serviceId ?? "");
  const [price, setPrice] = useState(prefill?.price != null ? String(prefill.price) : "");
  const [priceTouched, setPriceTouched] = useState(prefill?.price != null);
  const [usePkg, setUsePkg] = useState(true);
  const [repeat, setRepeat] = useState(0);
  const [notes, setNotes] = useState("");
  const [overReason, setOverReason] = useState("");
  const [res, setRes] = useState<CreateLessonState | null>(null);
  const [busy, start] = useTransition();

  const client = clients.find((c) => c.id === clientId) ?? null;
  const pkg = clientId ? activePackagesByClient[clientId] ?? null : null;
  const onPkg = !!pkg && pkg.lessons_remaining > 0 && usePkg;
  const singles = useMemo(
    () => services.filter((s) => s.active && (s.sessions_included ?? 1) <= 1 && Number(s.base_price) > 0)
      .sort((a, b) => Number(a.base_price) - Number(b.base_price)),
    [services],
  );
  const defaultSingle = singles.find((s) => /vienkart|single|one[\s-]?off|drop[\s-]?in|trial/i.test(s.name)) ?? singles[0] ?? null;

  // Price auto-fill: service > client default > the single-lesson service.
  useEffect(() => {
    if (priceTouched || onPkg) return;
    const svc = services.find((s) => s.id === serviceId);
    if (svc) { setPrice(String(Number(svc.base_price))); return; }
    if (client?.default_lesson_price != null && Number(client.default_lesson_price) > 0) {
      setPrice(String(Number(client.default_lesson_price))); return;
    }
    if ((client || newClient) && defaultSingle) { setServiceId(defaultSingle.id); setPrice(String(Number(defaultSingle.base_price))); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, newClient, serviceId, onPkg]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  const pkgClientIds = new Set(Object.values(activePackagesByClient).filter((p) => p.lessons_remaining > 0).map((p) => p.client_id));
  const q = query.trim().toLowerCase();
  const list = (q
    ? clients.filter((c) => c.full_name.toLowerCase().includes(q))
    : clients.filter((c) => pkgClientIds.has(c.id))
  ).slice(0, 8);

  const timeOpts = TIMES.includes(time) ? TIMES : [...TIMES, time].sort();
  const durOpts = DURATIONS.includes(dur) ? DURATIONS : [...DURATIONS, dur].sort((a, b) => a - b);
  const soleTrainer = trainers.length === 1 ? trainers[0] : null;

  function submit(allowOverlap = false) {
    setRes(null);
    if (!clientId && !(newClient && newName.trim())) { setRes({ error: "Pick a client.", success: false }); return; }
    const s = new Date(`${date}T${time}`);
    if (Number.isNaN(s.getTime())) { setRes({ error: "Pick a date and time.", success: false }); return; }
    const e = new Date(s.getTime() + dur * 60000);
    const fd = new FormData();
    fd.set("lesson_type", "private");
    if (newClient) { fd.set("new_client_name", newName.trim()); fd.set("new_client_phone", newPhone.trim()); fd.set("client_id", ""); }
    else fd.set("client_id", clientId);
    fd.set("horse_id", horseId);
    fd.set("trainer_id", soleTrainer?.id ?? "");
    fd.set("service_id", onPkg ? "" : serviceId);
    fd.set("arena_id", arenas[0]?.id ?? "");
    fd.set("starts_at", s.toISOString());
    fd.set("ends_at", e.toISOString());
    fd.set("price", onPkg ? "0" : String(Number(price) || 0));
    if (onPkg && pkg) fd.set("package_id", pkg.id);
    fd.set("notes", notes);
    fd.set("allow_overlap", allowOverlap ? "true" : "false");
    if (repeat > 1) { fd.set("repeat_count", String(repeat)); fd.set("repeat_interval_weeks", "1"); }
    if (overReason.trim()) fd.set("over_limit_reason", overReason.trim());
    start(async () => {
      const r = await createLessonAction({ error: null, success: false }, fd);
      if (r.success && !(r.summary && r.summary.skipped > 0)) { onClose(); router.refresh(); return; }
      setRes(r);
      if (r.success) router.refresh();
    });
  }

  const chip = (on: boolean) =>
    `shrink-0 h-9 px-3.5 rounded-full text-[13px] font-semibold border ${on ? "bg-brand-700 border-brand-700 text-white" : "bg-white border-ink-200 text-ink-700"}`;
  const label = "text-[11px] font-bold tracking-wider text-ink-400 mb-1.5";

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="New lesson">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-ink-900/40" />
      <div className="absolute inset-x-0 bottom-0 bg-white rounded-t-[22px] max-h-[94dvh] flex flex-col">
        <div className="px-4 pt-2.5 pb-2 border-b border-ink-100">
          <div className="w-10 h-1 rounded bg-ink-200 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-3">
            <div className="font-serif text-[20px] font-semibold text-ink-900">New lesson</div>
            <button type="button" onClick={onClose} className="h-9 px-3 rounded-full bg-ink-50 text-[13px] font-semibold text-ink-700">Close</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-4">
          {/* WHO */}
          <section>
            <div className={label}>CLIENT</div>
            {client && !newClient ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-brand-50 px-3 py-2.5">
                <span className="text-[15px] font-semibold text-brand-800 truncate">{client.full_name}</span>
                <button type="button" onClick={() => { setClientId(""); setQuery(""); setPriceTouched(false); }} className="text-[12.5px] font-semibold text-ink-500">Change</button>
              </div>
            ) : newClient ? (
              <div className="flex flex-col gap-2">
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Full name"
                  className="h-11 rounded-xl border border-ink-200 px-3 text-[15px]" />
                <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="Phone (optional)" inputMode="tel"
                  className="h-11 rounded-xl border border-ink-200 px-3 text-[15px]" />
                <button type="button" onClick={() => setNewClient(false)} className="text-[12.5px] font-semibold text-ink-500 self-start">← Pick existing client</button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search client…"
                  className="h-11 rounded-xl border border-ink-200 px-3 text-[15px]" />
                {!q && list.length > 0 && <div className="text-[11.5px] text-ink-400">With an active package</div>}
                <div className="flex flex-wrap gap-1.5">
                  {list.map((c) => (
                    <button key={c.id} type="button" onClick={() => { setClientId(c.id); setPriceTouched(false); setServiceId(""); }} className={chip(false)}>
                      {c.full_name}{pkgClientIds.has(c.id) ? " · pkg" : ""}
                    </button>
                  ))}
                  <button type="button" onClick={() => { setNewClient(true); setNewName(query); }} className="shrink-0 h-9 px-3.5 rounded-full text-[13px] font-semibold border border-dashed border-brand-300 text-brand-700">+ New client</button>
                </div>
              </div>
            )}
          </section>

          {/* WHEN */}
          <section>
            <div className={label}>WHEN</div>
            <div className="grid grid-cols-[1.4fr_1fr] gap-2">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                className="h-11 rounded-xl border border-ink-200 bg-white px-3 text-[15px]" />
              <select value={time} onChange={(e) => setTime(e.target.value)}
                className="h-11 rounded-xl border border-ink-200 bg-white px-3 text-[15px] font-mono">
                {timeOpts.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="flex gap-1.5 mt-2">
              {durOpts.map((m) => <button key={m} type="button" onClick={() => setDur(m)} className={chip(dur === m)}>{m} min</button>)}
            </div>
          </section>

          {/* HORSE */}
          <section>
            <div className={label}>HORSE</div>
            <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4">
              <button type="button" onClick={() => setHorseId("")} className={chip(horseId === "")}>Later</button>
              {horses.map((h) => <button key={h.id} type="button" onClick={() => setHorseId(h.id)} className={chip(horseId === h.id)}>{h.name}</button>)}
            </div>
          </section>

          {/* PAYMENT */}
          <section>
            <div className={label}>PAYMENT</div>
            {onPkg && pkg ? (
              <div className="rounded-2xl bg-brand-50 px-3 py-3 flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold text-brand-700">
                  Package · lesson {pkg.total_lessons - pkg.lessons_remaining + 1} of {pkg.total_lessons}
                </span>
                <button type="button" onClick={() => setUsePkg(false)} className="text-[12.5px] font-semibold text-ink-500">Pay per lesson</button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {pkg && pkg.lessons_remaining > 0 && (
                  <button type="button" onClick={() => setUsePkg(true)}
                    className="h-11 rounded-2xl border-[1.5px] border-dashed border-brand-300 text-[14px] font-semibold text-brand-700">
                    Use package · {pkg.lessons_remaining} left
                  </button>
                )}
                {singles.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto -mx-4 px-4">
                    {singles.slice(0, 5).map((s) => (
                      <button key={s.id} type="button" onClick={() => { setServiceId(s.id); setPrice(String(Number(s.base_price))); setPriceTouched(true); }} className={chip(serviceId === s.id)}>
                        {s.name} · €{Number(s.base_price).toFixed(0)}
                      </button>
                    ))}
                  </div>
                )}
                <label className="flex items-center gap-2 h-11 rounded-xl border border-ink-200 px-3">
                  <span className="text-[15px] text-ink-500">€</span>
                  <input inputMode="decimal" value={price} onChange={(e) => { setPrice(e.target.value.replace(",", ".")); setPriceTouched(true); }}
                    placeholder="Price" className="flex-1 min-w-0 text-[15px] outline-none bg-transparent" />
                </label>
              </div>
            )}
          </section>

          {/* REPEAT */}
          <section>
            <div className={label}>REPEAT WEEKLY</div>
            <div className="flex gap-1.5">
              {[0, 4, 8, 12].map((n) => (
                <button key={n} type="button" onClick={() => setRepeat(n)} className={chip(repeat === n)}>{n === 0 ? "Once" : `${n} weeks`}</button>
              ))}
            </div>
          </section>

          {/* NOTE */}
          <section>
            <div className={label}>NOTE</div>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Optional"
              className="w-full rounded-xl border border-ink-200 px-3 py-2 text-[15px]" />
          </section>

          {res?.error && (
            <div role="alert" className="rounded-xl bg-alert-50 text-alert-700 text-[13px] px-3 py-2">
              {res.error}
              {/limit/i.test(res.error) && (
                <input value={overReason} onChange={(e) => setOverReason(e.target.value)} placeholder="Reason to override (then Create again)"
                  className="mt-2 w-full h-10 rounded-lg border border-alert-200 bg-white px-2 text-[14px] text-ink-900" />
              )}
            </div>
          )}
          {res?.conflict && res.conflict.items.length > 0 && (
            <div className="rounded-xl bg-alert-50 px-3 py-2 text-[13px] text-alert-800">
              <div className="font-semibold mb-1">Overlaps with:</div>
              {res.conflict.items.map((it) => <div key={it.id}>{it.label}</div>)}
              {res.conflict.canOverride && (
                <button type="button" disabled={busy} onClick={() => submit(true)} className="mt-2 h-9 px-3 rounded-lg bg-alert-600 text-white font-semibold">Create anyway</button>
              )}
            </div>
          )}
          {res?.summary && res.summary.skipped > 0 && (
            <div className="rounded-xl bg-saddle-50 px-3 py-2 text-[13px] text-saddle-800">
              Created {res.summary.created} of {res.summary.created + res.summary.skipped} — {res.summary.skipped} skipped (busy slot or horse limit).
            </div>
          )}

          <button type="button" onClick={onFullForm} className="text-[13px] font-semibold text-ink-500 underline underline-offset-2 self-start">
            Group lesson or more options
          </button>
        </div>

        <div className="px-4 pt-2 pb-[max(16px,env(safe-area-inset-bottom))] border-t border-ink-100">
          <button type="button" disabled={busy} onClick={() => submit(false)}
            className="w-full h-12 rounded-2xl bg-brand-700 text-white text-[15px] font-semibold disabled:opacity-50">
            {busy ? "Saving…" : repeat > 1 ? `Create ${repeat} lessons` : "Create lesson"}
          </button>
        </div>
      </div>
    </div>
  );
}
