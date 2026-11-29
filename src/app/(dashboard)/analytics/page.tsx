"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useFinance } from "@/components/providers/finance-context";
import { formatCurrency, fromMinorUnits } from "@/lib/currency";
import {
  IncomeExpenseLineChart,
  MonthlyCashFlowChart,
  type CashFlowPoint,
} from "@/components/dashboard/dashboard-charts";
import { Skeleton } from "@/components/ui/skeleton";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import { cn } from "cn";

interface AnalyticsPayload {
  year: number;
  month: number;
  currency: string;
  kpis: {
    avgDailySpendMinor: number;
    avgMonthlyExpenseMinor: number;
    highestExpenseCategory: {
      name: string;
      amountMinor: number;
      color: string;
    } | null;
    highestSpendingMonth: {
      label: string;
      expenseMinor: number;
    } | null;
    savingsRatePct: number;
    momExpenseChangePct: number | null;
    yoyExpenseChangePct: number | null;
    yearlyIncomeMinor: number;
    yearlyExpenseMinor: number;
    yearlyNetMinor: number;
  };
  monthlyTrends: CashFlowPoint[];
  yearlyTrends: Array<{
    year: string;
    incomeMinor: number;
    expenseMinor: number;
    netMinor: number;
  }>;
  categoryDistribution: Array<{
    categoryId: string | null;
    name: string;
    color: string;
    amountMinor: number;
    count: number;
  }>;
}

export default function AnalyticsPage() {
  const { year, month, refreshTick } = useFinance();
  const analyticsUrl = `/api/analytics?year=${year}&month=${month}`;
  const cached = getCachedData<AnalyticsPayload>(analyticsUrl);
  const [data, setData] = useState<AnalyticsPayload | null>(cached);
  const [loading, setLoading] = useState(!cached);

  useEffect(() => {
    let active = true;
    fetch(analyticsUrl, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json) {
          setCachedData(analyticsUrl, json);
          setData(json);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [analyticsUrl, refreshTick]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-lg border bg-card p-8 text-center text-xs text-muted-foreground">
        Unable to load analytics.
      </div>
    );
  }

  const { kpis, currency } = data;
  const totalCatSpend = data.categoryDistribution.reduce(
    (s, c) => s + c.amountMinor,
    0
  );

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="rounded-lg border bg-card grid grid-cols-2 lg:grid-cols-6 divide-y sm:divide-x lg:divide-y-0">
        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Avg Daily Spend
          </p>
          <p className="text-base font-semibold font-mono tabular-nums">
            {formatCurrency(kpis.avgDailySpendMinor, currency)}
          </p>
          <span className="text-[11px] text-muted-foreground">Selected month</span>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Avg Monthly Expense
          </p>
          <p className="text-base font-semibold font-mono tabular-nums">
            {formatCurrency(kpis.avgMonthlyExpenseMinor, currency)}
          </p>
          <span className="text-[11px] text-muted-foreground">Year {data.year}</span>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Savings Rate ({data.year})
          </p>
          <p
            className={cn(
              "text-base font-semibold font-mono tabular-nums",
              kpis.savingsRatePct > 0
                ? "text-emerald-600 dark:text-emerald-400"
                : kpis.savingsRatePct < 0
                ? "text-destructive"
                : ""
            )}
          >
            {kpis.savingsRatePct.toFixed(1)}%
          </p>
          <span className="text-[11px] text-muted-foreground">
            Net {formatCurrency(kpis.yearlyNetMinor, currency, { compact: true })}
          </span>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Top Category ({data.year})
          </p>
          <p className="text-sm font-semibold truncate">
            {kpis.highestExpenseCategory?.name ?? "—"}
          </p>
          <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
            {kpis.highestExpenseCategory
              ? formatCurrency(kpis.highestExpenseCategory.amountMinor, currency)
              : "No expenses"}
          </span>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Peak Month ({data.year})
          </p>
          <p className="text-sm font-semibold">
            {kpis.highestSpendingMonth?.label ?? "—"}
          </p>
          <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
            {kpis.highestSpendingMonth
              ? formatCurrency(kpis.highestSpendingMonth.expenseMinor, currency)
              : "No data"}
          </span>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            MoM / YoY Spend
          </p>
          <p className="text-sm font-semibold font-mono tabular-nums">
            MoM:{" "}
            {kpis.momExpenseChangePct === null
              ? "—"
              : `${kpis.momExpenseChangePct > 0 ? "+" : ""}${kpis.momExpenseChangePct.toFixed(1)}%`}
          </p>
          <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
            YoY:{" "}
            {kpis.yoyExpenseChangePct === null
              ? "—"
              : `${kpis.yoyExpenseChangePct > 0 ? "+" : ""}${kpis.yoyExpenseChangePct.toFixed(1)}%`}
          </span>
        </div>
      </div>

      {/* Monthly Spending & Income Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-lg border bg-card p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold">
              Monthly Income vs Expense ({data.year})
            </h2>
            <p className="text-xs text-muted-foreground">
              12-month trajectory across the selected calendar year
            </p>
          </div>
          <IncomeExpenseLineChart data={data.monthlyTrends} currency={currency} />
        </section>

        <section className="rounded-lg border bg-card p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold">
              Monthly Cash Flow ({data.year})
            </h2>
            <p className="text-xs text-muted-foreground">
              Income, expenses, and net surplus per month
            </p>
          </div>
          <MonthlyCashFlowChart data={data.monthlyTrends} currency={currency} />
        </section>
      </div>

      {/* Yearly Trends + Category Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-lg border bg-card p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold">Multi-Year Comparison</h2>
            <p className="text-xs text-muted-foreground">
              Year-over-year total income and expenditure
            </p>
          </div>
          {data.yearlyTrends.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center border border-dashed rounded-md text-xs text-muted-foreground">
              No multi-year records available yet.
            </div>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.yearlyTrends.map((y) => ({
                    year: y.year,
                    Income: fromMinorUnits(y.incomeMinor, currency),
                    Expenses: fromMinorUnits(y.expenseMinor, currency),
                  }))}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--border)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="year"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) =>
                      formatCurrency(Math.round(Number(v) * 100), currency, {
                        compact: true,
                      })
                    }
                  />
                  <Tooltip />
                  <Bar dataKey="Income" fill="#059669" radius={[3, 3, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="Expenses" fill="#DC2626" radius={[3, 3, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-lg border bg-card p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold">
              Annual Category Distribution ({data.year})
            </h2>
            <p className="text-xs text-muted-foreground">
              Total expenditure ranked by category
            </p>
          </div>
          {data.categoryDistribution.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center border border-dashed rounded-md text-xs text-muted-foreground">
              No expenses recorded for {data.year}.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1">
              {data.categoryDistribution.map((cat) => {
                const pct =
                  totalCatSpend > 0 ? (cat.amountMinor / totalCatSpend) * 100 : 0;
                return (
                  <div key={cat.name} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-medium">
                        <span
                          className="size-2 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.name}
                        <span className="text-muted-foreground font-normal">
                          ({cat.count})
                        </span>
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(cat.amountMinor, currency)}{" "}
                        <span className="text-muted-foreground">
                          ({pct.toFixed(1)}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, pct)}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
