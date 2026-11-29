import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { budgetSchema } from "@/lib/validations";
import { toMinorUnits } from "@/lib/currency";
import { recordAuditLog } from "@/lib/audit";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid budget ID" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = budgetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db.collection("budgets").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Budget not found" }, { status: 404 });
  }

  const currency = existing.currency ?? "INR";
  const amountMinor = toMinorUnits(parsed.data.amount, currency);
  const categoryObjId =
    parsed.data.budgetType === "category_monthly" &&
    parsed.data.categoryId &&
    ObjectId.isValid(parsed.data.categoryId)
      ? new ObjectId(parsed.data.categoryId)
      : null;

  await db.collection("budgets").updateOne(
    { _id: new ObjectId(id), userId },
    {
      $set: {
        name: parsed.data.name,
        budgetType: parsed.data.budgetType,
        categoryId: categoryObjId,
        amountMinor,
        year: parsed.data.year,
        month: parsed.data.budgetType === "yearly" ? null : parsed.data.month ?? null,
        alertThreshold: parsed.data.alertThreshold,
        isActive: parsed.data.isActive,
        updatedAt: new Date(),
      },
    }
  );

  await recordAuditLog({
    userId,
    entityType: "budget",
    entityId: id,
    action: "updated",
    summary: `Updated budget "${parsed.data.name}"`,
    before: { name: existing.name, amountMinor: existing.amountMinor },
    after: { name: parsed.data.name, amountMinor },
    db,
  });

  return NextResponse.json({ updated: true });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid budget ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db.collection("budgets").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Budget not found" }, { status: 404 });
  }

  await db.collection("budgets").deleteOne({ _id: new ObjectId(id), userId });

  await recordAuditLog({
    userId,
    entityType: "budget",
    entityId: id,
    action: "deleted",
    summary: `Deleted budget "${existing.name}"`,
    before: { name: existing.name, amountMinor: existing.amountMinor },
    db,
  });

  return NextResponse.json({ deleted: true });
}
