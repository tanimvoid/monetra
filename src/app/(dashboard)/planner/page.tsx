"use client";

import { useEffect, useMemo, useState } from "react";
import { addMonths, format } from "date-fns";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  History,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  SkipForward,
  Trash2,
  Wallet,
} from "lucide-react";
import { ShareBudgetDialog } from "@/components/shared/share-budget-dialog";
import { useFinance } from "@/components/providers/finance-context";
import { PAYMENT_METHODS } from "@/lib/constants";
import { formatCurrency, fromMinorUnits } from "@/lib/currency";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import type {
  PlannedExpenseDTO,
  PlannedPriority,
  TransactionDTO,
} from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CategoryIcon } from "@/components/shared/category-icon";
import { toast } from "sonner";
import { cn } from "cn";

interface PlannerPayload {
  year: number;
  month: number;
  currency: string;
  items: PlannedExpenseDTO[];
  summary: {
    totalPlannedExpenseMinor: number;
    totalActualSpentMinor: number;
    totalRemainingToSpendMinor: number;
    totalPlannedIncomeMinor: number;
    activeLiquidBalanceMinor: number;
    projectedBalanceAfterRemainingMinor: number;
  };
  categoryBreakdown: Array<{
    name: string;
    color: string;
    plannedMinor: number;
    spentMinor: number;
    count: number;
  }>;
}

const PRIORITY_LABELS: Record<PlannedPriority, string> = {
  essential: "Essential",
  planned: "Planned",
  optional: "Optional",
};

