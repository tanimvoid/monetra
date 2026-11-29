"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useFinance } from "@/components/providers/finance-context";
import { formatCurrency } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryIcon } from "@/components/shared/category-icon";
import {
  CategoryExpenseBarChart,
  ExpenseBreakdownDonut,
  IncomeExpenseLineChart,
  MonthlyCashFlowChart,
  type CashFlowPoint,
  type ExpenseSlice,
} from "@/components/dashboard/dashboard-charts";
import { CustomizeDashboardDialog } from "@/components/dashboard/customize-dashboard-dialog";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import type { TransactionDTO } from "@/types/finance";
import { cn } from "cn";

interface DashboardResponse {
  period: {
    mode: string;
    label: string;
    prevLabel: string;
    from: string;
    to: string;
  };
  currency: string;
  summary: {
    incomeMinor: number;
    prevIncomeMinor: number;
    incomeChangePct: number | null;
    expenseMinor: number;
    prevExpenseMinor: number;
    expenseChangePct: number | null;
    remainingBalanceMinor: number;
    prevRemainingBalanceMinor: number;
    totalSavingsMinor: number;
    periodSavingsMinor: number;
    monthlyBudgetMinor: number;
    budgetUsedPercent: number;
    transactionCount: number;
    prevTransactionCount: number;
  };
  expenseBreakdown: ExpenseSlice[];
  cashFlowSeries: CashFlowPoint[];
  budgetProgress: Array<{
    id: string;
    name: string;
    budgetType: string;
    amountMinor: number;
    spentMinor: number;
    percentUsed: number;
    alertThreshold: number;
  }>;
  recentTransactions: TransactionDTO[];
  upcomingRecurring: Array<{
    id: string;
    title: string;
    amountMinor: number;
    currency: string;
    type: string;
    frequency: string;
    nextDueDate: string;
  }>;
  highestSpendingDays: Array<{
    date: string;
    amountMinor: number;
    count: number;
  }>;
  insights: Array<{
    type: "warning" | "positive" | "info";
    title: string;
    detail: string;
  }>;
}

function DeltaPill({
  pct,
  invertPolarity = false,
  prevValueFormatted,
}: {
  pct: number | null;
  invertPolarity?: boolean;
  prevValueFormatted: string;
}) {
  if (pct === null) {
    return (
      <span className="text-[11px] text-muted-foreground">
        Prev: {prevValueFormatted}
      </span>
    );
  }
  const isPositiveMove = pct >= 0;
  const isGood = invertPolarity ? !isPositiveMove : isPositiveMove;
  return (
    <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 font-medium",
          pct === 0
            ? "text-muted-foreground"
            : isGood
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-destructive"
        )}
      >
        {pct > 0 ? (
          <ArrowUpRight className="size-3" />
        ) : pct < 0 ? (
          <ArrowDownRight className="size-3" />
        ) : null}
        {pct > 0 ? `+${pct.toFixed(1)}%` : `${pct.toFixed(1)}%`}
      </span>
      <span className="text-muted-foreground">vs {prevValueFormatted}</span>
    </div>
  );
}

