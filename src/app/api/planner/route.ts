import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { plannedExpenseSchema } from "@/lib/validations";
import { toMinorUnits } from "@/lib/currency";
import { recordAuditLog } from "@/lib/audit";
import type { PlannedStatus } from "@/types/finance";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);
  const db = await getDb();

  const sp = req.nextUrl.searchParams;
  const now = new Date();
  const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const year = parseInt(sp.get("year") ?? String(nextMonthDate.getFullYear()), 10);
  const month = parseInt(sp.get("month") ?? String(nextMonthDate.getMonth() + 1), 10);

  const [prefs, docs, accounts, categories] = await Promise.all([
    db.collection("user_preferences").findOne({ userId }),
    db
      .collection("planned_expenses")
      .find({ userId, year, month })
      .sort({ status: 1, dueDay: 1, createdAt: 1 })
      .toArray(),
    db.collection("financial_accounts").find({ userId, status: "active" }).toArray(),
    db.collection("categories").find({ userId }).toArray(),
  ]);

  const defaultCurrency = prefs?.defaultCurrency ?? "INR";
  const accMap = new Map(accounts.map((a) => [a._id.toString(), a]));
  const catMap = new Map(categories.map((c) => [c._id.toString(), c]));

  let totalPlannedExpenseMinor = 0;
  let totalActualSpentMinor = 0;
  let totalRemainingToSpendMinor = 0;
  let totalPlannedIncomeMinor = 0;
  let remainingExpectedIncomeMinor = 0;

  const categoryTotals = new Map<
    string,
    { name: string; color: string; plannedMinor: number; spentMinor: number; count: number }
  >();

  const items = docs.map((d) => {
    const catIdStr = d.categoryId ? String(d.categoryId) : null;
    const accIdStr = d.accountId ? String(d.accountId) : null;
    const cat = catIdStr ? catMap.get(catIdStr) : null;
    const acc = accIdStr ? accMap.get(accIdStr) : null;

    const amountMinor = Number(d.amountMinor ?? 0);
    const actualSpentMinor = Number(d.actualSpentMinor ?? 0);
    const itemType = (d.type as "expense" | "income") ?? "expense";
    const status = (d.status as PlannedStatus) ?? "planned";

    const isDoneOrSkipped = status === "converted" || status === "skipped";
    const remainingMinor = isDoneOrSkipped
      ? 0
      : Math.max(0, amountMinor - actualSpentMinor);
    const overageMinor = Math.max(0, actualSpentMinor - amountMinor);
    const percentSpent =
      amountMinor > 0
        ? Math.round((actualSpentMinor / amountMinor) * 1000) / 10
        : 0;

    const catName = cat?.name ?? d.categorySnapshot?.name ?? "Other";
    const catColor = cat?.color ?? d.categorySnapshot?.color ?? "#64748B";
    const catIcon = cat?.icon ?? d.categorySnapshot?.icon ?? "CircleDot";

    if (status !== "skipped") {
      if (itemType === "expense") {
        totalPlannedExpenseMinor += amountMinor;
        totalActualSpentMinor += actualSpentMinor;
        totalRemainingToSpendMinor += remainingMinor;

        const key = catIdStr ?? catName;
        const cur = categoryTotals.get(key) ?? {
          name: catName,
          color: catColor,
          plannedMinor: 0,
          spentMinor: 0,
          count: 0,
        };
        cur.plannedMinor += amountMinor;
        cur.spentMinor += actualSpentMinor;
        cur.count += 1;
        categoryTotals.set(key, cur);
      } else {
        totalPlannedIncomeMinor += amountMinor;
        remainingExpectedIncomeMinor += remainingMinor;
      }
    }

    const linkedIds = Array.isArray(d.linkedTransactionIds)
      ? d.linkedTransactionIds.map((x: unknown) => String(x))
      : d.convertedTransactionId
      ? [String(d.convertedTransactionId)]
      : [];

    return {
      id: d._id.toString(),
      title: String(d.title),
      amountMinor,
      actualSpentMinor,
      remainingMinor,
      overageMinor,
      percentSpent,
      currency: String(d.currency ?? defaultCurrency),
      type: itemType,
      categoryId: catIdStr,
      categoryName: catName,
      categoryColor: catColor,
      categoryIcon: catIcon,
      subcategory: String(d.subcategory ?? ""),
      accountId: accIdStr,
      accountName: acc?.name ?? d.accountNameSnapshot ?? null,
      year: Number(d.year),
      month: Number(d.month),
      dueDay: d.dueDay ? Number(d.dueDay) : null,
      priority: d.priority ?? "planned",
      notes: String(d.notes ?? ""),
      status,
      linkedTransactionIds: linkedIds,
      convertedTransactionId: d.convertedTransactionId
        ? String(d.convertedTransactionId)
        : null,
      convertedAt: d.convertedAt ? d.convertedAt.toISOString() : null,
      createdAt: d.createdAt?.toISOString?.() ?? new Date().toISOString(),
      updatedAt: d.updatedAt?.toISOString?.() ?? new Date().toISOString(),
    };
  });

  // Sort active/unpaid items first, then fully paid (converted), then skipped
  const statusRank = (item: (typeof items)[number]) => {
    if (item.status === "skipped") return 2;
    if (item.status === "converted" || item.remainingMinor <= 0) return 1;
    return 0;
  };
  items.sort((a, b) => {
    const rankDiff = statusRank(a) - statusRank(b);
    if (rankDiff !== 0) return rankDiff;
    const dueA = a.dueDay ?? 99;
    const dueB = b.dueDay ?? 99;
    if (dueA !== dueB) return dueA - dueB;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });

  const activeLiquidBalanceMinor = accounts.reduce(
    (s, a) => s + Number(a.currentBalanceMinor ?? 0),
    0
  );

  const categoryBreakdown = Array.from(categoryTotals.values()).sort(
    (a, b) => b.plannedMinor - a.plannedMinor
  );

  return NextResponse.json({
    year,
    month,
    currency: defaultCurrency,
    items,
    summary: {
      totalPlannedExpenseMinor,
      totalActualSpentMinor,
      totalRemainingToSpendMinor,
      totalPlannedIncomeMinor,
      activeLiquidBalanceMinor,
      projectedBalanceAfterRemainingMinor:
        activeLiquidBalanceMinor +
        remainingExpectedIncomeMinor -
        totalRemainingToSpendMinor,
    },
    categoryBreakdown,
  });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  const db = await getDb();

  if (req.nextUrl.searchParams.get("action") === "copy_previous") {
    const body = await req.json().catch(() => null);
    const targetYear = Number(body?.year);
    const targetMonth = Number(body?.month);
    if (!targetYear || !targetMonth || targetMonth < 1 || targetMonth > 12) {
      return NextResponse.json({ error: "Invalid target year/month" }, { status: 400 });
    }

    const prevMonth = targetMonth === 1 ? 12 : targetMonth - 1;
    const prevYear = targetMonth === 1 ? targetYear - 1 : targetYear;

    const prevItems = await db
      .collection("planned_expenses")
      .find({ userId, year: prevYear, month: prevMonth })
      .toArray();

    if (prevItems.length === 0) {
      return NextResponse.json(
        { error: "No planned items found in the previous month to copy" },
        { status: 404 }
      );
    }

    const now = new Date();
    const docsToInsert = prevItems.map((item) => ({
      userId,
      title: item.title,
      amountMinor: item.amountMinor,
      actualSpentMinor: 0,
      currency: item.currency,
      type: item.type ?? "expense",
      categoryId: item.categoryId ?? null,
      categorySnapshot: item.categorySnapshot ?? {
        name: "Other",
        color: "#64748B",
        icon: "CircleDot",
      },
      subcategory: item.subcategory ?? "",
      accountId: item.accountId ?? null,
      accountNameSnapshot: item.accountNameSnapshot ?? null,
      year: targetYear,
      month: targetMonth,
      dueDay: item.dueDay ?? null,
      priority: item.priority ?? "planned",
      notes: item.notes ?? "",
      status: "planned",
      linkedTransactionIds: [],
      convertedTransactionId: null,
      convertedAt: null,
      createdAt: now,
      updatedAt: now,
    }));

    await db.collection("planned_expenses").insertMany(docsToInsert);

    await recordAuditLog({
      userId,
      entityType: "planner",
      entityId: `${targetYear}-${targetMonth}`,
      action: "created",
      summary: `Copied ${docsToInsert.length} planned items from ${prevMonth}/${prevYear} to ${targetMonth}/${targetYear}`,
      db,
    });

    return NextResponse.json({ copied: docsToInsert.length }, { status: 201 });
  }

  const body = await req.json().catch(() => null);
  const parsed = plannedExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const prefs = await db.collection("user_preferences").findOne({ userId });
  let currency = prefs?.defaultCurrency ?? "INR";

  let accountDoc = null;
  if (parsed.data.accountId && ObjectId.isValid(parsed.data.accountId)) {
    accountDoc = await db.collection("financial_accounts").findOne({
      _id: new ObjectId(parsed.data.accountId),
      userId,
    });
    if (accountDoc?.currency) currency = accountDoc.currency;
  }

  let categoryDoc = null;
  if (parsed.data.categoryId && ObjectId.isValid(parsed.data.categoryId)) {
    categoryDoc = await db.collection("categories").findOne({
      _id: new ObjectId(parsed.data.categoryId),
      userId,
    });
  }

  const amountMinor = toMinorUnits(parsed.data.amount, currency);
  const now = new Date();

  const doc = {
    userId,
    title: parsed.data.title,
    amountMinor,
    actualSpentMinor: 0,
    currency,
    type: parsed.data.type,
    categoryId: categoryDoc ? categoryDoc._id : null,
    categorySnapshot: categoryDoc
      ? {
          name: categoryDoc.name,
          color: categoryDoc.color,
          icon: categoryDoc.icon,
        }
      : {
          name: "Other",
          color: "#64748B",
          icon: "CircleDot",
        },
    subcategory: parsed.data.subcategory ?? "",
    accountId: accountDoc ? accountDoc._id : null,
    accountNameSnapshot: accountDoc ? accountDoc.name : null,
    year: parsed.data.year,
    month: parsed.data.month,
    dueDay: parsed.data.dueDay ?? null,
    priority: parsed.data.priority,
    notes: parsed.data.notes ?? "",
    status: "planned",
    linkedTransactionIds: [],
    convertedTransactionId: null,
    convertedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db.collection("planned_expenses").insertOne(doc);

  await recordAuditLog({
    userId,
    entityType: "planner",
    entityId: res.insertedId.toString(),
    action: "created",
    summary: `Planned ${doc.type} "${doc.title}" for ${doc.month}/${doc.year}`,
    after: { title: doc.title, amountMinor, year: doc.year, month: doc.month },
    db,
  });

  return NextResponse.json({ id: res.insertedId.toString() }, { status: 201 });
}
