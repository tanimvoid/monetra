import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { categoryUpdateSchema } from "@/lib/validations";
import { recordAuditLog } from "@/lib/audit";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid category ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();
  const category = await db
    .collection("categories")
    .findOne({ _id: new ObjectId(id), userId });

  if (!category) {
    return NextResponse.json({ error: "Category not found" }, { status: 404 });
  }

  const transactions = await db
    .collection("transactions")
    .find({
      userId,
      isDeleted: { $ne: true },
      categoryId: new ObjectId(id),
    })
    .sort({ date: -1, createdAt: -1 })
    .limit(50)
    .toArray();

  const totalMinor = transactions.reduce(
    (sum, t) => sum + (t.baseAmountMinor ?? 0),
    0
  );

  return NextResponse.json({
    category: {
      id: category._id.toString(),
      name: category.name,
      type: category.type,
      color: category.color,
      icon: category.icon,
      subcategories: category.subcategories ?? [],
      isArchived: Boolean(category.isArchived),
      isDefault: Boolean(category.isDefault),
    },
    totalMinor,
    transactions: transactions.map((t) => ({
      id: t._id.toString(),
      title: t.title,
      amountMinor: t.amountMinor,
      baseAmountMinor: t.baseAmountMinor,
      currency: t.currency,
      type: t.type,
      subcategory: t.subcategory ?? "",
      date: t.date?.toISOString?.(),
      paymentMethod: t.paymentMethod,
    })),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid category ID" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = categoryUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db
    .collection("categories")
    .findOne({ _id: new ObjectId(id), userId });

  if (!existing) {
    return NextResponse.json({ error: "Category not found" }, { status: 404 });
  }

  const updates = {
    ...parsed.data,
    updatedAt: new Date(),
  };

  await db
    .collection("categories")
    .updateOne({ _id: new ObjectId(id), userId }, { $set: updates });

  // Update snapshot metadata on active transactions if name/color/icon changed
  if (parsed.data.name || parsed.data.color || parsed.data.icon) {
    await db.collection("transactions").updateMany(
      { userId, categoryId: new ObjectId(id) },
      {
        $set: {
          "categorySnapshot.name": parsed.data.name ?? existing.name,
          "categorySnapshot.color": parsed.data.color ?? existing.color,
          "categorySnapshot.icon": parsed.data.icon ?? existing.icon,
        },
      }
    );
  }

  await recordAuditLog({
    userId,
    entityType: "category",
    entityId: id,
    action: parsed.data.isArchived ? "archived" : "updated",
    summary: `Updated category "${parsed.data.name ?? existing.name}"`,
    before: {
      name: existing.name,
      color: existing.color,
      subcategories: existing.subcategories,
      isArchived: existing.isArchived,
    },
    after: updates,
    db,
  });

  const updated = await db
    .collection("categories")
    .findOne({ _id: new ObjectId(id), userId });

  return NextResponse.json({
    category: {
      id: updated!._id.toString(),
      name: updated!.name,
      type: updated!.type,
      color: updated!.color,
      icon: updated!.icon,
      subcategories: updated!.subcategories ?? [],
      isArchived: Boolean(updated!.isArchived),
      isDefault: Boolean(updated!.isDefault),
      createdAt: updated!.createdAt?.toISOString?.(),
      updatedAt: updated!.updatedAt?.toISOString?.(),
    },
  });
}

/**
 * Soft-archives a category so historical transactions and reports remain completely accurate.
 */
export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid category ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db
    .collection("categories")
    .findOne({ _id: new ObjectId(id), userId });

  if (!existing) {
    return NextResponse.json({ error: "Category not found" }, { status: 404 });
  }

  await db
    .collection("categories")
    .updateOne(
      { _id: new ObjectId(id), userId },
      { $set: { isArchived: true, updatedAt: new Date() } }
    );

  await recordAuditLog({
    userId,
    entityType: "category",
    entityId: id,
    action: "archived",
    summary: `Archived category "${existing.name}" (historical transactions preserved)`,
    before: { isArchived: existing.isArchived },
    after: { isArchived: true },
    db,
  });

  return NextResponse.json({ archived: true, id });
}
