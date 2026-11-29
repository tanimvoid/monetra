import { NextRequest, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { categorySchema } from "@/lib/validations";
import { recordAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);
  const db = await getDb();

  const includeArchived =
    req.nextUrl.searchParams.get("includeArchived") === "true";
  const withStats = req.nextUrl.searchParams.get("withStats") === "true";

  const filter: Record<string, unknown> = { userId };
  if (!includeArchived) {
    filter.isArchived = { $ne: true };
  }

  const docs = await db
    .collection("categories")
    .find(filter)
    .sort({ type: 1, isDefault: -1, name: 1 })
    .toArray();

  const statsMap = new Map<string, { totalSpentMinor: number; count: number }>();

  if (withStats) {
    const agg = await db
      .collection("transactions")
      .aggregate([
        {
          $match: {
            userId,
            isDeleted: { $ne: true },
            categoryId: { $ne: null },
          },
        },
        {
          $group: {
            _id: "$categoryId",
            totalSpentMinor: { $sum: "$baseAmountMinor" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray();

    for (const row of agg) {
      if (row._id) {
        statsMap.set(row._id.toString(), {
          totalSpentMinor: row.totalSpentMinor ?? 0,
          count: row.count ?? 0,
        });
      }
    }
  }

  const categories = docs.map((doc) => {
    const id = doc._id.toString();
    const stat = statsMap.get(id);
    return {
      id,
      name: doc.name,
      type: doc.type,
      color: doc.color,
      icon: doc.icon,
      subcategories: doc.subcategories ?? [],
      isArchived: Boolean(doc.isArchived),
      isDefault: Boolean(doc.isDefault),
      totalSpentMinor: stat?.totalSpentMinor ?? 0,
      transactionCount: stat?.count ?? 0,
      createdAt: doc.createdAt?.toISOString?.() ?? new Date().toISOString(),
      updatedAt: doc.updatedAt?.toISOString?.() ?? new Date().toISOString(),
    };
  });

  return NextResponse.json({ categories });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const body = await req.json().catch(() => null);
  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const userId = session.user.id;
  const db = await getDb();

  const duplicate = await db.collection("categories").findOne({
    userId,
    type: parsed.data.type,
    name: { $regex: `^${parsed.data.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
    isArchived: { $ne: true },
  });

  if (duplicate) {
    return NextResponse.json(
      { error: "A category with this name already exists" },
      { status: 409 }
    );
  }

  const now = new Date();
  const doc = {
    userId,
    name: parsed.data.name,
    type: parsed.data.type,
    color: parsed.data.color,
    icon: parsed.data.icon,
    subcategories: parsed.data.subcategories,
    isArchived: false,
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db.collection("categories").insertOne(doc);

  await recordAuditLog({
    userId,
    entityType: "category",
    entityId: res.insertedId.toString(),
    action: "created",
    summary: `Created ${doc.type} category "${doc.name}"`,
    after: { name: doc.name, type: doc.type, subcategories: doc.subcategories },
    db,
  });

  return NextResponse.json(
    {
      category: {
        id: res.insertedId.toString(),
        ...doc,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    },
    { status: 201 }
  );
}
