import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { budgetSchema } from "@/lib/validations";
import { toMinorUnits } from "@/lib/currency";
import { recordAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);
  const db = await getDb();

  const sp = req.nextUrl.searchParams;
  const yearParam = sp.get("year");
  const monthParam = sp.get("month");
  const history = sp.get("history") === "true";

  const now = new Date();
  const year = yearParam ? parseInt(yearParam, 10) : now.getFullYear();
  const month = monthParam ? parseInt(monthParam, 10) : now.getMonth() + 1;

  const budgetFilter: Record<string, unknown> = { userId };
  if (!history) {
    budgetFilter.year = year;
    budgetFilter.$or = [{ budgetType: "yearly" }, { month }];
  }

  const [prefs, budgets, categories] = await Promise.all([
    db.collection("user_preferences").findOne({ userId }),
    db
      .collection("budgets")
      .find(budgetFilter)
      .sort({ year: -1, month: -1, budgetType: 1, createdAt: -1 })
      .toArray(),
    db.collection("categories").find({ userId }).toArray(),
  ]);

  const currency = prefs?.defaultCurrency ?? "INR";
  const catMap = new Map(categories.map((c) => [c._id.toString(), c]));

  if (budgets.length === 0) {
    return NextResponse.json({ budgets: [] });
  }

  const years = Array.from(new Set(budgets.map((b) => Number(b.year))));
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);

  // Single aggregation across all matching years instead of N+1 per-budget queries
  const spendRows = await db
    .collection("transactions")
    .aggregate([
      {
        $match: {
          userId,
          isDeleted: { $ne: true },
          type: { $in: ["expense", "refund"] },
          date: {
            $gte: new Date(Date.UTC(minYear, 0, 1, 0, 0, 0, 0)),
            $lte: new Date(Date.UTC(maxYear, 11, 31, 23, 59, 59, 999)),
          },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: "$date" },
            month: { $month: "$date" },
            categoryId: "$categoryId",
          },
          expenses: {
            $sum: { $cond: [{ $eq: ["$type", "expense"] }, "$baseAmountMinor", 0] },
          },
          refunds: {
            $sum: { $cond: [{ $eq: ["$type", "refund"] }, "$baseAmountMinor", 0] },
          },
        },
      },
    ])
    .toArray();

  const yearlyNet = new Map<number, number>();
  const monthlyNet = new Map<string, number>();
  const categoryMonthlyNet = new Map<string, number>();

  for (const r of spendRows) {
    const net = Math.max(0, (r.expenses ?? 0) - (r.refunds ?? 0));
    const y = Number(r._id.year);
    const m = Number(r._id.month);
    const catId = r._id.categoryId ? String(r._id.categoryId) : "";

    yearlyNet.set(y, (yearlyNet.get(y) ?? 0) + net);
    monthlyNet.set(`${y}-${m}`, (monthlyNet.get(`${y}-${m}`) ?? 0) + net);
    if (catId) {
      const key = `${y}-${m}-${catId}`;
      categoryMonthlyNet.set(key, (categoryMonthlyNet.get(key) ?? 0) + net);
    }
  }

  const enriched = budgets.map((b) => {
    const bYear = Number(b.year);
    const bMonth = b.month ? Number(b.month) : null;
    const catIdStr = b.categoryId ? String(b.categoryId) : null;

    let spentMinor = 0;
    if (b.budgetType === "yearly" || !bMonth) {
      spentMinor = yearlyNet.get(bYear) ?? 0;
    } else if (b.budgetType === "category_monthly" && catIdStr) {
      spentMinor = categoryMonthlyNet.get(`${bYear}-${bMonth}-${catIdStr}`) ?? 0;
    } else {
      spentMinor = monthlyNet.get(`${bYear}-${bMonth}`) ?? 0;
    }

    const amountMinor = Number(b.amountMinor ?? 0);
    const remainingMinor = amountMinor - spentMinor;
    const percentUsed =
      amountMinor > 0 ? Math.round((spentMinor / amountMinor) * 1000) / 10 : 0;

    const cat = catIdStr ? catMap.get(catIdStr) : null;

    return {
      id: b._id.toString(),
      name: b.name,
      budgetType: b.budgetType,
      categoryId: catIdStr,
      categoryName: cat?.name ?? null,
      categoryColor: cat?.color ?? null,
      amountMinor,
      spentMinor,
      remainingMinor,
      percentUsed,
      currency: b.currency ?? currency,
      year: bYear,
      month: bMonth,
      alertThreshold: Number(b.alertThreshold ?? 80),
      isActive: Boolean(b.isActive ?? true),
      createdAt: b.createdAt?.toISOString?.(),
      updatedAt: b.updatedAt?.toISOString?.(),
    };
  });

  return NextResponse.json({ budgets: enriched });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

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
  const prefs = await db.collection("user_preferences").findOne({ userId });
  const currency = prefs?.defaultCurrency ?? "INR";
  const amountMinor = toMinorUnits(parsed.data.amount, currency);

  const categoryObjId =
    parsed.data.budgetType === "category_monthly" &&
    parsed.data.categoryId &&
    ObjectId.isValid(parsed.data.categoryId)
      ? new ObjectId(parsed.data.categoryId)
      : null;

  const existing = await db.collection("budgets").findOne({
    userId,
    budgetType: parsed.data.budgetType,
    year: parsed.data.year,
    month: parsed.data.budgetType === "yearly" ? null : parsed.data.month ?? null,
    categoryId: categoryObjId,
  });

  if (existing) {
    return NextResponse.json(
      { error: "A budget already exists for this period and scope" },
      { status: 409 }
    );
  }

  const now = new Date();
  const doc = {
    userId,
    name: parsed.data.name,
    budgetType: parsed.data.budgetType,
    categoryId: categoryObjId,
    amountMinor,
    currency,
    year: parsed.data.year,
    month: parsed.data.budgetType === "yearly" ? null : parsed.data.month ?? null,
    alertThreshold: parsed.data.alertThreshold,
    isActive: parsed.data.isActive,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db.collection("budgets").insertOne(doc);

  await recordAuditLog({
    userId,
    entityType: "budget",
    entityId: res.insertedId.toString(),
    action: "created",
    summary: `Created ${doc.budgetType.replace("_", " ")} "${doc.name}"`,
    after: {
      name: doc.name,
      amountMinor: doc.amountMinor,
      year: doc.year,
      month: doc.month,
    },
    db,
  });

  return NextResponse.json({ id: res.insertedId.toString() }, { status: 201 });
}
