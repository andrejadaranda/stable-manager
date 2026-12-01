// Calendar route loading skeleton.

import { Skeleton } from "@/components/ui";

export default function CalendarLoading() {
  return (
    <>
    {/* Phone: same green header as the agenda so navigation feels instant */}
    <div className="md:hidden -mx-4 -mt-2">
      <div className="bg-brand-700 rounded-b-[22px] px-3.5 pt-3 pb-3">
        <div className="h-8 w-40 rounded-lg bg-white/15 animate-pulse" />
        <div className="h-7 mt-2.5 rounded-[10px] bg-white/10" />
        <div className="grid grid-cols-7 gap-1 mt-2.5">
          {Array.from({ length: 7 }).map((_, i) => <div key={i} className="h-[58px] rounded-xl bg-white/10 animate-pulse" />)}
        </div>
      </div>
      <div className="px-3.5 pt-4 flex flex-col gap-2.5">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-[72px] rounded-2xl bg-white border border-ink-100 animate-pulse" />)}
      </div>
    </div>
    <div className="hidden md:flex flex-col gap-5">
      {/* Hero */}
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div className="flex flex-col gap-2 min-w-0">
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-3 w-48" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-10 w-24" rounded="xl" />
          <Skeleton className="h-10 w-32" rounded="xl" />
        </div>
      </div>

      {/* Time grid placeholder */}
      <div className="bg-white rounded-2xl shadow-soft p-4">
        <div className="grid grid-cols-[56px_repeat(7,1fr)] gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-6" />
          ))}
          {Array.from({ length: 56 }).map((_, i) => (
            <Skeleton key={i + 100} className="h-12" />
          ))}
        </div>
      </div>
    </div>
    </>
  );
}
