import { Db } from "mongodb";
import {
  eachDayOfInterval,
  eachMonthOfInterval,
  eachWeekOfInterval,
  endOfMonth,
  endOfQuarter,
  endOfYear,
  format,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear,
  subMonths,
  subQuarters,
  subYears,
} from "date-fns";
import { formatCurrency } from "@/lib/currency";
import { serializeTransaction } from "@/lib/services/transactions";

export type AnalyticsPeriodMode = "month" | "quarter" | "year" | "custom";

export function resolvePeriodRange(params: {
  mode: AnalyticsPeriodMode;
  year: number;
  month: number;
  startDate?: string | null;
  endDate?: string | null;
}): {
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  label: string;
  prevLabel: string;
} {
  const { mode, year, month, startDate, endDate } = params;

  if (mode === "custom" && startDate && endDate) {
    const from = new Date(startDate);
    from.setUTCHours(0, 0, 0, 0);
    const to = new Date(endDate);
    to.setUTCHours(23, 59, 59, 999);
    const durationMs = Math.max(86400000, to.getTime() - from.getTime());
    const prevTo = new Date(from.getTime() - 1);
    const prevFrom = new Date(prevTo.getTime() - durationMs);
    return {
      from,
      to,
      prevFrom,
      prevTo,
      label: `${format(from, "dd MMM yyyy")} – ${format(to, "dd MMM yyyy")}`,
      prevLabel: "Previous Period",
    };
  }

  if (mode === "year") {
    const base = new Date(Date.UTC(year, 0, 1));
    const from = startOfYear(base);
    const to = endOfYear(base);
    const prevBase = subYears(base, 1);
    return {
      from,
      to,
      prevFrom: startOfYear(prevBase),
      prevTo: endOfYear(prevBase),
      label: String(year),
      prevLabel: String(year - 1),
    };
  }

  if (mode === "quarter") {
    const qStartMonth = Math.floor((month - 1) / 3) * 3;
    const base = new Date(Date.UTC(year, qStartMonth, 1));
    const from = startOfQuarter(base);
    const to = endOfQuarter(base);
    const prevBase = subQuarters(base, 1);
    const qNum = Math.floor(qStartMonth / 3) + 1;
    const prevQNum = Math.floor(prevBase.getUTCMonth() / 3) + 1;
    return {
      from,
      to,
      prevFrom: startOfQuarter(prevBase),
      prevTo: endOfQuarter(prevBase),
      label: `Q${qNum} ${year}`,
      prevLabel: `Q${prevQNum} ${prevBase.getUTCFullYear()}`,
    };
  }

  // Default: month
  const base = new Date(Date.UTC(year, month - 1, 1));
  const from = startOfMonth(base);
  const to = endOfMonth(base);
  const prevBase = subMonths(base, 1);
  return {
    from,
    to,
    prevFrom: startOfMonth(prevBase),
    prevTo: endOfMonth(prevBase),
    label: format(base, "MMMM yyyy"),
    prevLabel: format(prevBase, "MMMM yyyy"),
  };
}

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / Math.abs(previous)) * 10000) / 100;
}

export async function getPeriodTotals(
  db: Db,
  userId: string,
  from: Date,
  to: Date
) {
  const agg = await db
    .collection("transactions")
    .aggregate([
      {
        $match: {
          userId,
          isDeleted: { $ne: true },
          date: { $gte: from, $lte: to },
        },
      },
      {
        $group: {
          _id: null,
          incomeMinor: {
            $sum: { $cond: [{ $eq: ["$type", "income"] }, "$baseAmountMinor", 0] },
          },
          grossExpenseMinor: {
            $sum: { $cond: [{ $eq: ["$type", "expense"] }, "$baseAmountMinor", 0] },
          },
          refundMinor: {
            $sum: { $cond: [{ $eq: ["$type", "refund"] }, "$baseAmountMinor", 0] },
          },
          transactionCount: { $sum: 1 },
        },
      },
    ])
    .toArray();

  const row = agg[0] ?? {
    incomeMinor: 0,
    grossExpenseMinor: 0,
    refundMinor: 0,
    transactionCount: 0,
  };

  const expenseMinor = Math.max(0, (row.grossExpenseMinor ?? 0) - (row.refundMinor ?? 0));
  const incomeMinor = row.incomeMinor ?? 0;
  const netBalanceMinor = incomeMinor - expenseMinor;
  const savingsMinor = Math.max(0, netBalanceMinor);

  return {
    incomeMinor,
    expenseMinor,
    refundMinor: row.refundMinor ?? 0,
    netBalanceMinor,
    savingsMinor,
    transactionCount: row.transactionCount ?? 0,
  };
}

