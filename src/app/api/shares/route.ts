import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { addDays } from "date-fns";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { createShareSchema } from "@/lib/validations";
import { recordAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  const sp = req.nextUrl.searchParams;
  const year = sp.get("year");
  const month = sp.get("month");

  const filter: Record<string, unknown> = { userId };
  if (year && month) {
    filter.year = Number(year);
    filter.month = Number(month);
  }

  const db = await getDb();
  const docs = await db
    .collection("budget_shares")
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();

  return NextResponse.json({
    shares: docs.map((d) => ({
      id: d._id.toString(),
      token: String(d.token),
      title: String(d.title),
      note: String(d.note ?? ""),
      year: Number(d.year),
      month: Number(d.month),
      selectedBudgetIds: Array.isArray(d.selectedBudgetIds)
        ? d.selectedBudgetIds.map((x: unknown) => String(x))
        : [],
      selectedPlanIds: Array.isArray(d.selectedPlanIds)
        ? d.selectedPlanIds.map((x: unknown) => String(x))
        : [],
      options: {
        showSpent: Boolean(d.options?.showSpent ?? true),
        showTotals: Boolean(d.options?.showTotals ?? true),
        showNotes: Boolean(d.options?.showNotes ?? false),
      },
      expiresAt: d.expiresAt ? new Date(d.expiresAt).toISOString() : null,
      isActive: Boolean(d.isActive ?? true),
      viewCount: Number(d.viewCount ?? 0),
      createdAt: d.createdAt?.toISOString?.() ?? new Date().toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const body = await req.json().catch(() => null);
  const parsed = createShareSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const userId = session.user.id;
  const db = await getDb();

  const validBudgetIds = parsed.data.selectedBudgetIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  const validPlanIds = parsed.data.selectedPlanIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  // Verify ownership of selected budgets and planned items
  const [ownedBudgets, ownedPlans] = await Promise.all([
    validBudgetIds.length > 0
      ? db
          .collection("budgets")
          .find({ _id: { $in: validBudgetIds }, userId })
          .project({ _id: 1 })
          .toArray()
      : Promise.resolve([]),
    validPlanIds.length > 0
      ? db
          .collection("planned_expenses")
          .find({ _id: { $in: validPlanIds }, userId })
          .project({ _id: 1 })
          .toArray()
      : Promise.resolve([]),
  ]);

  if (ownedBudgets.length === 0 && ownedPlans.length === 0) {
    return NextResponse.json(
      { error: "Select at least one valid budget or planned item" },
      { status: 400 }
    );
  }

  const token = crypto.randomBytes(18).toString("base64url");
  const now = new Date();
  const expiresAt = parsed.data.expiresInDays
    ? addDays(now, parsed.data.expiresInDays)
    : null;

  const doc = {
    userId,
    token,
    title: parsed.data.title,
    note: parsed.data.note ?? "",
    year: parsed.data.year,
    month: parsed.data.month,
    selectedBudgetIds: ownedBudgets.map((b) => b._id),
    selectedPlanIds: ownedPlans.map((p) => p._id),
    options: parsed.data.options,
    expiresAt,
    isActive: true,
    viewCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db.collection("budget_shares").insertOne(doc);

  await recordAuditLog({
    userId,
    entityType: "share",
    entityId: res.insertedId.toString(),
    action: "created",
    summary: `Created share link "${doc.title}" (${ownedBudgets.length} budgets, ${ownedPlans.length} plan items)`,
    db,
  });

  return NextResponse.json(
    {
      share: {
        id: res.insertedId.toString(),
        token,
        title: doc.title,
        note: doc.note,
        year: doc.year,
        month: doc.month,
        selectedBudgetIds: doc.selectedBudgetIds.map((id) => id.toString()),
        selectedPlanIds: doc.selectedPlanIds.map((id) => id.toString()),
        options: doc.options,
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        isActive: true,
        viewCount: 0,
        createdAt: now.toISOString(),
      },
    },
    { status: 201 }
  );
}
