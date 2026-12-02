// /dashboard/trading — private horse buying & selling ledger.
// Only profiles with trading_enabled reach this; everyone else gets 404.

import { notFound } from "next/navigation";
import { getTradingBoard, hasTrading, todayVilnius } from "@/services/horseTrading";
import { TradingBoardView } from "@/components/trading/trading-board";

export const dynamic = "force-dynamic";

export default async function TradingPage({ searchParams }: { searchParams: { new?: string } }) {
  if (!(await hasTrading())) notFound();
  const board = await getTradingBoard();
  const open = searchParams.new === "trip" || searchParams.new === "buy" ? searchParams.new : null;
  return <TradingBoardView board={board} today={todayVilnius()} openSheet={open} />;
}