export default function MonthlyPlannerPage() {
  const { accounts, categories, preferences, refreshTick, triggerRefresh } =
    useFinance();

  const nextMonthBase = useMemo(() => addMonths(new Date(), 1), []);
  const [planYear, setPlanYear] = useState(nextMonthBase.getFullYear());
  const [planMonth, setPlanMonth] = useState(nextMonthBase.getMonth() + 1);

  const plannerUrl = `/api/planner?year=${planYear}&month=${planMonth}`;
  const [data, setData] = useState<PlannerPayload | null>(() =>
    getCachedData<PlannerPayload>(plannerUrl)
  );
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");

  // Quick inline add state
  const [quickTitle, setQuickTitle] = useState("");
  const [quickAmount, setQuickAmount] = useState("");
  const [quickCategoryId, setQuickCategoryId] = useState("");
  const [quickPriority, setQuickPriority] = useState<PlannedPriority>("planned");
  const [quickSubmitting, setQuickSubmitting] = useState(false);

  // Full Create/Edit modal
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PlannedExpenseDTO | null>(null);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<"expense" | "income">("expense");
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [priority, setPriority] = useState<PlannedPriority>("planned");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Record Spend / Partial Pay dialog
  const [spendTarget, setSpendTarget] = useState<PlannedExpenseDTO | null>(null);
  const [spendAmount, setSpendAmount] = useState("");
  const [spendTitle, setSpendTitle] = useState("");
  const [spendAccountId, setSpendAccountId] = useState("");
  const [spendDate, setSpendDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [spendMethod, setSpendMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [spendMarkCompleted, setSpendMarkCompleted] = useState(false);
  const [spendNotes, setSpendNotes] = useState("");
  const [recordingSpend, setRecordingSpend] = useState(false);

  // Linked transactions history modal
  const [historyTarget, setHistoryTarget] = useState<{
    item: PlannedExpenseDTO;
    transactions: TransactionDTO[];
  } | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<PlannedExpenseDTO | null>(null);
  const [copying, setCopying] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === "active"),
    [accounts]
  );
  const expenseCategories = useMemo(
    () => categories.filter((c) => !c.isArchived && c.type === "expense"),
    [categories]
  );
  const formCategories = useMemo(
    () => categories.filter((c) => !c.isArchived && c.type === type),
    [categories, type]
  );

  const effectiveQuickCategoryId =
    quickCategoryId || expenseCategories[0]?.id || "";

  useEffect(() => {
    let active = true;
    fetch(plannerUrl, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: PlannerPayload | null) => {
        if (active && json) {
          setCachedData(plannerUrl, json);
          setData(json);
        }
      });
    return () => {
      active = false;
    };
  }, [plannerUrl, refreshTick]);

  const jumpOffsetMonth = (offset: number) => {
    const target = addMonths(new Date(), offset);
    setPlanYear(target.getFullYear());
    setPlanMonth(target.getMonth() + 1);
  };

  const stepMonth = (delta: -1 | 1) => {
    const target = addMonths(new Date(planYear, planMonth - 1, 1), delta);
    setPlanYear(target.getFullYear());
    setPlanMonth(target.getMonth() + 1);
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(quickAmount);
    if (!quickTitle.trim() || !numericAmount || numericAmount <= 0) {
      toast.error("Enter title and positive amount");
      return;
    }
    setQuickSubmitting(true);
    try {
      const res = await fetch("/api/planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: quickTitle.trim(),
          amount: numericAmount,
          type: "expense",
          categoryId: effectiveQuickCategoryId || null,
          accountId: activeAccounts[0]?.id ?? null,
          year: planYear,
          month: planMonth,
          priority: quickPriority,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to add planned item");
        return;
      }
      toast.success("Added to monthly plan");
      setQuickTitle("");
      setQuickAmount("");
      triggerRefresh();
    } finally {
      setQuickSubmitting(false);
    }
  };

  const openCreateModal = () => {
    setEditing(null);
    setTitle("");
    setAmount("");
    setType("expense");
    setCategoryId(expenseCategories[0]?.id ?? "");
    setAccountId(activeAccounts[0]?.id ?? "");
    setDueDay("");
    setPriority("planned");
    setNotes("");
    setDialogOpen(true);
  };

  const openEditModal = (item: PlannedExpenseDTO) => {
    setEditing(item);
    setTitle(item.title);
    setAmount(String(fromMinorUnits(item.amountMinor, item.currency)));
    setType(item.type);
    setCategoryId(item.categoryId ?? "");
    setAccountId(item.accountId ?? activeAccounts[0]?.id ?? "");
    setDueDay(item.dueDay ? String(item.dueDay) : "");
    setPriority(item.priority);
    setNotes(item.notes);
    setDialogOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!title.trim() || !numericAmount || numericAmount <= 0) {
      toast.error("Enter a valid title and positive amount");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        amount: numericAmount,
        type,
        categoryId: categoryId || null,
        accountId: accountId || null,
        year: planYear,
        month: planMonth,
        dueDay: dueDay ? Number(dueDay) : null,
        priority,
        notes: notes.trim(),
      };
      const url = editing ? `/api/planner/${editing.id}` : "/api/planner";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save planned item");
        return;
      }
      toast.success(editing ? "Plan item updated" : "Added to monthly plan");
      setDialogOpen(false);
      triggerRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPrevious = async () => {
    setCopying(true);
    try {
      const res = await fetch("/api/planner?action=copy_previous", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: planYear, month: planMonth }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Nothing found in previous month");
        return;
      }
      const json = await res.json();
      toast.success(`Copied ${json.copied} item(s) from previous month`);
      triggerRefresh();
    } finally {
      setCopying(false);
    }
  };

  const openRecordSpend = (item: PlannedExpenseDTO) => {
    const defaultMinor =
      item.remainingMinor > 0 ? item.remainingMinor : item.amountMinor;
    setSpendTarget(item);
    setSpendTitle(item.title);
    setSpendAmount(String(fromMinorUnits(defaultMinor, item.currency)));
    setSpendAccountId(item.accountId ?? activeAccounts[0]?.id ?? "");
    setSpendDate(format(new Date(), "yyyy-MM-dd"));
    setSpendMethod(PAYMENT_METHODS[0]);
    setSpendMarkCompleted(false);
    setSpendNotes("");
  };

  const handleRecordSpend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spendTarget) return;
    const numericAmount = Number(spendAmount);
    if (!numericAmount || numericAmount <= 0) {
      toast.error("Enter a positive amount spent");
      return;
    }

    setRecordingSpend(true);
    try {
      const res = await fetch(`/api/planner/${spendTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record_spend",
          title: spendTitle.trim() || spendTarget.title,
          amount: numericAmount,
          accountId: spendAccountId,
          date: spendDate,
          paymentMethod: spendMethod,
          markCompleted: spendMarkCompleted,
          notes: spendNotes.trim(),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to record spend");
        return;
      }
      toast.success(
        `Recorded ${spendTitle.trim() || spendTarget.title} in Transactions and updated plan progress`
      );
      setSpendTarget(null);
      triggerRefresh();
    } finally {
      setRecordingSpend(false);
    }
  };

  const handleToggleComplete = async (item: PlannedExpenseDTO) => {
    const res = await fetch(`/api/planner/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_complete" }),
    });
    if (res.ok) {
      toast.success(
        item.status === "converted"
          ? "Reopened planned item"
          : "Marked planned item as completed"
      );
      triggerRefresh();
    }
  };

  const handleToggleSkip = async (item: PlannedExpenseDTO) => {
    const res = await fetch(`/api/planner/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_skip" }),
    });
    if (res.ok) {
      toast.success(
        item.status === "skipped" ? "Restored to active plan" : "Marked as skipped"
      );
      triggerRefresh();
    }
  };

  const openLinkedHistory = async (item: PlannedExpenseDTO) => {
    const res = await fetch(`/api/planner/${item.id}`, { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setHistoryTarget({ item, transactions: json.transactions ?? [] });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/planner/${deleteTarget.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success("Removed from plan");
      setDeleteTarget(null);
      triggerRefresh();
    }
  };

  const currency = data?.currency ?? preferences.defaultCurrency ?? "INR";
  const summary = data?.summary;
  const periodLabel = format(new Date(planYear, planMonth - 1, 1), "MMMM yyyy");

  const filteredItems = (data?.items ?? []).filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    if (priorityFilter !== "all" && item.priority !== priorityFilter) return false;
    return true;
  });

  const now = new Date();
  const isOffset = (offset: number) => {
    const d = addMonths(now, offset);
    return d.getFullYear() === planYear && d.getMonth() + 1 === planMonth;
  };

  const overallPct =
    summary && summary.totalPlannedExpenseMinor > 0
      ? Math.round(
          (summary.totalActualSpentMinor / summary.totalPlannedExpenseMinor) * 1000
        ) / 10
      : 0;

  return (
    <div className="space-y-5">
      {/* Header & Month Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border bg-card p-0.5 text-xs">
            {[
              { offset: 0, label: "This Month" },
              { offset: 1, label: "Next Month" },
              { offset: 2, label: format(addMonths(now, 2), "MMM yyyy") },
            ].map((tab) => (
              <button
                key={tab.offset}
                type="button"
                onClick={() => jumpOffsetMonth(tab.offset)}
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  isOffset(tab.offset)
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-md border bg-card h-8">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              className="px-2 h-full border-r hover:bg-muted text-muted-foreground hover:text-foreground"
              aria-label="Previous month"
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <span className="px-3 text-xs font-medium tabular-nums min-w-[110px] text-center">
              {periodLabel}
            </span>
            <button
              type="button"
              onClick={() => stepMonth(1)}
              className="px-2 h-full border-l hover:bg-muted text-muted-foreground hover:text-foreground"
              aria-label="Next month"
            >
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => setShareOpen(true)}
          >
            <Share2 className="size-3.5" />
            Share via Link
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={handleCopyPrevious}
            disabled={copying}
          >
            {copying ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Copy className="size-3.5" />
            )}
            Copy Previous Month
          </Button>
          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={openCreateModal}>
            <Plus className="size-3.5" />
            Detailed Add
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      {summary && (
        <section className="rounded-lg border bg-card grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x">
          <div className="p-4 space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
              Total Planned ({format(new Date(planYear, planMonth - 1, 1), "MMM")})
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums">
              {formatCurrency(summary.totalPlannedExpenseMinor, currency)}
            </p>
            <span className="text-[11px] text-muted-foreground block">
              {data?.items.filter((i) => i.type === "expense" && i.status !== "skipped").length ?? 0}{" "}
              active item(s)
            </span>
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
              Actual Spent
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(summary.totalActualSpentMinor, currency)}
            </p>
            <span className="text-[11px] font-mono tabular-nums text-muted-foreground block">
              {overallPct.toFixed(1)}% of plan recorded
            </span>
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
              Remaining to Spend
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {formatCurrency(summary.totalRemainingToSpendMinor, currency)}
            </p>
            <span className="text-[11px] text-muted-foreground block">
              Unspent planned items
            </span>
          </div>

          <div className="p-4 space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
              Projected Balance
            </p>
            <p
              className={cn(
                "text-lg font-semibold font-mono tabular-nums",
                summary.projectedBalanceAfterRemainingMinor < 0
                  ? "text-destructive"
                  : "text-emerald-600 dark:text-emerald-400"
              )}
            >
              {formatCurrency(summary.projectedBalanceAfterRemainingMinor, currency, {
                showSign: true,
              })}
            </p>
            <span className="text-[11px] text-muted-foreground block">
              Current {formatCurrency(summary.activeLiquidBalanceMinor, currency)} −{" "}
              {formatCurrency(summary.totalRemainingToSpendMinor, currency)} left
            </span>
          </div>
        </section>
      )}

      {/* Fast Inline Expense Entry */}
      <form
        onSubmit={handleQuickAdd}
        className="rounded-lg border bg-card p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
      >
        <div className="sm:col-span-4 space-y-1">
          <Label className="text-[11px] text-muted-foreground">
            Quick add planned expense for {periodLabel}
          </Label>
          <Input
            placeholder="e.g. House Rent, Groceries, WiFi Bill..."
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            className="h-8 text-xs"
          />
        </div>

        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[11px] text-muted-foreground">Planned Amount</Label>
          <Input
            type="number"
            step="0.01"
            min="0.01"
            placeholder="0.00"
            value={quickAmount}
            onChange={(e) => setQuickAmount(e.target.value)}
            className="h-8 text-xs font-mono tabular-nums"
          />
        </div>

        <div className="sm:col-span-3 space-y-1">
          <Label className="text-[11px] text-muted-foreground">Category</Label>
          <Select
            items={Object.fromEntries(expenseCategories.map((c) => [c.id, c.name]))}
            value={effectiveQuickCategoryId}
            onValueChange={(v) => setQuickCategoryId(v ?? "")}
          >
            <SelectTrigger className="h-8 text-xs w-full">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              {expenseCategories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[11px] text-muted-foreground">Priority</Label>
          <Select
            items={PRIORITY_LABELS}
            value={quickPriority}
            onValueChange={(v) =>
              setQuickPriority((v as PlannedPriority) ?? "planned")
            }
          >
            <SelectTrigger className="h-8 text-xs w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="essential">Essential</SelectItem>
              <SelectItem value="planned">Planned</SelectItem>
              <SelectItem value="optional">Optional</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="sm:col-span-1">
          <Button
            type="submit"
            size="sm"
            className="h-8 w-full text-xs"
            disabled={quickSubmitting}
          >
            {quickSubmitting ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              "Add"
            )}
          </Button>
        </div>
      </form>

      {/* Main Content: Planned List + Category Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-lg border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b">
            <h2 className="text-sm font-semibold">
              Planned Items & Actual Spend — {periodLabel}
            </h2>
            <div className="flex items-center gap-2">
              <Select
                items={{
                  all: "All Status",
                  planned: "Not Spent",
                  partial: "Partially Spent",
                  converted: "Completed",
                  skipped: "Skipped",
                }}
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v ?? "all")}
              >
                <SelectTrigger className="h-7 text-xs w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="planned">Not Spent</SelectItem>
                  <SelectItem value="partial">Partially Spent</SelectItem>
                  <SelectItem value="converted">Completed</SelectItem>
                  <SelectItem value="skipped">Skipped</SelectItem>
                </SelectContent>
              </Select>

              <Select
                items={{ all: "All Priorities", ...PRIORITY_LABELS }}
                value={priorityFilter}
                onValueChange={(v) => setPriorityFilter(v ?? "all")}
              >
                <SelectTrigger className="h-7 text-xs w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Priorities</SelectItem>
                  <SelectItem value="essential">Essential</SelectItem>
                  <SelectItem value="planned">Planned</SelectItem>
                  <SelectItem value="optional">Optional</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-xs text-muted-foreground">
                No planned items for {periodLabel} yet. Write down your upcoming expenses above or copy from the previous month.
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {filteredItems.map((item) => {
                const isDone = item.status === "converted";
                const isPartial = item.status === "partial";
                const isOver = item.overageMinor > 0;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      "px-4 py-3.5 text-xs transition-colors hover:bg-muted/20 space-y-2.5",
                      item.status === "skipped" && "opacity-55"
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className="size-8 rounded-md border flex items-center justify-center shrink-0 mt-0.5"
                          style={{
                            borderColor: `${item.categoryColor}30`,
                            backgroundColor: `${item.categoryColor}12`,
                          }}
                        >
                          <CategoryIcon
                            name={item.categoryIcon}
                            className="size-4"
                            style={{ color: item.categoryColor }}
                          />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm">
                              {item.title}
                            </span>
                            <Badge
                              variant={
                                item.priority === "essential"
                                  ? "default"
                                  : "outline"
                              }
                              className="text-[10px] px-1.5 py-0"
                            >
                              {PRIORITY_LABELS[item.priority]}
                            </Badge>
                            {isDone && (
                              <Badge
                                variant="secondary"
                                className="text-[10px] px-1.5 py-0 text-emerald-600 dark:text-emerald-400"
                              >
                                Completed
                              </Badge>
                            )}
                            {isPartial && (
                              <Badge
                                variant="secondary"
                                className="text-[10px] px-1.5 py-0 text-amber-600 dark:text-amber-400"
                              >
                                Partial ({item.percentSpent.toFixed(0)}%)
                              </Badge>
                            )}
                            {item.status === "skipped" && (
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0"
                              >
                                Skipped
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {item.categoryName}
                            {item.accountName ? ` · ${item.accountName}` : ""}
                            {item.dueDay ? ` · Due day ${item.dueDay}` : ""}
                            {item.notes ? ` · ${item.notes}` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        {item.status !== "skipped" && (
                          <Button
                            size="xs"
                            variant={isDone ? "ghost" : "outline"}
                            onClick={() => openRecordSpend(item)}
                            className="gap-1 h-7"
                            title="Log an expense transaction against this plan item"
                          >
                            <Wallet className="size-3 text-emerald-600" />
                            {isDone ? "Add Extra" : "Log Spend"}
                          </Button>
                        )}

                        {item.status !== "skipped" && (
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            onClick={() => handleToggleComplete(item)}
                            title={
                              isDone
                                ? "Reopen item"
                                : "Mark completed (done spending)"
                            }
                          >
                            {isDone ? (
                              <RotateCcw className="size-3.5" />
                            ) : (
                              <CheckCircle2 className="size-3.5 text-muted-foreground" />
                            )}
                          </Button>
                        )}

                        {item.linkedTransactionIds.length > 0 && (
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            onClick={() => openLinkedHistory(item)}
                            title="View linked transactions"
                          >
                            <History className="size-3.5" />
                          </Button>
                        )}

                        {item.status !== "converted" && (
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            onClick={() => handleToggleSkip(item)}
                            title={
                              item.status === "skipped"
                                ? "Restore to plan"
                                : "Skip for this month"
                            }
                          >
                            {item.status === "skipped" ? (
                              <RotateCcw className="size-3.5" />
                            ) : (
                              <SkipForward className="size-3.5 text-muted-foreground" />
                            )}
                          </Button>
                        )}

                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => openEditModal(item)}
                          title="Edit planned amount or details"
                        >
                          <Pencil className="size-3.5" />
                        </Button>

                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => setDeleteTarget(item)}
                          title="Delete"
                        >
                          <Trash2 className="size-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    </div>

                    {/* Progress & Planned vs Spent vs Remaining row */}
                    <div className="pl-11 space-y-1.5">
                      <Progress
                        value={Math.min(100, item.percentSpent)}
                        className={cn(
                          "h-1.5",
                          isOver
                            ? "[&>div]:bg-destructive"
                            : isDone
                            ? "[&>div]:bg-emerald-600"
                            : isPartial
                            ? "[&>div]:bg-amber-500"
                            : ""
                        )}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                        <span className="text-muted-foreground">
                          Planned:{" "}
                          <strong className="text-foreground">
                            {formatCurrency(item.amountMinor, item.currency)}
                          </strong>{" "}
                          · Spent:{" "}
                          <strong
                            className={cn(
                              item.actualSpentMinor > 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-foreground"
                            )}
                          >
                            {formatCurrency(item.actualSpentMinor, item.currency)}
                          </strong>
                          {item.linkedTransactionIds.length > 0 &&
                            ` (${item.linkedTransactionIds.length} txn${
                              item.linkedTransactionIds.length === 1 ? "" : "s"
                            })`}
                        </span>

                        <span
                          className={cn(
                            "font-medium",
                            isOver
                              ? "text-destructive"
                              : isDone
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-amber-600 dark:text-amber-400"
                          )}
                        >
                          {isOver
                            ? `Over by ${formatCurrency(item.overageMinor, item.currency)}`
                            : isDone
                            ? item.actualSpentMinor < item.amountMinor
                              ? `Done (Saved ${formatCurrency(
                                  item.amountMinor - item.actualSpentMinor,
                                  item.currency
                                )})`
                              : "Fully Paid"
                            : `${formatCurrency(item.remainingMinor, item.currency)} left`}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Category Allocation Summary */}
        <div className="rounded-lg border bg-card overflow-hidden h-fit">
          <div className="px-4 py-3 border-b">
            <h2 className="text-sm font-semibold">Planned vs Spent by Category</h2>
            <p className="text-xs text-muted-foreground">
              Category progress for {periodLabel}
            </p>
          </div>
          {!data || data.categoryBreakdown.length === 0 ? (
            <p className="p-6 text-center text-xs text-muted-foreground">
              Add planned expenses to see the category breakdown.
            </p>
          ) : (
            <div className="p-4 space-y-3.5">
              {data.categoryBreakdown.map((c) => {
                const pct =
                  c.plannedMinor > 0
                    ? Math.min(100, (c.spentMinor / c.plannedMinor) * 100)
                    : 0;
                return (
                  <div key={c.name} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-medium truncate">
                        <span
                          className="size-2 rounded-full shrink-0"
                          style={{ backgroundColor: c.color }}
                        />
                        {c.name} ({c.count})
                      </span>
                      <span className="font-mono tabular-nums text-[11px] shrink-0">
                        {formatCurrency(c.spentMinor, currency)} /{" "}
                        {formatCurrency(c.plannedMinor, currency)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: c.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Detailed Add / Edit Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editing ? "Edit planned item" : `Plan item for ${periodLabel}`}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Track expected expenses or income ahead of time without affecting live balances until recorded.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveModal} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-1 rounded-md border bg-muted/40 p-1">
              {(["expense", "income"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setType(t);
                    const first = categories.find(
                      (c) => !c.isArchived && c.type === t
                    );
                    setCategoryId(first?.id ?? "");
                  }}
                  className={cn(
                    "rounded py-1 text-xs font-medium capitalize",
                    type === t
                      ? "bg-background text-foreground shadow-xs border"
                      : "text-muted-foreground"
                  )}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Title</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="House Rent"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Planned Amount</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Category</Label>
                <Select
                  items={Object.fromEntries(formCategories.map((c) => [c.id, c.name]))}
                  value={categoryId}
                  onValueChange={(v) => setCategoryId(v ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Category" />
                  </SelectTrigger>
                  <SelectContent>
                    {formCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Expected Account</Label>
                <Select
                  items={Object.fromEntries(activeAccounts.map((a) => [a.id, a.name]))}
                  value={accountId}
                  onValueChange={(v) => setAccountId(v ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Optional" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Priority</Label>
                <Select
                  items={PRIORITY_LABELS}
                  value={priority}
                  onValueChange={(v) =>
                    setPriority((v as PlannedPriority) ?? "planned")
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="essential">Essential</SelectItem>
                    <SelectItem value="planned">Planned</SelectItem>
                    <SelectItem value="optional">Optional</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Expected Day (1–31)</Label>
                <Input
                  type="number"
                  min="1"
                  max="31"
                  placeholder="Optional"
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Notes</Label>
              <Textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Reminder or details for next month..."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
                {editing ? "Save changes" : "Add to plan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Log Spend / Create Linked Transaction Modal */}
      <Dialog
        open={Boolean(spendTarget)}
        onOpenChange={() => setSpendTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          {spendTarget && (
            <form onSubmit={handleRecordSpend} className="space-y-3.5">
              <DialogHeader>
                <DialogTitle className="text-base">
                  Log Spend — {spendTarget.title}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Planned:{" "}
                  <strong className="font-mono text-foreground">
                    {formatCurrency(spendTarget.amountMinor, spendTarget.currency)}
                  </strong>{" "}
                  · Already spent:{" "}
                  <strong className="font-mono text-foreground">
                    {formatCurrency(spendTarget.actualSpentMinor, spendTarget.currency)}
                  </strong>{" "}
                  · Remaining:{" "}
                  <strong className="font-mono text-foreground">
                    {formatCurrency(spendTarget.remainingMinor, spendTarget.currency)}
                  </strong>
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label className="text-xs">Transaction Title</Label>
                  <Input
                    value={spendTitle}
                    onChange={(e) => setSpendTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Amount Spent</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={spendAmount}
                    onChange={(e) => setSpendAmount(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Account</Label>
                  <Select
                    items={Object.fromEntries(
                      activeAccounts.map((a) => [a.id, a.name])
                    )}
                    value={spendAccountId}
                    onValueChange={(v) => setSpendAccountId(v ?? "")}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {activeAccounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Date</Label>
                  <Input
                    type="date"
                    value={spendDate}
                    onChange={(e) => setSpendDate(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Method</Label>
                  <Select
                    value={spendMethod}
                    onValueChange={(v) =>
                      setSpendMethod(v ?? PAYMENT_METHODS[0])
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.map((pm) => (
                        <SelectItem key={pm} value={pm}>
                          {pm}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Notes (optional)</Label>
                <Input
                  value={spendNotes}
                  onChange={(e) => setSpendNotes(e.target.value)}
                  placeholder="e.g. Week 1 groceries, partial payment..."
                />
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer select-none pt-1">
                <Checkbox
                  checked={spendMarkCompleted}
                  onCheckedChange={(v) => setSpendMarkCompleted(Boolean(v))}
                />
                <span>
                  Mark this planned item as completed (even if spent less than planned)
                </span>
              </label>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSpendTarget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={recordingSpend}>
                  {recordingSpend && (
                    <Loader2 className="size-3.5 animate-spin mr-1.5" />
                  )}
                  Record Spend & Add Transaction
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Linked Transactions History Modal */}
      <Dialog
        open={Boolean(historyTarget)}
        onOpenChange={() => setHistoryTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          {historyTarget && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base">
                  {historyTarget.item.title} — Recorded Transactions
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Spent{" "}
                  <strong className="font-mono text-foreground">
                    {formatCurrency(
                      historyTarget.item.actualSpentMinor,
                      historyTarget.item.currency
                    )}
                  </strong>{" "}
                  out of{" "}
                  <strong className="font-mono text-foreground">
                    {formatCurrency(
                      historyTarget.item.amountMinor,
                      historyTarget.item.currency
                    )}
                  </strong>{" "}
                  planned
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-64 overflow-y-auto divide-y rounded-md border">
                {historyTarget.transactions.length === 0 ? (
                  <p className="p-6 text-center text-xs text-muted-foreground">
                    No transactions recorded for this planned item yet.
                  </p>
                ) : (
                  historyTarget.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium">{tx.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {tx.accountName} · {tx.paymentMethod} ·{" "}
                          {format(new Date(tx.date), "dd MMM yyyy")}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-medium">
                        {formatCurrency(tx.amountMinor, tx.currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setHistoryTarget(null)}
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={() => setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove &ldquo;{deleteTarget?.title}&rdquo; from plan?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This deletes the planned entry from {periodLabel}. Any already-recorded
              transactions remain untouched in your ledger.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ShareBudgetDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        year={planYear}
        month={planMonth}
        currency={currency}
      />
    </div>
  );
}
