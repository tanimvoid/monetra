import { NextRequest, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { processDueRecurringTransactions } from "@/lib/services/recurring";
import {
  getDashboardData,
  type AnalyticsPeriodMode,
} from "@/lib/services/analytics";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);
  await processDueRecurringTransactions(userId);

  const sp = req.nextUrl.searchParams;
  const now = new Date();
  const mode = (sp.get("mode") as AnalyticsPeriodMode) || "month";
  const year = parseInt(sp.get("year") ?? String(now.getFullYear()), 10) || now.getFullYear();
  const month = parseInt(sp.get("month") ?? String(now.getMonth() + 1), 10) || now.getMonth() + 1;
  const granularity =
    (sp.get("granularity") as "daily" | "weekly" | "monthly") || "monthly";
  const startDate = sp.get("startDate");
  const endDate = sp.get("endDate");

  const db = await getDb();
  const data = await getDashboardData({
    db,
    userId,
    mode,
    year,
    month,
    granularity,
    startDate,
    endDate,
  });

  return NextResponse.json(data);
}