export async function getDashboardData(params: {
  db: Db;
  userId: string;
  mode: AnalyticsPeriodMode;
  year: number;
  month: number;
  granularity?: "daily" | "weekly" | "monthly";
  startDate?: string | null;
  endDate?: string | null;
}) {
  const { db, userId, mode, year, month, granularity = "monthly", startDate, endDate } = params;
  const range = resolvePeriodRange({ mode, year, month, startDate, endDate });

  const [
    prefs,
    currentTotals,
    prevTotals,
    accounts,
    recentDocs,
    upcomingRecurring,
    categoryBreakdownAgg,
    prevCategoryAgg,
    highestDaysAgg,
    activeBudgets,
    cashFlowSeries,
  ] = await Promise.all([
    db.collection("user_preferences").findOne({ userId }),
    getPeriodTotals(db, userId, range.from, range.to),
    getPeriodTotals(db, userId, range.prevFrom, range.prevTo),
    db
      .collection("financial_accounts")
      .find({ userId, status: "active" })
      .toArray(),
    db
      .collection("transactions")
      .find({
        userId,
        isDeleted: { $ne: true },
        date: { $gte: range.from, $lte: range.to },
      })
      .sort({ date: -1, createdAt: -1 })
      .limit(8)
      .toArray(),
    db
      .collection("recurring_transactions")
      .find({ userId, status: "active" })
      .sort({ nextDueDate: 1 })
      .limit(5)
      .toArray(),
    db
      .collection("transactions")
      .aggregate([
        {
          $match: {
            userId,
            isDeleted: { $ne: true },
            type: "expense",
            date: { $gte: range.from, $lte: range.to },
          },
        },
        {
          $group: {
            _id: "$categoryId",
            name: { $first: "$categorySnapshot.name" },
            color: { $first: "$categorySnapshot.color" },
            icon: { $first: "$categorySnapshot.icon" },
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
            userId,
            isDeleted: { $ne: true },
            type: "expense",
            date: { $gte: range.prevFrom, $lte: range.prevTo },
          },
        },
        {
          $group: {
            _id: "$categoryId",
            name: { $first: "$categorySnapshot.name" },
            amountMinor: { $sum: "$baseAmountMinor" },
          },
        },
      ])
      .toArray(),
    db
      .collection("transactions")
      .aggregate([
        {
          $match: {
            userId,
            isDeleted: { $ne: true },
            type: "expense",
            date: { $gte: range.from, $lte: range.to },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } },
            amountMinor: { $sum: "$baseAmountMinor" },
            count: { $sum: 1 },
          },
        },
        { $sort: { amountMinor: -1 } },
        { $limit: 5 },
      ])
      .toArray(),
    db
      .collection("budgets")
      .find({
        userId,
        isActive: true,
        year,
        $or: [{ budgetType: "yearly" }, { month }],
      })
      .toArray(),
    buildCashFlowSeries({
      db,
      userId,
      granularity,
      rangeFrom: range.from,
      rangeTo: range.to,
      year,
      month,
    }),
  ]);

  const baseCurrency = prefs?.defaultCurrency ?? "INR";
  const accountMap = new Map(accounts.map((a) => [a._id.toString(), String(a.name)]));

  // Total Liquid Savings / Net Worth across active accounts in base currency
  const totalAccountBalanceMinor = accounts.reduce(
    (sum, a) => sum + Number(a.currentBalanceMinor ?? 0),
    0
  );

  const prevCatMap = new Map(
    prevCategoryAgg.map((c) => [c._id ? String(c._id) : c.name, Number(c.amountMinor ?? 0)])
  );

  const totalCategorySpend = categoryBreakdownAgg.reduce(
    (s, c) => s + Number(c.amountMinor ?? 0),
    0
  );

  const expenseBreakdown = categoryBreakdownAgg.map((c) => {
    const amountMinor = Number(c.amountMinor ?? 0);
    const catKey = c._id ? String(c._id) : c.name;
    const prevAmountMinor = prevCatMap.get(catKey) ?? 0;
    return {
      categoryId: c._id ? String(c._id) : null,
      name: String(c.name ?? "Uncategorized"),
      color: String(c.color ?? "#64748B"),
      icon: String(c.icon ?? "CircleDot"),
      amountMinor,
      prevAmountMinor,
      count: Number(c.count ?? 0),
      percentage:
        totalCategorySpend > 0
          ? Math.round((amountMinor / totalCategorySpend) * 1000) / 10
          : 0,
    };
  });

  // Compute monthly budget status
  const overallBudget =
    activeBudgets.find((b) => b.budgetType === "overall_monthly") ??
    activeBudgets.find((b) => b.budgetType === "yearly") ??
    null;

  const categoryBudgetsSum = activeBudgets
    .filter((b) => b.budgetType === "category_monthly")
    .reduce((s, b) => s + Number(b.amountMinor ?? 0), 0);

  const effectiveBudgetMinor = overallBudget
    ? Number(overallBudget.amountMinor ?? 0)
    : categoryBudgetsSum;

  const budgetUsedPercent =
    effectiveBudgetMinor > 0
      ? Math.round((currentTotals.expenseMinor / effectiveBudgetMinor) * 1000) / 10
      : 0;

  // Enrich budget progress list (top 5)
  const catSpendMap = new Map(
    expenseBreakdown.map((c) => [c.categoryId ?? "", c.amountMinor])
  );
  const budgetProgress = activeBudgets.slice(0, 6).map((b) => {
    const limitMinor = Number(b.amountMinor ?? 0);
    const spentMinor =
      b.budgetType === "category_monthly" && b.categoryId
        ? catSpendMap.get(String(b.categoryId)) ?? 0
        : currentTotals.expenseMinor;
    const pct = limitMinor > 0 ? Math.round((spentMinor / limitMinor) * 1000) / 10 : 0;
    return {
      id: b._id.toString(),
      name: String(b.name),
      budgetType: String(b.budgetType),
      amountMinor: limitMinor,
      spentMinor,
      percentUsed: pct,
      alertThreshold: Number(b.alertThreshold ?? 80),
    };
  });

  // Real data-driven insights (never fabricated when insufficient data)
  const insights: Array<{
    type: "warning" | "positive" | "info";
    title: string;
    detail: string;
  }> = [];

  if (currentTotals.transactionCount > 0) {
    if (expenseBreakdown.length > 0) {
      const top = expenseBreakdown[0];
      insights.push({
        type: "info",
        title: `${top.name} is your highest spending category`,
        detail: `${formatCurrency(top.amountMinor, baseCurrency)} (${top.percentage}% of expenses) across ${top.count} transaction${top.count === 1 ? "" : "s"} in ${range.label}.`,
      });
    }

    if (prevTotals.expenseMinor > 0) {
      const diff = currentTotals.expenseMinor - prevTotals.expenseMinor;
      const pct = pctChange(currentTotals.expenseMinor, prevTotals.expenseMinor);
      if (pct !== null && Math.abs(pct) >= 1) {
        insights.push({
          type: diff > 0 ? "warning" : "positive",
          title:
            diff > 0
              ? `Total spending is ${Math.abs(pct).toFixed(1)}% higher than ${range.prevLabel}`
              : `Total spending decreased by ${formatCurrency(Math.abs(diff), baseCurrency)}`,
          detail: `Current period: ${formatCurrency(currentTotals.expenseMinor, baseCurrency)} vs ${formatCurrency(prevTotals.expenseMinor, baseCurrency)} in ${range.prevLabel}.`,
        });
      }
    }

    for (const cat of expenseBreakdown) {
      if (cat.prevAmountMinor > 0) {
        const diff = cat.amountMinor - cat.prevAmountMinor;
        const pct = pctChange(cat.amountMinor, cat.prevAmountMinor);
        if (pct !== null && Math.abs(pct) >= 15 && Math.abs(diff) > 0) {
          insights.push({
            type: diff > 0 ? "warning" : "positive",
            title:
              diff > 0
                ? `You spent ${Math.abs(pct).toFixed(0)}% more on ${cat.name}`
                : `Your ${cat.name} spending dropped by ${formatCurrency(Math.abs(diff), baseCurrency)}`,
            detail: `Compared to ${formatCurrency(cat.prevAmountMinor, baseCurrency)} in ${range.prevLabel}.`,
          });
          break;
        }
      }
    }

    if (effectiveBudgetMinor > 0 && budgetUsedPercent >= 80) {
      insights.push({
        type: "warning",
        title:
          budgetUsedPercent >= 100
            ? `Monthly budget exceeded (${budgetUsedPercent.toFixed(1)}%)`
            : `Approaching budget limit (${budgetUsedPercent.toFixed(1)}% used)`,
        detail: `${formatCurrency(currentTotals.expenseMinor, baseCurrency)} spent out of ${formatCurrency(effectiveBudgetMinor, baseCurrency)} budget.`,
      });
    }
  }

  return {
    period: {
      mode,
      label: range.label,
      prevLabel: range.prevLabel,
      from: range.from.toISOString(),
      to: range.to.toISOString(),
    },
    currency: baseCurrency,
    summary: {
      incomeMinor: currentTotals.incomeMinor,
      prevIncomeMinor: prevTotals.incomeMinor,
      incomeChangePct: pctChange(currentTotals.incomeMinor, prevTotals.incomeMinor),
      expenseMinor: currentTotals.expenseMinor,
      prevExpenseMinor: prevTotals.expenseMinor,
      expenseChangePct: pctChange(currentTotals.expenseMinor, prevTotals.expenseMinor),
      remainingBalanceMinor: currentTotals.netBalanceMinor,
      prevRemainingBalanceMinor: prevTotals.netBalanceMinor,
      totalSavingsMinor: totalAccountBalanceMinor,
      periodSavingsMinor: currentTotals.savingsMinor,
      monthlyBudgetMinor: effectiveBudgetMinor,
      budgetUsedPercent,
      transactionCount: currentTotals.transactionCount,
      prevTransactionCount: prevTotals.transactionCount,
    },
    expenseBreakdown,
    cashFlowSeries,
    budgetProgress,
    recentTransactions: recentDocs.map((d) =>
      serializeTransaction(d as Record<string, unknown>, accountMap)
    ),
    upcomingRecurring: upcomingRecurring.map((r) => ({
      id: r._id.toString(),
      title: String(r.title),
      amountMinor: Number(r.amountMinor),
      currency: String(r.currency ?? baseCurrency),
      type: String(r.type),
      frequency: String(r.frequency),
      nextDueDate: r.nextDueDate?.toISOString?.(),
    })),
    highestSpendingDays: highestDaysAgg.map((d) => ({
      date: String(d._id),
      amountMinor: Number(d.amountMinor),
      count: Number(d.count),
    })),
    insights,
  };
}

