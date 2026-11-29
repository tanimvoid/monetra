"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import { ShareBudgetDialog } from "@/components/shared/share-budget-dialog";
import { useFinance } from "@/components/providers/finance-context";
import { formatCurrency, fromMinorUnits } from "@/lib/currency";
import type { BudgetDTO } from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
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
import { toast } from "sonner";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import { cn } from "cn";

export default function BudgetsPage() {
  const { year, month, categories, preferences, refreshTick, triggerRefresh } =
    useFinance();

  const [showHistory, setShowHistory] = useState(false);
  const budgetsUrl = `/api/budgets?${showHistory ? "history=true" : `year=${year}&month=${month}`}`;
  const [budgets, setBudgets] = useState<BudgetDTO[]>(
    () => getCachedData<BudgetDTO[]>(budgetsUrl) ?? []
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [editing, setEditing] = useState<BudgetDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BudgetDTO | null>(null);

  const [name, setName] = useState("");
  const [budgetType, setBudgetType] = useState<
    "overall_monthly" | "category_monthly" | "yearly"
  >("overall_monthly");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [budgetYear, setBudgetYear] = useState(year);
  const [budgetMonth, setBudgetMonth] = useState(month);
  const [alertThreshold, setAlertThreshold] = useState(
    String(preferences.budgetAlertThreshold || 80)
  );
  const [saving, setSaving] = useState(false);

  const expenseCategories = useMemo(
    () => categories.filter((c) => !c.isArchived && c.type === "expense"),
    [categories]
  );

  useEffect(() => {
    let active = true;
    fetch(budgetsUrl, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          const list = data.budgets ?? [];
          setCachedData(budgetsUrl, list);
          setBudgets(list);
        }
      });
    return () => {
      active = false;
    };
  }, [budgetsUrl, refreshTick]);

  const openCreate = () => {
    setEditing(null);
    setName(`Monthly Budget - ${format(new Date(year, month - 1, 1), "MMM yyyy")}`);
    setBudgetType("overall_monthly");
    setCategoryId(expenseCategories[0]?.id ?? "");
    setAmount("");
    setBudgetYear(year);
    setBudgetMonth(month);
    setAlertThreshold(String(preferences.budgetAlertThreshold || 80));
    setDialogOpen(true);
  };

  const openEdit = (b: BudgetDTO) => {
    setEditing(b);
    setName(b.name);
    setBudgetType(b.budgetType);
    setCategoryId(b.categoryId ?? expenseCategories[0]?.id ?? "");
    setAmount(String(fromMinorUnits(b.amountMinor, b.currency)));
    setBudgetYear(b.year);
    setBudgetMonth(b.month ?? month);
    setAlertThreshold(String(b.alertThreshold));
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!name.trim() || !numericAmount || numericAmount <= 0) {
      toast.error("Enter a valid budget name and positive amount");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        budgetType,
        categoryId: budgetType === "category_monthly" ? categoryId : null,
        amount: numericAmount,
        year: Number(budgetYear),
        month: budgetType === "yearly" ? null : Number(budgetMonth),
        alertThreshold: Number(alertThreshold) || 80,
        isActive: true,
      };

      const url = editing ? `/api/budgets/${editing.id}` : "/api/budgets";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save budget");
        return;
      }

      toast.success(editing ? "Budget updated" : "Budget created");
      setDialogOpen(false);
      triggerRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/budgets/${deleteTarget.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success("Budget deleted");
      setDeleteTarget(null);
      triggerRefresh();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border bg-card p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className={cn(
                "rounded px-2.5 py-1 font-medium",
                !showHistory
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground"
              )}
            >
              {format(new Date(year, month - 1, 1), "MMMM yyyy")}
            </button>
            <button
              type="button"
              onClick={() => setShowHistory(true)}
              className={cn(
                "rounded px-2.5 py-1 font-medium",
                showHistory
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground"
              )}
            >
              All History
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => setShareOpen(true)}
          >
            <Share2 className="size-3.5" />
            Share via Link
          </Button>
          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={openCreate}>
            <Plus className="size-3.5" />
            New Budget
          </Button>
        </div>
      </div>

      {budgets.length === 0 ? (
        <div className="rounded-lg border bg-card p-10 text-center space-y-2">
          <p className="text-xs text-muted-foreground">
            No budgets set for {showHistory ? "any period" : format(new Date(year, month - 1, 1), "MMMM yyyy")}.
          </p>
          <Button size="sm" variant="outline" onClick={openCreate}>
            Create your first budget
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {budgets.map((b) => {
            const exceeded = b.percentUsed >= 100;
            const warning = b.percentUsed >= b.alertThreshold && !exceeded;
            const periodTag =
              b.budgetType === "yearly"
                ? `Year ${b.year}`
                : format(new Date(b.year, (b.month ?? 1) - 1, 1), "MMM yyyy");

            return (
              <div
                key={b.id}
                className="rounded-lg border bg-card p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold">{b.name}</h3>
                      <Badge variant="outline" className="text-[10px]">
                        {periodTag}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {b.budgetType === "overall_monthly"
                        ? "Overall Monthly Budget"
                        : b.budgetType === "yearly"
                        ? "Yearly Budget"
                        : `Category · ${b.categoryName ?? "General"}`}{" "}
                      · Alert at {b.alertThreshold}%
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => openEdit(b)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => setDeleteTarget(b)}
                    >
                      <Trash2 className="size-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                </div>

                <Progress
                  value={Math.min(100, b.percentUsed)}
                  className={cn(
                    "h-2",
                    exceeded
                      ? "[&>div]:bg-destructive"
                      : warning
                      ? "[&>div]:bg-amber-500"
                      : ""
                  )}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span>
                    Spent:{" "}
                    <strong>{formatCurrency(b.spentMinor, b.currency)}</strong> /{" "}
                    {formatCurrency(b.amountMinor, b.currency)}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 font-medium",
                      exceeded
                        ? "text-destructive"
                        : warning
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    {exceeded || warning ? (
                      <AlertTriangle className="size-3.5" />
                    ) : (
                      <CheckCircle2 className="size-3.5" />
                    )}
                    {b.percentUsed.toFixed(1)}% ·{" "}
                    {b.remainingMinor >= 0
                      ? `${formatCurrency(b.remainingMinor, b.currency)} left`
                      : `${formatCurrency(Math.abs(b.remainingMinor), b.currency)} over`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Budget Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editing ? "Edit budget" : "Create budget"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Track actual spending against monthly, category, or yearly limits.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs">Budget name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Food & Dining Cap"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Budget type</Label>
                <Select
                  items={{
                    overall_monthly: "Overall Monthly",
                    category_monthly: "Category Monthly",
                    yearly: "Yearly Budget",
                  }}
                  value={budgetType}
                  onValueChange={(v) =>
                    setBudgetType(
                      (v as "overall_monthly" | "category_monthly" | "yearly") ??
                        "overall_monthly"
                    )
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="overall_monthly">Overall Monthly</SelectItem>
                    <SelectItem value="category_monthly">Category Monthly</SelectItem>
                    <SelectItem value="yearly">Yearly Budget</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">
                  Limit ({preferences.defaultCurrency})
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="font-mono tabular-nums"
                  placeholder="15000"
                />
              </div>
            </div>

            {budgetType === "category_monthly" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Expense category</Label>
                <Select
                  items={Object.fromEntries(expenseCategories.map((c) => [c.id, c.name]))}
                  value={categoryId}
                  onValueChange={(v) => setCategoryId(v ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select category" />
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
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Year</Label>
                <Input
                  type="number"
                  value={budgetYear}
                  onChange={(e) => setBudgetYear(Number(e.target.value))}
                />
              </div>

              {budgetType !== "yearly" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Month</Label>
                  <Select
                    items={Object.fromEntries(
                      Array.from({ length: 12 }, (_, idx) => [
                        String(idx + 1),
                        format(new Date(2026, idx, 1), "MMM"),
                      ])
                    )}
                    value={String(budgetMonth)}
                    onValueChange={(v) => setBudgetMonth(Number(v ?? month))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                        <SelectItem key={m} value={String(m)}>
                          {format(new Date(2026, m - 1, 1), "MMM")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs">Alert at (%)</Label>
                <Input
                  type="number"
                  min="10"
                  max="100"
                  value={alertThreshold}
                  onChange={(e) => setAlertThreshold(e.target.value)}
                />
              </div>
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
                {editing ? "Save changes" : "Create budget"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={() => setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete budget &ldquo;{deleteTarget?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the budget target. Your transactions remain untouched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ShareBudgetDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        year={year}
        month={month}
        currency={preferences.defaultCurrency || "INR"}
      />
    </div>
  );
}
