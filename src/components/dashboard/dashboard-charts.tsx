"use client";

import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency, fromMinorUnits } from "@/lib/currency";

export interface CashFlowPoint {
  key: string;
  label: string;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
}

export interface ExpenseSlice {
  categoryId: string | null;
  name: string;
  color: string;
  icon: string;
  amountMinor: number;
  prevAmountMinor: number;
  count: number;
  percentage: number;
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <div className="h-[240px] flex items-center justify-center text-xs text-muted-foreground border border-dashed rounded-md">
      {message}
    </div>
  );
}

export function IncomeExpenseLineChart({
  data,
  currency,
}: {
  data: CashFlowPoint[];
  currency: string;
}) {
  const hasData = data.some((d) => d.incomeMinor > 0 || d.expenseMinor > 0);
  if (!hasData) {
    return <ChartEmpty message="No income or expense records for this timeframe." />;
  }

  const chartData = data.map((d) => ({
    ...d,
    income: fromMinorUnits(d.incomeMinor, currency),
    expense: fromMinorUnits(d.expenseMinor, currency),
  }));

  return (
    <div className="h-[250px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) =>
              formatCurrency(Math.round(Number(v) * 100), currency, { compact: true })
            }
          />
          <Tooltip
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm space-y-1">
                  <p className="font-medium text-foreground">{label}</p>
                  {payload.map((entry) => (
                    <div
                      key={String(entry.dataKey)}
                      className="flex items-center justify-between gap-4"
                    >
                      <span className="text-muted-foreground capitalize">
                        {String(entry.name)}
                      </span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatCurrency(
                          Math.round(Number(entry.value ?? 0) * 100),
                          currency
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              );
            }}
          />
          <Line
            type="monotone"
            dataKey="income"
            name="Income"
            stroke="#059669"
            strokeWidth={2}
            dot={{ r: 2.5 }}
            activeDot={{ r: 4 }}
          />
          <Line
            type="monotone"
            dataKey="expense"
            name="Expenses"
            stroke="#DC2626"
            strokeWidth={2}
            dot={{ r: 2.5 }}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyCashFlowChart({
  data,
  currency,
}: {
  data: CashFlowPoint[];
  currency: string;
}) {
  const hasData = data.some((d) => d.incomeMinor > 0 || d.expenseMinor > 0);
  if (!hasData) {
    return <ChartEmpty message="Record transactions to see monthly cash flow trends." />;
  }

  const chartData = data.map((d) => ({
    ...d,
    income: fromMinorUnits(d.incomeMinor, currency),
    expense: fromMinorUnits(d.expenseMinor, currency),
    net: fromMinorUnits(d.netMinor, currency),
  }));

  return (
    <div className="h-[250px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) =>
              formatCurrency(Math.round(Number(v) * 100), currency, { compact: true })
            }
          />
          <Tooltip
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm space-y-1">
                  <p className="font-medium">{label}</p>
                  {payload.map((entry) => (
                    <div
                      key={String(entry.dataKey)}
                      className="flex items-center justify-between gap-4"
                    >
                      <span className="text-muted-foreground">{String(entry.name)}</span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatCurrency(
                          Math.round(Number(entry.value ?? 0) * 100),
                          currency
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              );
            }}
          />
          <Bar dataKey="income" name="Income" fill="#0F766E" radius={[3, 3, 0, 0]} maxBarSize={22} />
          <Bar dataKey="expense" name="Expenses" fill="#94A3B8" radius={[3, 3, 0, 0]} maxBarSize={22} />
          <Area
            type="monotone"
            dataKey="net"
            name="Net Balance"
            stroke="#2563EB"
            fill="#2563EB"
            fillOpacity={0.08}
            strokeWidth={2}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ExpenseBreakdownDonut({
  data,
  currency,
}: {
  data: ExpenseSlice[];
  currency: string;
}) {
  if (data.length === 0) {
    return <ChartEmpty message="No expense transactions in this period." />;
  }

  const chartData = data.map((d) => ({
    ...d,
    value: fromMinorUnits(d.amountMinor, currency),
  }));

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              innerRadius={56}
              outerRadius={84}
              paddingAngle={2}
              strokeWidth={1}
              stroke="var(--card)"
            >
              {chartData.map((entry, idx) => (
                <Cell key={`${entry.name}-${idx}`} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const item = payload[0].payload as ExpenseSlice;
                return (
                  <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm">
                    <p className="font-medium">{item.name}</p>
                    <p className="font-mono tabular-nums text-muted-foreground mt-0.5">
                      {formatCurrency(item.amountMinor, currency)} ({item.percentage}%)
                    </p>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
        {data.slice(0, 8).map((slice) => (
          <div
            key={slice.categoryId ?? slice.name}
            className="flex items-center justify-between text-xs gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="size-2.5 rounded-full shrink-0"
                style={{ backgroundColor: slice.color }}
              />
              <span className="truncate">{slice.name}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
              <span className="text-muted-foreground">{slice.percentage}%</span>
              <span className="font-medium">
                {formatCurrency(slice.amountMinor, currency)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CategoryExpenseBarChart({
  data,
  currency,
}: {
  data: ExpenseSlice[];
  currency: string;
}) {
  if (data.length === 0) {
    return <ChartEmpty message="No category spending data for this period." />;
  }

  const topCategories = data.slice(0, 8).map((d) => ({
    name: d.name.length > 14 ? `${d.name.slice(0, 12)}…` : d.name,
    fullName: d.name,
    amount: fromMinorUnits(d.amountMinor, currency),
    amountMinor: d.amountMinor,
    color: d.color,
  }));

  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={topCategories}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) =>
              formatCurrency(Math.round(Number(v) * 100), currency, { compact: true })
            }
          />
          <YAxis
            type="category"
            dataKey="name"
            width={108}
            tick={{ fontSize: 11, fill: "var(--foreground)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const item = payload[0].payload as { fullName: string; amountMinor: number };
              return (
                <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm">
                  <p className="font-medium">{item.fullName}</p>
                  <p className="font-mono tabular-nums text-muted-foreground mt-0.5">
                    {formatCurrency(item.amountMinor, currency)}
                  </p>
                </div>
              );
            }}
          />
          <Bar dataKey="amount" radius={[0, 3, 3, 0]} maxBarSize={18}>
            {topCategories.map((entry, idx) => (
              <Cell key={`bar-${idx}`} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
