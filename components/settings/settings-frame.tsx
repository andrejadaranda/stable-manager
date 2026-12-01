"use client";

// Settings frame (2026-12-01): the hub at /dashboard/settings is a clean
// list; every sub-page gets one "‹ Settings" back bar instead of the old
// 18-link horizontal tab strip.

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SettingsFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const isHub = pathname === "/dashboard/settings";
  return (
    <div className="md:max-w-2xl md:mx-auto md:w-full pb-24">
      {!isHub && (
        <Link
          href="/dashboard/settings"
          prefetch
          className="inline-flex items-center gap-1 h-9 -ml-1 px-1 mb-2 text-[14px] font-semibold text-brand-700"
        >
          <span aria-hidden className="text-[18px] leading-none">‹</span> Settings
        </Link>
      )}
      {children}
    </div>
  );
}