async function buildCashFlowSeries(params: {
  db: Db;
  userId: string;
  granularity: "daily" | "weekly" | "monthly";
  rangeFrom: Date;
  rangeTo: Date;
  year: number;
  month: number;
}) {
  const { db, userId, granularity, rangeFrom, rangeTo, year, month } = params;

  if (granularity === "daily") {
    const agg = await db
      .collection("transactions")
      .aggregate([
        {
          $match: {
            userId,
            isDeleted: { $ne: true },
            type: { $in: ["income", "expense", "refund"] },
            date: { $gte: rangeFrom, $lte: rangeTo },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } },
            incomeMinor: {
              $sum: { $cond: [{ $eq: ["$type", "income"] }, "$baseAmountMinor", 0] },
            },
            expenseMinor: {
              $sum: { $cond: [{ $eq: ["$type", "expense"] }, "$baseAmountMinor", 0] },
            },
            refundMinor: {
              $sum: { $cond: [{ $eq: ["$type", "refund"] }, "$baseAmountMinor", 0] },
            },
          },
        },
      ])
      .toArray();

    const map = new Map(agg.map((r) => [String(r._id), r]));
    const days = eachDayOfInterval({ start: rangeFrom, end: rangeTo }).slice(0, 92);
    return days.map((day) => {
      const key = format(day, "yyyy-MM-dd");
      const row = map.get(key);
      const incomeMinor = Number(row?.incomeMinor ?? 0);
      const expenseMinor = Math.max(
        0,
        Number(row?.expenseMinor ?? 0) - Number(row?.refundMinor ?? 0)
      );
      return {
        key,
        label: format(day, "dd MMM"),
        incomeMinor,
        expenseMinor,
        netMinor: incomeMinor - expenseMinor,
      };
    });
  }

  if (granularity === "weekly") {
    const start = subMonths(rangeFrom, 2);
    const agg = await db
      .collection("transactions")
      .aggregate([
        {
          $match: {
            userId,
            isDeleted: { $ne: true },
            type: { $in: ["income", "expense", "refund"] },
            date: { $gte: start, $lte: rangeTo },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m-%d",
                date: {
                  $dateTrunc: { date: "$date", unit: "week", startOfWeek: "monday" },
                },
              },
            },
            incomeMinor: {
              $sum: { $cond: [{ $eq: ["$type", "income"] }, "$baseAmountMinor", 0] },
            },
            expenseMinor: {
              $sum: { $cond: [{ $eq: ["$type", "expense"] }, "$baseAmountMinor", 0] },
            },
            refundMinor: {
              $sum: { $cond: [{ $eq: ["$type", "refund"] }, "$baseAmountMinor", 0] },
            },
          },
        },
      ])
      .toArray();

    const map = new Map(agg.map((r) => [String(r._id), r]));
    const weeks = eachWeekOfInterval(
      { start, end: rangeTo },
      { weekStartsOn: 1 }
    );
    return weeks.map((w) => {
      const weekStart = startOfWeek(w, { weekStartsOn: 1 });
      const key = format(weekStart, "yyyy-MM-dd");
      const row = map.get(key);
      const incomeMinor = Number(row?.incomeMinor ?? 0);
      const expenseMinor = Math.max(
        0,
        Number(row?.expenseMinor ?? 0) - Number(row?.refundMinor ?? 0)
      );
      return {
        key,
        label: format(weekStart, "dd MMM"),
        incomeMinor,
        expenseMinor,
        netMinor: incomeMinor - expenseMinor,
      };
    });
  }

  // Monthly: show 12 months ending at selected month/year
  const endMonth = endOfMonth(new Date(Date.UTC(year, month - 1, 1)));
  const startMonth = startOfMonth(subMonths(endMonth, 11));

  const agg = await db
    .collection("transactions")
    .aggregate([
      {
        $match: {
          userId,
          isDeleted: { $ne: true },
          type: { $in: ["income", "expense", "refund"] },
          date: { $gte: startMonth, $lte: endMonth },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$date" } },
          incomeMinor: {
            $sum: { $cond: [{ $eq: ["$type", "income"] }, "$baseAmountMinor", 0] },
          },
          expenseMinor: {
            $sum: { $cond: [{ $eq: ["$type", "expense"] }, "$baseAmountMinor", 0] },
          },
          refundMinor: {
            $sum: { $cond: [{ $eq: ["$type", "refund"] }, "$baseAmountMinor", 0] },
          },
        },
      },
    ])
    .toArray();

  const map = new Map(agg.map((r) => [String(r._id), r]));
  const months = eachMonthOfInterval({ start: startMonth, end: endMonth });
  return months.map((m) => {
    const key = format(m, "yyyy-MM");
    const row = map.get(key);
    const incomeMinor = Number(row?.incomeMinor ?? 0);
    const expenseMinor = Math.max(
      0,
      Number(row?.expenseMinor ?? 0) - Number(row?.refundMinor ?? 0)
    );
    return {
      key,
      label: format(m, "MMM yy"),
      incomeMinor,
      expenseMinor,
      netMinor: incomeMinor - expenseMinor,
    };
  });
}

