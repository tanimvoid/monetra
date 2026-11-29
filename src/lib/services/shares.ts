import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db/mongodb";

export interface PublicSharedBudgetItem {
  id: string;
  name: string;
  budgetType: string;
  categoryName: string | null;
  categoryColor: string | null;
  amountMinor: number;
  spentMinor: number | null;
  remainingMinor: number | null;
  percentUsed: number | null;
  currency: string;
}

export interface PublicSharedPlanItem {
  id: string;
  title: string;
  type: "expense" | "income";
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  priority: "essential" | "planned" | "optional";
  dueDay: number | null;
  amountMinor: number;
  actualSpentMinor: number | null;
  remainingMinor: number | null;
  percentSpent: number | null;
  status: string;
  notes: string | null;
  currency: string;
}

export interface PublicSharePayload {
  title: string;
  note: string;
  year: number;
  month: number;
  currency: string;
  expiresAt: string | null;
  options: {
    showSpent: boolean;
    showTotals: boolean;
    showNotes: boolean;
  };
  budgets: PublicSharedBudgetItem[];
  plannedItems: PublicSharedPlanItem[];
  totals: {
    budgetTotalMinor: number;
    budgetSpentMinor: number | null;
    plannedExpenseMinor: number;
    plannedSpentMinor: number | null;
    plannedRemainingMinor: number | null;
  } | null;
}

