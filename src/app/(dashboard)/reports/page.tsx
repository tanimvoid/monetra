"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useFinance } from "@/components/providers/finance-context";
import { formatCurrency, fromMinorUnits } from "@/lib/currency";
import type { TransactionDTO } from "@/types/finance";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import { toast } from "sonner";

type ReportType =
  | "monthly"
  | "yearly"
  | "category"
  | "income"
  | "expense"
  | "account"
  | "budget";

interface ReportData {
  reportType: ReportType;
  periodLabel: string;
  currency: string;
  summary: {
    incomeMinor: number;
    expenseMinor: number;
    netBalanceMinor: number;
    transactionCount: number;
  };
  expenseBreakdown: Array<{ name: string; amountMinor: number; count: number }>;
  incomeBreakdown: Array<{ name: string; amountMinor: number; count: number }>;
  budgets: Array<{
    id: string;
    name: string;
    budgetType: string;
    amountMinor: number;
  }>;
  accounts: Array<{
    id: string;
    name: string;
    type: string;
    currency: string;
    currentBalanceMinor: number;
    status: string;
  }>;
  transactions: TransactionDTO[];
}

export default function ReportsPage() {
  const { year, month, accounts, categories, refreshTick } = useFinance();
  const [reportType, setReportType] = useState<ReportType>("monthly");
  const [categoryId, setCategoryId] = useState("all");
  const [accountId, setAccountId] = useState("all");
  const reportUrl = (() => {
    const qs = new URLSearchParams({
      reportType,
      year: String(year),
      month: String(month),
    });
    if (categoryId !== "all") qs.set("categoryId", categoryId);
    if (accountId !== "all") qs.set("accountId", accountId);
    return `/api/reports?${qs.toString()}`;
  })();

  const cachedReport = getCachedData<ReportData>(reportUrl);
  const [report, setReport] = useState<ReportData | null>(cachedReport);
  const [loading, setLoading] = useState(!cachedReport);

  useEffect(() => {
    let active = true;
    fetch(reportUrl, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json) {
          setCachedData(reportUrl, json);
          setReport(json);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reportUrl, refreshTick]);

  const exportCsv = () => {
    if (!report) return;
    const escape = (v: string) =>
      /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    const headers = [
      "Date",
      "Title",
      "Type",
      "Category",
      "Account",
      "Payment Method",
      "Amount",
      "Currency",
    ];
    const rows = report.transactions.map((tx) =>
      [
        format(new Date(tx.date), "yyyy-MM-dd"),
        tx.title,
        tx.type,
        tx.categoryName,
        tx.accountName,
        tx.paymentMethod,
        fromMinorUnits(tx.amountMinor, tx.currency).toFixed(2),
        tx.currency,
      ]
        .map(escape)
        .join(",")
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `monetra-${report.reportType}-report-${year}-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV report downloaded");
  };

  const exportPdf = () => {
    if (!report) return;
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text(`Monetra Financial Report — ${report.reportType.toUpperCase()}`, 14, 18);
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Period: ${report.periodLabel} · Currency: ${report.currency}`, 14, 25);

    autoTable(doc, {
      startY: 32,
      head: [["Metric", "Value"]],
      body: [
        ["Total Income", formatCurrency(report.summary.incomeMinor, report.currency)],
        ["Total Expenses", formatCurrency(report.summary.expenseMinor, report.currency)],
        ["Net Balance", formatCurrency(report.summary.netBalanceMinor, report.currency)],
        ["Transactions", String(report.summary.transactionCount)],
      ],
      theme: "grid",
      styles: { fontSize: 9 },
    });

    if (report.expenseBreakdown.length > 0) {
      const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 75;
      autoTable(doc, {
        startY: lastY + 8,
        head: [["Expense Category", "Transactions", "Amount"]],
        body: report.expenseBreakdown.map((c) => [
          c.name,
          String(c.count),
          formatCurrency(c.amountMinor, report.currency),
        ]),
        theme: "striped",
        styles: { fontSize: 8.5 },
      });
    }

    if (report.transactions.length > 0) {
      const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
      autoTable(doc, {
        startY: lastY + 8,
        head: [["Date", "Title", "Type", "Category", "Account", "Amount"]],
        body: report.transactions.slice(0, 150).map((tx) => [
          format(new Date(tx.date), "dd MMM yyyy"),
          tx.title,
          tx.type,
          tx.categoryName,
          tx.accountName,
          formatCurrency(tx.amountMinor, tx.currency),
        ]),
        theme: "striped",
        styles: { fontSize: 8 },
      });
    }

    doc.save(`monetra-${report.reportType}-report-${year}-${month}.pdf`);
    toast.success("PDF report downloaded");
  };

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            items={{
              monthly: "Monthly Financial Report",
              yearly: "Yearly Financial Report",
              category: "Category-wise Report",
              income: "Income Report",
              expense: "Expense Report",
              account: "Account Report",
              budget: "Budget Report",
            }}
            value={reportType}
            onValueChange={(v) => setReportType((v as ReportType) ?? "monthly")}
          >
            <SelectTrigger className="h-8 text-xs w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="monthly">Monthly Financial Report</SelectItem>
              <SelectItem value="yearly">Yearly Financial Report</SelectItem>
              <SelectItem value="category">Category-wise Report</SelectItem>
              <SelectItem value="income">Income Report</SelectItem>
              <SelectItem value="expense">Expense Report</SelectItem>
              <SelectItem value="account">Account Report</SelectItem>
              <SelectItem value="budget">Budget Report</SelectItem>
            </SelectContent>
          </Select>

          {reportType === "category" && (
            <Select
              items={{
                all: "All Categories",
                ...Object.fromEntries(categories.map((c) => [c.id, c.name])),
              }}
              value={categoryId}
              onValueChange={(v) => setCategoryId(v ?? "all")}
            >
              <SelectTrigger className="h-8 text-xs w-44">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {reportType === "account" && (
            <Select
              items={{
                all: "All Accounts",
                ...Object.fromEntries(accounts.map((a) => [a.id, a.name])),
              }}
              value={accountId}
              onValueChange={(v) => setAccountId(v ?? "all")}
            >
              <SelectTrigger className="h-8 text-xs w-44">
                <SelectValue placeholder="All Accounts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Accounts</SelectItem>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {report && (
            <span className="text-xs text-muted-foreground px-1">
              Period: <strong className="text-foreground">{report.periodLabel}</strong>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={exportCsv}
            disabled={!report}
          >
            <FileSpreadsheet className="size-3.5" />
            Export CSV
          </Button>
          <Button
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={exportPdf}
            disabled={!report}
          >
            <Download className="size-3.5" />
            Export PDF
          </Button>
        </div>
      </div>

      {loading && !report ? (
        <Skeleton className="h-64 w-full" />
      ) : report ? (
        <>
          {/* Summary */}
          <div className="rounded-lg border bg-card grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x">
            <div className="p-4 space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Income
              </p>
              <p className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatCurrency(report.summary.incomeMinor, report.currency)}
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Expenses
              </p>
              <p className="text-lg font-semibold font-mono tabular-nums">
                {formatCurrency(report.summary.expenseMinor, report.currency)}
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Net Balance
              </p>
              <p className="text-lg font-semibold font-mono tabular-nums">
                {formatCurrency(report.summary.netBalanceMinor, report.currency)}
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Entries Included
              </p>
              <p className="text-lg font-semibold font-mono tabular-nums">
                {report.transactions.length}
              </p>
            </div>
          </div>

          {/* Category Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-lg border bg-card overflow-hidden">
              <div className="px-4 py-3 border-b">
                <h2 className="text-sm font-semibold">Expense Breakdown</h2>
              </div>
              {report.expenseBreakdown.length === 0 ? (
                <p className="p-6 text-center text-xs text-muted-foreground">
                  No expenses in this report scope.
                </p>
              ) : (
                <div className="divide-y">
                  {report.expenseBreakdown.map((c) => (
                    <div
                      key={c.name}
                      className="flex items-center justify-between px-4 py-2 text-xs"
                    >
                      <span>
                        {c.name}{" "}
                        <span className="text-muted-foreground">({c.count})</span>
                      </span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatCurrency(c.amountMinor, report.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border bg-card overflow-hidden">
              <div className="px-4 py-3 border-b">
                <h2 className="text-sm font-semibold">Income Breakdown</h2>
              </div>
              {report.incomeBreakdown.length === 0 ? (
                <p className="p-6 text-center text-xs text-muted-foreground">
                  No income in this report scope.
                </p>
              ) : (
                <div className="divide-y">
                  {report.incomeBreakdown.map((c) => (
                    <div
                      key={c.name}
                      className="flex items-center justify-between px-4 py-2 text-xs"
                    >
                      <span>
                        {c.name}{" "}
                        <span className="text-muted-foreground">({c.count})</span>
                      </span>
                      <span className="font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(c.amountMinor, report.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Transaction Statement */}
          <div className="rounded-lg border bg-card overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center gap-2">
              <FileText className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold">Transaction Statement</h2>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Date</TableHead>
                    <TableHead className="text-xs">Title</TableHead>
                    <TableHead className="text-xs">Type</TableHead>
                    <TableHead className="text-xs">Category</TableHead>
                    <TableHead className="text-xs">Account</TableHead>
                    <TableHead className="text-xs text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.transactions.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-8 text-center text-xs text-muted-foreground"
                      >
                        No transactions found for this report.
                      </TableCell>
                    </TableRow>
                  ) : (
                    report.transactions.slice(0, 100).map((tx) => (
                      <TableRow key={tx.id} className="text-xs">
                        <TableCell className="font-mono tabular-nums text-muted-foreground">
                          {format(new Date(tx.date), "dd MMM yyyy")}
                        </TableCell>
                        <TableCell className="font-medium">{tx.title}</TableCell>
                        <TableCell className="capitalize">{tx.type}</TableCell>
                        <TableCell>{tx.categoryName}</TableCell>
                        <TableCell>{tx.accountName}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums font-medium">
                          {formatCurrency(tx.amountMinor, tx.currency)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