export default function DashboardOverviewPage() {
  const {
    year,
    month,
    periodMode,
    setPeriodMode,
    goToPrevPeriod,
    goToNextPeriod,
    preferences,
    refreshMeta,
    refreshTick,
    setQuickAddOpen,
  } = useFinance();

  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [useCustomRange, setUseCustomRange] = useState(false);
  const [granularity, setGranularity] = useState<"daily" | "weekly" | "monthly">("monthly");
  const [chartView, setChartView] = useState<"cashflow" | "line">("cashflow");
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const dashboardUrl = (() => {
    const qs = new URLSearchParams({
      mode: useCustomRange && customStart && customEnd ? "custom" : periodMode,
      year: String(year),
      month: String(month),
      granularity,
    });
    if (useCustomRange && customStart && customEnd) {
      qs.set("startDate", customStart);
      qs.set("endDate", customEnd);
    }
    return `/api/dashboard?${qs.toString()}`;
  })();

  const cachedDash = getCachedData<DashboardResponse>(dashboardUrl);
  const [data, setData] = useState<DashboardResponse | null>(cachedDash);
  const [loading, setLoading] = useState(!cachedDash);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(dashboardUrl, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load dashboard");
      const json = (await res.json()) as DashboardResponse;
      setCachedData(dashboardUrl, json);
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [dashboardUrl]);

  useEffect(() => {
    let active = true;
    fetch(dashboardUrl, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load dashboard");
        return (await res.json()) as DashboardResponse;
      })
      .then((json) => {
        if (active) {
          setCachedData(dashboardUrl, json);
          setError(null);
          setData(json);
        }
      })
      .catch((e) => {
        if (active) {
          setError(e instanceof Error ? e.message : "Failed to load dashboard");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dashboardUrl, refreshTick]);

  const widgets = preferences.dashboardWidgets ?? [];
  const isVisible = (id: string) => {
    const found = widgets.find((w) => w.id === id);
    return found ? found.visible : true;
  };
  const orderOf = (id: string) => {
    const idx = widgets.findIndex((w) => w.id === id);
    return idx === -1 ? 99 : idx;
  };

  const currency = data?.currency ?? preferences.defaultCurrency ?? "INR";
  const summary = data?.summary;

  return (
    <div className="space-y-6">
      {/* Toolbar: Period filters & customize */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-md border bg-card p-0.5 text-xs">
            {(["month", "quarter", "year"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setUseCustomRange(false);
                  setPeriodMode(m);
                }}
                className={cn(
                  "rounded px-2.5 py-1 capitalize font-medium transition-colors",
                  !useCustomRange && periodMode === m
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {m}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setUseCustomRange(true)}
              className={cn(
                "rounded px-2.5 py-1 font-medium transition-colors",
                useCustomRange
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Custom
            </button>
          </div>

          {!useCustomRange ? (
            <div className="flex items-center gap-1 md:hidden rounded-md border bg-card h-8 px-1">
              <button type="button" onClick={goToPrevPeriod} className="p-1">
                <ChevronLeft className="size-3.5" />
              </button>
              <span className="text-xs font-medium px-1.5">
                {data?.period.label ?? `${month}/${year}`}
              </span>
              <button type="button" onClick={goToNextPeriod} className="p-1">
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-8 text-xs w-36"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-8 text-xs w-36"
              />
            </div>
          )}

          {data && (
            <span className="text-xs text-muted-foreground hidden sm:inline">
              Showing <strong className="font-medium text-foreground">{data.period.label}</strong>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCustomizeOpen(true)}
            className="h-8 gap-1.5 text-xs"
          >
            <SlidersHorizontal className="size-3.5" />
            Customize
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive flex items-center justify-between">
          <span>{error}</span>
          <Button size="xs" variant="outline" onClick={loadDashboard}>
            Retry
          </Button>
        </div>
      )}

      {/* Dense Architectural KPI Strip (Single unified bordered container) */}
      {loading && !data ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 rounded-lg border bg-card divide-y md:divide-y-0 md:divide-x">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="p-4 space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-3 w-24" />
            </div>
          ))}
        </div>
      ) : summary ? (
        <section className="rounded-lg border bg-card grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y sm:divide-x xl:divide-y-0">
          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Total Income
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(summary.incomeMinor, currency)}
            </p>
            <DeltaPill
              pct={summary.incomeChangePct}
              prevValueFormatted={formatCurrency(summary.prevIncomeMinor, currency)}
            />
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Total Expenses
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums">
              {formatCurrency(summary.expenseMinor, currency)}
            </p>
            <DeltaPill
              pct={summary.expenseChangePct}
              invertPolarity
              prevValueFormatted={formatCurrency(summary.prevExpenseMinor, currency)}
            />
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Remaining Balance
            </p>
            <p
              className={cn(
                "text-lg font-semibold font-mono tabular-nums",
                summary.remainingBalanceMinor < 0 && "text-destructive"
              )}
            >
              {formatCurrency(summary.remainingBalanceMinor, currency, { showSign: true })}
            </p>
            <span className="text-[11px] text-muted-foreground block">
              Prev: {formatCurrency(summary.prevRemainingBalanceMinor, currency)}
            </span>
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Total Savings
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums">
              {formatCurrency(summary.totalSavingsMinor, currency)}
            </p>
            <span className="text-[11px] text-muted-foreground block">
              Period saved: {formatCurrency(summary.periodSavingsMinor, currency)}
            </span>
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Monthly Budget
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums">
              {summary.monthlyBudgetMinor > 0
                ? formatCurrency(summary.monthlyBudgetMinor, currency)
                : "Not set"}
            </p>
            <span
              className={cn(
                "text-[11px] font-mono tabular-nums block",
                summary.budgetUsedPercent >= 100
                  ? "text-destructive font-medium"
                  : summary.budgetUsedPercent >= 80
                  ? "text-amber-600 dark:text-amber-400 font-medium"
                  : "text-muted-foreground"
              )}
            >
              {summary.monthlyBudgetMinor > 0
                ? `${summary.budgetUsedPercent.toFixed(1)}% used`
                : "Configure in Budgets"}
            </span>
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Transactions
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums">
              {summary.transactionCount}
            </p>
            <span className="text-[11px] text-muted-foreground block">
              Prev period: {summary.prevTransactionCount}
            </span>
          </div>
        </section>
      ) : null}

      {/* Ordered Customizable Dashboard Sections */}
      <div className="flex flex-col gap-5">
        {/* Cash Flow & Income vs Expense */}
        {isVisible("cashflow") && (
          <section
            style={{ order: orderOf("cashflow") }}
            className="rounded-lg border bg-card p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold tracking-tight">
                  {chartView === "cashflow"
                    ? "Monthly Cash Flow"
                    : "Income vs Expense Trend"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Actual ledger inflows, outflows, and net balance over time.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-md border p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setChartView("cashflow")}
                    className={cn(
                      "rounded px-2 py-1 font-medium",
                      chartView === "cashflow"
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground"
                    )}
                  >
                    Cash Flow
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartView("line")}
                    className={cn(
                      "rounded px-2 py-1 font-medium",
                      chartView === "line"
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground"
                    )}
                  >
                    Line
                  </button>
                </div>

                <div className="inline-flex rounded-md border p-0.5 text-xs">
                  {(["daily", "weekly", "monthly"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGranularity(g)}
                      className={cn(
                        "rounded px-2 py-1 capitalize font-medium",
                        granularity === g
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground"
                      )}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {data ? (
              chartView === "cashflow" ? (
                <MonthlyCashFlowChart data={data.cashFlowSeries} currency={currency} />
              ) : (
                <IncomeExpenseLineChart data={data.cashFlowSeries} currency={currency} />
              )
            ) : (
              <Skeleton className="h-[250px] w-full" />
            )}
          </section>
        )}

        {/* Two-column Analytics Row: Donut + Bar Comparison */}
        {(isVisible("expense_breakdown") || isVisible("category_comparison")) && (
          <div
            style={{
              order: Math.min(
                orderOf("expense_breakdown"),
                orderOf("category_comparison")
              ),
            }}
            className="grid grid-cols-1 lg:grid-cols-2 gap-5"
          >
            {isVisible("expense_breakdown") && (
              <section className="rounded-lg border bg-card p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">
                      Expense Breakdown
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Spending share by category for {data?.period.label ?? "period"}.
                    </p>
                  </div>
                  <Link
                    href="/categories"
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Categories →
                  </Link>
                </div>
                {data ? (
                  <ExpenseBreakdownDonut
                    data={data.expenseBreakdown}
                    currency={currency}
                  />
                ) : (
                  <Skeleton className="h-[220px] w-full" />
                )}
              </section>
            )}

            {isVisible("category_comparison") && (
              <section className="rounded-lg border bg-card p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">
                      Top Spending Categories
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Sorted by highest expenditure in {data?.period.label ?? "period"}.
                    </p>
                  </div>
                  <Link
                    href="/analytics"
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Deep dive →
                  </Link>
                </div>
                {data ? (
                  <CategoryExpenseBarChart
                    data={data.expenseBreakdown}
                    currency={currency}
                  />
                ) : (
                  <Skeleton className="h-[220px] w-full" />
                )}
              </section>
            )}
          </div>
        )}

        {/* Recent Transactions + Budget Progress */}
        {(isVisible("recent_transactions") || isVisible("budget_progress")) && (
          <div
            style={{
              order: Math.min(
                orderOf("recent_transactions"),
                orderOf("budget_progress")
              ),
            }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-5"
          >
            {isVisible("recent_transactions") && (
              <section className="lg:col-span-2 rounded-lg border bg-card overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">
                      Recent Transactions
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Latest entries in {data?.period.label ?? "selected period"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setQuickAddOpen(true)}
                      className="gap-1"
                    >
                      <Plus className="size-3" />
                      Add
                    </Button>
                    <Link
                      href="/transactions"
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      View all →
                    </Link>
                  </div>
                </div>

                {!data ? (
                  <div className="p-4 space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-9 w-full" />
                    ))}
                  </div>
                ) : data.recentTransactions.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <p className="text-xs text-muted-foreground">
                      No transactions recorded for {data.period.label}.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setQuickAddOpen(true)}
                    >
                      Record first transaction
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y">
                    {data.recentTransactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between px-4 py-2.5 text-xs hover:bg-muted/30 transition-colors gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="size-7 rounded-md border flex items-center justify-center shrink-0"
                            style={{
                              borderColor: `${tx.categoryColor}30`,
                              backgroundColor: `${tx.categoryColor}12`,
                            }}
                          >
                            <CategoryIcon
                              name={tx.categoryIcon}
                              className="size-3.5"
                              style={{ color: tx.categoryColor }}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium truncate">{tx.title}</p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {tx.categoryName}
                              {tx.subcategory ? ` · ${tx.subcategory}` : ""} ·{" "}
                              {tx.accountName} ·{" "}
                              {format(new Date(tx.date), "dd MMM")}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p
                            className={cn(
                              "font-mono tabular-nums font-medium",
                              tx.type === "income" || tx.type === "refund"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : tx.type === "transfer"
                                ? "text-muted-foreground"
                                : ""
                            )}
                          >
                            {tx.type === "income" || tx.type === "refund"
                              ? "+"
                              : tx.type === "expense"
                              ? "-"
                              : ""}
                            {formatCurrency(tx.amountMinor, tx.currency)}
                          </p>
                          <p className="text-[10px] text-muted-foreground capitalize">
                            {tx.paymentMethod}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {isVisible("budget_progress") && (
              <section className="rounded-lg border bg-card overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">
                      Budget Progress
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Monthly & category thresholds
                    </p>
                  </div>
                  <Link
                    href="/budgets"
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Manage →
                  </Link>
                </div>

                {!data ? (
                  <div className="p-4 space-y-3">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <Skeleton key={i} className="h-10 w-full" />
                    ))}
                  </div>
                ) : data.budgetProgress.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <p className="text-xs text-muted-foreground">
                      No budgets configured for this month.
                    </p>
                    <Link href="/budgets">
                      <Button size="sm" variant="outline">
                        Set a budget
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <div className="p-4 space-y-4">
                    {data.budgetProgress.map((b) => {
                      const exceeded = b.percentUsed >= 100;
                      const warning = b.percentUsed >= b.alertThreshold && !exceeded;
                      return (
                        <div key={b.id} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium truncate">{b.name}</span>
                            <span
                              className={cn(
                                "font-mono tabular-nums font-medium",
                                exceeded
                                  ? "text-destructive"
                                  : warning
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-muted-foreground"
                              )}
                            >
                              {b.percentUsed.toFixed(0)}%
                            </span>
                          </div>
                          <Progress
                            value={Math.min(100, b.percentUsed)}
                            className={cn(
                              "h-1.5",
                              exceeded
                                ? "[&>div]:bg-destructive"
                                : warning
                                ? "[&>div]:bg-amber-500"
                                : ""
                            )}
                          />
                          <div className="flex justify-between text-[11px] text-muted-foreground font-mono tabular-nums">
                            <span>{formatCurrency(b.spentMinor, currency)} spent</span>
                            <span>{formatCurrency(b.amountMinor, currency)} limit</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* Upcoming Recurring + Financial Insights & Highest Spending Days */}
        {(isVisible("upcoming_recurring") || isVisible("insights_highlights")) && (
          <div
            style={{
              order: Math.min(
                orderOf("upcoming_recurring"),
                orderOf("insights_highlights")
              ),
            }}
            className="grid grid-cols-1 lg:grid-cols-2 gap-5"
          >
            {isVisible("upcoming_recurring") && (
              <section className="rounded-lg border bg-card overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">
                      Upcoming Recurring Payments
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Scheduled bills and automated income
                    </p>
                  </div>
                  <Link
                    href="/recurring"
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Schedule →
                  </Link>
                </div>

                {!data || data.upcomingRecurring.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No active recurring payments scheduled.
                  </div>
                ) : (
                  <div className="divide-y">
                    {data.upcomingRecurring.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between px-4 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-medium">{r.title}</p>
                          <p className="text-[11px] text-muted-foreground capitalize">
                            {r.frequency} · Next due{" "}
                            {format(new Date(r.nextDueDate), "dd MMM yyyy")}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "font-mono tabular-nums font-medium",
                            r.type === "income"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : ""
                          )}
                        >
                          {r.type === "income" ? "+" : "-"}
                          {formatCurrency(r.amountMinor, r.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {isVisible("insights_highlights") && (
              <section className="rounded-lg border bg-card overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">
                      Financial Insights & Highest Spending Days
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Calculated from verified ledger history
                    </p>
                  </div>
                </div>

                <div className="p-4 space-y-4">
                  {data && data.insights.length > 0 ? (
                    <div className="space-y-2">
                      {data.insights.map((ins, i) => (
                        <div
                          key={i}
                          className="flex items-start gap-2.5 rounded-md border p-2.5 text-xs"
                        >
                          {ins.type === "positive" ? (
                            <TrendingDown className="size-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <TrendingUp
                              className={cn(
                                "size-4 shrink-0 mt-0.5",
                                ins.type === "warning"
                                  ? "text-amber-600"
                                  : "text-muted-foreground"
                              )}
                            />
                          )}
                          <div>
                            <p className="font-medium">{ins.title}</p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {ins.detail}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Add more transactions across months to unlock automated spending insights.
                    </p>
                  )}

                  {data && data.highestSpendingDays.length > 0 && (
                    <div className="pt-2 border-t space-y-2">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        Highest Spending Days
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {data.highestSpendingDays.slice(0, 4).map((d) => (
                          <div
                            key={d.date}
                            className="flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs"
                          >
                            <span className="text-muted-foreground">
                              {format(new Date(d.date), "dd MMM yyyy")} ({d.count})
                            </span>
                            <span className="font-mono tabular-nums font-medium">
                              {formatCurrency(d.amountMinor, currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      <CustomizeDashboardDialog
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        widgets={widgets}
        onSaved={refreshMeta}
      />
    </div>
  );
}