export async function getAnalyticsDeepDive(params: {
  db: Db;
  userId: string;
  year: number;
  month: number;
}) {
  const { db, userId, year, month } = params;
  const yearStart = startOfYear(new Date(Date.UTC(year, 0, 1)));
  const yearEnd = endOfYear(new Date(Date.UTC(year, 0, 1)));
  const prevYearStart = startOfYear(new Date(Date.UTC(year - 1, 0, 1)));
  const prevYearEnd = endOfYear(new Date(Date.UTC(year - 1, 0, 1)));

  const currentMonthStart = startOfMonth(new Date(Date.UTC(year, month - 1, 1)));
  const currentMonthEnd = endOfMonth(new Date(Date.UTC(year, month - 1, 1)));
  const prevMonthDate = subMonths(currentMonthStart, 1);
  const prevMonthStart = startOfMonth(prevMonthDate);
  const prevMonthEnd = endOfMonth(prevMonthDate);

  const [
    monthlyYearSeries,
    yearlyTotals,
    prevYearTotals,
    currentMonthTotals,
    prevMonthTotals,
    yearlyCategoryComparison,
    multiYearSeries,
  ] = await Promise.all([
    buildCashFlowSeries({
      db,
      userId,
      granularity: "monthly",
      rangeFrom: yearStart,
      rangeTo: yearEnd,
      year,
      month: 12,
    }),
    getPeriodTotals(db, userId, yearStart, yearEnd),
    getPeriodTotals(db, userId, prevYearStart, prevYearEnd),
    getPeriodTotals(db, userId, currentMonthStart, currentMonthEnd),
    getPeriodTotals(db, userId, prevMonthStart, prevMonthEnd),
    db
      .collection("transactions")
      .aggregate([
        {
          $match: {
            userId,
            isDeleted: { $ne: true },
            type: "expense",
            date: { $gte: yearStart, $lte: yearEnd },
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
            userId,
            isDeleted: { $ne: true },
            type: { $in: ["income", "expense", "refund"] },
          },
        },
        {
          $group: {
            _id: { $year: "$date" },
            incomeMinor: {
              $sum: { $cond: [{ $eq: ["$type", "income"] }, "$baseAmountMinor", 0] },
            },
            expenseMinor: {
              $sum: { $cond: [{ $eq: ["$type", "expense"] }, "$baseAmountMinor", 0] },
            },
            refundMinor: {
              $sum: { $cond: [{ $eq: ["$type", "refund"] }, "$baseAmountMinor", 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
  ]);

  const activeMonthsCount = Math.max(
    1,
    monthlyYearSeries.filter((m) => m.expenseMinor > 0 || m.incomeMinor > 0).length
  );
  const daysInSelectedMonth = currentMonthEnd.getUTCDate();
  const avgDailySpendMinor = Math.round(
    currentMonthTotals.expenseMinor / Math.max(1, daysInSelectedMonth)
  );
  const avgMonthlyExpenseMinor = Math.round(
    yearlyTotals.expenseMinor / activeMonthsCount
  );

  const highestSpendingMonth = monthlyYearSeries.reduce(
    (best, cur) => (cur.expenseMinor > best.expenseMinor ? cur : best),
    { key: "", label: "—", incomeMinor: 0, expenseMinor: 0, netMinor: 0 }
  );

  const highestExpenseCategory = yearlyCategoryComparison[0]
    ? {
        name: String(yearlyCategoryComparison[0].name),
        amountMinor: Number(yearlyCategoryComparison[0].amountMinor),
        color: String(yearlyCategoryComparison[0].color ?? "#64748B"),
      }
    : null;

  const savingsRatePct =
    yearlyTotals.incomeMinor > 0
      ? Math.round(
          ((yearlyTotals.incomeMinor - yearlyTotals.expenseMinor) /
            yearlyTotals.incomeMinor) *
            1000
        ) / 10
      : 0;

  return {
    year,
    month,
    kpis: {
      avgDailySpendMinor,
      avgMonthlyExpenseMinor,
      highestExpenseCategory,
      highestSpendingMonth:
        highestSpendingMonth.expenseMinor > 0 ? highestSpendingMonth : null,
      savingsRatePct,
      momExpenseChangePct: pctChange(
        currentMonthTotals.expenseMinor,
        prevMonthTotals.expenseMinor
      ),
      yoyExpenseChangePct: pctChange(
        yearlyTotals.expenseMinor,
        prevYearTotals.expenseMinor
      ),
      yearlyIncomeMinor: yearlyTotals.incomeMinor,
      yearlyExpenseMinor: yearlyTotals.expenseMinor,
      yearlyNetMinor: yearlyTotals.netBalanceMinor,
    },
    monthlyTrends: monthlyYearSeries,
    yearlyTrends: multiYearSeries.map((r) => {
      const expenseMinor = Math.max(
        0,
        Number(r.expenseMinor ?? 0) - Number(r.refundMinor ?? 0)
      );
      const incomeMinor = Number(r.incomeMinor ?? 0);
      return {
        year: String(r._id),
        incomeMinor,
        expenseMinor,
        netMinor: incomeMinor - expenseMinor,
      };
    }),
    categoryDistribution: yearlyCategoryComparison.map((c) => ({
      categoryId: c._id ? String(c._id) : null,
      name: String(c.name ?? "Uncategorized"),
      color: String(c.color ?? "#64748B"),
      amountMinor: Number(c.amountMinor ?? 0),
      count: Number(c.count ?? 0),
    })),
  };
}
