import { NextRequest, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { preferencesSchema } from "@/lib/validations";
import { recordAuditLog } from "@/lib/audit";
import { DEFAULT_DASHBOARD_WIDGETS } from "@/lib/constants";

export async function GET() {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);
  const db = await getDb();
  const prefs = await db.collection("user_preferences").findOne({ userId });

  return NextResponse.json({
    preferences: {
      defaultCurrency: prefs?.defaultCurrency ?? "INR",
      dateFormat: prefs?.dateFormat ?? "dd MMM yyyy",
      firstDayOfWeek: prefs?.firstDayOfWeek ?? 1,
      monthlyBudgetResetDay: prefs?.monthlyBudgetResetDay ?? 1,
      budgetAlertThreshold: prefs?.budgetAlertThreshold ?? 80,
      dashboardWidgets:
        prefs?.dashboardWidgets ??
        DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
    },
  });
}

export async function PATCH(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const body = await req.json().catch(() => null);
  const parsed = preferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const userId = session.user.id;
  await ensureUserSeeded(userId);
  const db = await getDb();

  const existing = await db.collection("user_preferences").findOne({ userId });
  const updates = {
    ...parsed.data,
    updatedAt: new Date(),
  };

  await db
    .collection("user_preferences")
    .updateOne({ userId }, { $set: updates });

  await recordAuditLog({
    userId,
    entityType: "preferences",
    entityId: userId,
    action: "updated",
    summary: "Updated financial & dashboard preferences",
    before: existing ? { defaultCurrency: existing.defaultCurrency, dateFormat: existing.dateFormat } : null,
    after: updates,
    db,
  });

  const updated = await db.collection("user_preferences").findOne({ userId });
  return NextResponse.json({
    preferences: {
      defaultCurrency: updated?.defaultCurrency ?? "INR",
      dateFormat: updated?.dateFormat ?? "dd MMM yyyy",
      firstDayOfWeek: updated?.firstDayOfWeek ?? 1,
      monthlyBudgetResetDay: updated?.monthlyBudgetResetDay ?? 1,
      budgetAlertThreshold: updated?.budgetAlertThreshold ?? 80,
      dashboardWidgets:
        updated?.dashboardWidgets ??
        DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
    },
  });
}
