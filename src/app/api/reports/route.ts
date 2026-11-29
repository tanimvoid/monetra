import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { resolvePeriodRange, getPeriodTotals } from "@/lib/services/analytics";
import { serializeTransaction } from "@/lib/services/transactions";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  const db = await getDb();
  const sp = req.nextUrl.searchParams;

  const reportType = sp.get("reportType") || "monthly";
  const now = new Date();
  const year = parseInt(sp.get("year") ?? String(now.getFullYear()), 10) || now.getFullYear();
  const month = parseInt(sp.get("month") ?? String(now.getMonth() + 1), 10) || now.getMonth() + 1;
  const categoryId = sp.get("categoryId");
  const accountId = sp.get("accountId");

  const mode = reportType === "yearly" ? "year" : "month";
  const range = resolvePeriodRange({
    mode,
    year,
    month,
    startDate: sp.get("startDate"),
    endDate: sp.get("endDate"),
  });

  const prefs = await db.collection("user_preferences").findOne({ userId });
  const currency = prefs?.defaultCurrency ?? "INR";

  const match: Record<string, unknown> = {
    userId,
    isDeleted: { $ne: true },
    date: { $gte: range.from, $lte: range.to },
  };

  if (reportType === "income") {
    match.type = "income";
  } else if (reportType === "expense") {
    match.type = "expense";
  } else if (reportType === "category" && categoryId && ObjectId.isValid(categoryId)) {
    match.categoryId = new ObjectId(categoryId);
  } else if (reportType === "account" && accountId && ObjectId.isValid(accountId)) {
    const obj = new ObjectId(accountId);
    match.$or = [{ accountId: obj }, { toAccountId: obj }];
  }

  const [totals, transactions, accounts, categoryBreakdown, incomeBreakdown, budgets] =
    await Promise.all([
      getPeriodTotals(db, userId, range.from, range.to),
      db
        .collection("transactions")
        .find(match)
        .sort({ date: -1 })
        .limit(500)
        .toArray(),
      db.collection("financial_accounts").find({ userId }).toArray(),
      db
        .collection("transactions")
        .aggregate([
          {
            $match: {
              ...match,
              type: "expense",
            },
          },
          {
            $group: {
              _id: "$categoryId",
              name: { $first: "$categorySnapshot.name" },
              color: { $first: "$categorySnapshot.color" },
              amountMinor: { $sum: "$baseAmountMinor" },
              count: { $sum: 1 },
            },
          },
          { $sort: { amountMinor: -1 } },
        ])
        .toArray(),
      db
        .collection("transactions")
        .aggregate([
          {
            $match: {
              ...match,
              type: "income",
            },
          },
          {
            $group: {
              _id: "$categoryId",
              name: { $first: "$categorySnapshot.name" },
              color: { $first: "$categorySnapshot.color" },
              amountMinor: { $sum: "$baseAmountMinor" },
              count: { $sum: 1 },
            },
          },
          { $sort: { amountMinor: -1 } },
        ])
        .toArray(),
      db
        .collection("budgets")
        .find({
          userId,
          year,
          $or: [{ budgetType: "yearly" }, { month }],
        })
        .toArray(),
    ]);

  const accountMap = new Map(accounts.map((a) => [a._id.toString(), String(a.name)]));

  return NextResponse.json({
    reportType,
    periodLabel: range.label,
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    currency,
    summary: totals,
    expenseBreakdown: categoryBreakdown.map((c) => ({
      name: String(c.name ?? "Uncategorized"),
      color: String(c.color ?? "#64748B"),
      amountMinor: Number(c.amountMinor ?? 0),
      count: Number(c.count ?? 0),
    })),
    incomeBreakdown: incomeBreakdown.map((c) => ({
      name: String(c.name ?? "Uncategorized"),
      color: String(c.color ?? "#059669"),
      amountMinor: Number(c.amountMinor ?? 0),
      count: Number(c.count ?? 0),
    })),
    budgets: budgets.map((b) => ({
      id: b._id.toString(),
      name: b.name,
      budgetType: b.budgetType,
      amountMinor: b.amountMinor,
      year: b.year,
      month: b.month ?? null,
    })),
    accounts: accounts.map((a) => ({
      id: a._id.toString(),
      name: a.name,
      type: a.type,
      currency: a.currency,
      currentBalanceMinor: a.currentBalanceMinor,
      status: a.status,
    })),
    transactions: transactions.map((d) =>
      serializeTransaction(d as Record<string, unknown>, accountMap)
    ),
  });
}