export async function getPublicShareByToken(
  token: string
): Promise<PublicSharePayload | null> {
  if (!token || token.length < 10) return null;

  const db = await getDb();
  const share = await db.collection("budget_shares").findOne({
    token,
    isActive: true,
  });

  if (!share) return null;
  if (share.expiresAt && new Date(share.expiresAt) < new Date()) {
    return null;
  }

  // Increment view counter silently
  void db
    .collection("budget_shares")
    .updateOne({ _id: share._id }, { $inc: { viewCount: 1 } });

  const userId = String(share.userId);
  const year = Number(share.year);
  const month = Number(share.month);
  const options = {
    showSpent: Boolean(share.options?.showSpent ?? true),
    showTotals: Boolean(share.options?.showTotals ?? true),
    showNotes: Boolean(share.options?.showNotes ?? false),
  };

  const budgetIds = Array.isArray(share.selectedBudgetIds)
    ? share.selectedBudgetIds
        .map((id: unknown) => (id instanceof ObjectId ? id : new ObjectId(String(id))))
    : [];
  const planIds = Array.isArray(share.selectedPlanIds)
    ? share.selectedPlanIds
        .map((id: unknown) => (id instanceof ObjectId ? id : new ObjectId(String(id))))
    : [];

  const [prefs, budgetsRaw, plansRaw, categories] = await Promise.all([
    db.collection("user_preferences").findOne({ userId }),
    budgetIds.length > 0
      ? db
          .collection("budgets")
          .find({ _id: { $in: budgetIds }, userId })
          .toArray()
      : Promise.resolve([]),
    planIds.length > 0
      ? db
          .collection("planned_expenses")
          .find({ _id: { $in: planIds }, userId })
          .sort({ dueDay: 1, createdAt: 1 })
          .toArray()
      : Promise.resolve([]),
    db.collection("categories").find({ userId }).toArray(),
  ]);

  const currency = String(prefs?.defaultCurrency ?? "INR");
  const catMap = new Map(categories.map((c) => [c._id.toString(), c]));

  // Only compute live budget spend if showSpent is enabled and budgets are included
  const yearlyNet = new Map<number, number>();
  const monthlyNet = new Map<string, number>();
  const categoryMonthlyNet = new Map<string, number>();

  if (options.showSpent && budgetsRaw.length > 0) {
    const years = Array.from(new Set(budgetsRaw.map((b) => Number(b.year))));
    const minYear = Math.min(...years);
    const maxYear = Math.max(...years);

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

    for (const r of spendRows) {
      const net = Math.max(0, (r.expenses ?? 0) - (r.refunds ?? 0));
      const y = Number(r._id.year);
      const m = Number(r._id.month);
      const catId = r._id.categoryId ? String(r._id.categoryId) : "";
      yearlyNet.set(y, (yearlyNet.get(y) ?? 0) + net);
      monthlyNet.set(`${y}-${m}`, (monthlyNet.get(`${y}-${m}`) ?? 0) + net);
      if (catId) {
        categoryMonthlyNet.set(
          `${y}-${m}-${catId}`,
          (categoryMonthlyNet.get(`${y}-${m}-${catId}`) ?? 0) + net
        );
      }
    }
  }

  const budgets: PublicSharedBudgetItem[] = budgetsRaw.map((b) => {
    const bYear = Number(b.year);
    const bMonth = b.month ? Number(b.month) : null;
    const catIdStr = b.categoryId ? String(b.categoryId) : null;
    const cat = catIdStr ? catMap.get(catIdStr) : null;
    const amountMinor = Number(b.amountMinor ?? 0);

    let spentMinor: number | null = null;
    let remainingMinor: number | null = null;
    let percentUsed: number | null = null;

    if (options.showSpent) {
      if (b.budgetType === "yearly" || !bMonth) {
        spentMinor = yearlyNet.get(bYear) ?? 0;
      } else if (b.budgetType === "category_monthly" && catIdStr) {
        spentMinor = categoryMonthlyNet.get(`${bYear}-${bMonth}-${catIdStr}`) ?? 0;
      } else {
        spentMinor = monthlyNet.get(`${bYear}-${bMonth}`) ?? 0;
      }
      remainingMinor = amountMinor - spentMinor;
      percentUsed =
        amountMinor > 0 ? Math.round((spentMinor / amountMinor) * 1000) / 10 : 0;
    }

    return {
      id: b._id.toString(),
      name: String(b.name),
      budgetType: String(b.budgetType),
      categoryName: cat?.name ?? null,
      categoryColor: cat?.color ?? null,
      amountMinor,
      spentMinor,
      remainingMinor,
      percentUsed,
      currency: String(b.currency ?? currency),
    };
  });

  const plannedItems: PublicSharedPlanItem[] = plansRaw.map((p) => {
    const catIdStr = p.categoryId ? String(p.categoryId) : null;
    const cat = catIdStr ? catMap.get(catIdStr) : null;
    const amountMinor = Number(p.amountMinor ?? 0);
    const spent = Number(p.actualSpentMinor ?? 0);
    const isDoneOrSkipped = p.status === "converted" || p.status === "skipped";

    return {
      id: p._id.toString(),
      title: String(p.title),
      type: p.type === "income" ? "income" : "expense",
      categoryName: cat?.name ?? p.categorySnapshot?.name ?? "Other",
      categoryColor: cat?.color ?? p.categorySnapshot?.color ?? "#64748B",
      categoryIcon: cat?.icon ?? p.categorySnapshot?.icon ?? "CircleDot",
      priority: p.priority ?? "planned",
      dueDay: p.dueDay ? Number(p.dueDay) : null,
      amountMinor,
      actualSpentMinor: options.showSpent ? spent : null,
      remainingMinor: options.showSpent
        ? isDoneOrSkipped
          ? 0
          : Math.max(0, amountMinor - spent)
        : null,
      percentSpent: options.showSpent
        ? amountMinor > 0
          ? Math.round((spent / amountMinor) * 1000) / 10
          : 0
        : null,
      status: String(p.status ?? "planned"),
      notes: options.showNotes ? String(p.notes ?? "") : null,
      currency: String(p.currency ?? currency),
    };
  });

  const totals = options.showTotals
    ? {
        budgetTotalMinor: budgets.reduce((s, b) => s + b.amountMinor, 0),
        budgetSpentMinor: options.showSpent
          ? budgets.reduce((s, b) => s + (b.spentMinor ?? 0), 0)
          : null,
        plannedExpenseMinor: plannedItems
          .filter((i) => i.type === "expense" && i.status !== "skipped")
          .reduce((s, i) => s + i.amountMinor, 0),
        plannedSpentMinor: options.showSpent
          ? plannedItems
              .filter((i) => i.type === "expense" && i.status !== "skipped")
              .reduce((s, i) => s + (i.actualSpentMinor ?? 0), 0)
          : null,
        plannedRemainingMinor: options.showSpent
          ? plannedItems
              .filter((i) => i.type === "expense" && i.status !== "skipped")
              .reduce((s, i) => s + (i.remainingMinor ?? 0), 0)
          : null,
      }
    : null;

  return {
    title: String(share.title),
    note: String(share.note ?? ""),
    year,
    month,
    currency,
    expiresAt: share.expiresAt ? new Date(share.expiresAt).toISOString() : null,
    options,
    budgets,
    plannedItems,
    totals,
  };
}
