import { NextRequest, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { getAnalyticsDeepDive } from "@/lib/services/analytics";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);

  const sp = req.nextUrl.searchParams;
  const now = new Date();
  const year = parseInt(sp.get("year") ?? String(now.getFullYear()), 10) || now.getFullYear();
  const month = parseInt(sp.get("month") ?? String(now.getMonth() + 1), 10) || now.getMonth() + 1;

  const db = await getDb();
  const data = await getAnalyticsDeepDive({ db, userId, year, month });
  const prefs = await db.collection("user_preferences").findOne({ userId });

  return NextResponse.json({
    ...data,
    currency: prefs?.defaultCurrency ?? "INR",
  });
}
