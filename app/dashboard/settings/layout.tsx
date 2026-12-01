// Settings layout (2026-12-01): no more tab strip. /dashboard/settings is
// a grouped hub (see page.tsx); sub-pages get a "‹ Settings" back bar.

import { requirePageRole } from "@/lib/auth/redirects";
import { SettingsFrame } from "@/components/settings/settings-frame";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole("owner", "employee", "client");
  return <SettingsFrame>{children}</SettingsFrame>;
}
