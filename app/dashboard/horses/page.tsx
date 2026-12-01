// /dashboard/horses — the horses hub (2026-12-01): roster + welfare +
// sessions + care due in one screen (Welfare and Sessions pages now
// redirect here). Cards open the full horse profile.

import Link from "next/link";
import { requirePageRole } from "@/lib/auth/redirects";
import { listClients } from "@/services/clients";
import { getHorseBoard } from "@/services/horseBoard";
import { HorsesBoard } from "@/components/horses/horses-board";
import { CreateHorsePanel } from "@/components/horses/create-horse-form";
import { LogSessionPanel } from "@/components/sessions/log-session-panel";
import { CareSettingsButton } from "@/components/horses/care-settings-button";
import { getCareDefaults } from "@/services/careSettings";

export const dynamic = "force-dynamic";

export default async function HorsesPage() {
  const session = await requirePageRole("owner", "employee");

  const [board, clients, careDefaults] = await Promise.all([
    getHorseBoard(),
    getCareDefaults().catch(() => ({})),
    listClients({ activeOnly: true }).catch(() => [] as Array<{ id: string; full_name: string }>),
  ]);
  const clientOptions = clients.map((c) => ({ id: c.id, full_name: c.full_name }));
  const horseOptions = board.horses.filter((h) => h.active && !h.departed).map((h) => ({ id: h.id, name: h.name }));

  return (
    <HorsesBoard
      board={board}
      actions={
        <>
          <LogSessionPanel horses={horseOptions} clients={clientOptions} />
          {session.role === "owner" && <CareSettingsButton defaults={careDefaults} />}
          {session.role === "owner" && (
            <Link href="/dashboard/horses/profitability"
              className="hidden md:inline-flex h-10 px-3.5 items-center rounded-xl text-sm font-medium text-white bg-white/10 hover:bg-white/20">
              Profitability
            </Link>
          )}
          <CreateHorsePanel clients={clientOptions} />
        </>
      }
    />
  );
}
