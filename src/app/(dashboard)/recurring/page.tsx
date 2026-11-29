"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  History,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Zap,
} from "lucide-react";
import { useFinance } from "@/components/providers/finance-context";
import { PAYMENT_METHODS } from "@/lib/constants";
import { formatCurrency, fromMinorUnits } from "@/lib/currency";
import type {
  RecurrenceFrequency,
  RecurringTransactionDTO,
  TransactionDTO,
} from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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

export default function RecurringPage() {
  const { accounts, categories, preferences, refreshTick, triggerRefresh } =
    useFinance();

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === "active"),
    [accounts]
  );

  const [rules, setRules] = useState<RecurringTransactionDTO[]>(
    () => getCachedData<RecurringTransactionDTO[]>("/api/recurring") ?? []
  );
  const [processing, setProcessing] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringTransactionDTO | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<RecurringTransactionDTO | null>(null);
  const [historyRule, setHistoryRule] = useState<{
    rule: RecurringTransactionDTO;
    history: TransactionDTO[];
  } | null>(null);

  // Form state
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<"expense" | "income" | "transfer">("expense");
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[3]);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>("monthly");
  const [customIntervalDays, setCustomIntervalDays] = useState("30");
  const [startDate, setStartDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/recurring", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          const list = data.recurring ?? [];
          setCachedData("/api/recurring", list);
          setRules(list);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const filteredCategories = useMemo(() => {
    if (type === "transfer") return [];
    return categories.filter((c) => !c.isArchived && c.type === type);
  }, [categories, type]);

  const openCreate = () => {
    setEditing(null);
    setTitle("");
    setAmount("");
    setType("expense");
    setCategoryId(
      categories.find((c) => !c.isArchived && c.type === "expense")?.id ?? ""
    );
    setAccountId(activeAccounts[0]?.id ?? "");
    setToAccountId("");
    setPaymentMethod(PAYMENT_METHODS[3]);
    setFrequency("monthly");
    setCustomIntervalDays("30");
    setStartDate(format(new Date(), "yyyy-MM-dd"));
    setEndDate("");
    setDialogOpen(true);
  };

  const openEdit = (r: RecurringTransactionDTO) => {
    setEditing(r);
    setTitle(r.title);
    setAmount(String(fromMinorUnits(r.amountMinor, r.currency)));
    setType(r.type);
    setCategoryId(r.categoryId ?? "");
    setAccountId(r.accountId);
    setToAccountId(r.toAccountId ?? "");
    setPaymentMethod(r.paymentMethod);
    setFrequency(r.frequency);
    setCustomIntervalDays(String(r.customIntervalDays ?? 30));
    setStartDate(format(new Date(r.startDate), "yyyy-MM-dd"));
    setEndDate(r.endDate ? format(new Date(r.endDate), "yyyy-MM-dd") : "");
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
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
        categoryId: type === "transfer" ? null : categoryId || null,
        accountId,
        toAccountId: type === "transfer" ? toAccountId || null : null,
        paymentMethod,
        frequency,
        customIntervalDays:
          frequency === "custom" ? Number(customIntervalDays) || 30 : null,
        startDate,
        endDate: endDate || null,
        status: editing?.status ?? "active",
      };

      const url = editing ? `/api/recurring/${editing.id}` : "/api/recurring";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save recurring rule");
        return;
      }
      toast.success(editing ? "Recurring rule updated" : "Recurring rule scheduled");
      setDialogOpen(false);
      triggerRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleProcessDue = async () => {
    setProcessing(true);
    try {
      const res = await fetch("/api/recurring?action=process", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        toast.success(
          data.generatedCount > 0
            ? `Generated ${data.generatedCount} due transaction(s)`
            : "All recurring transactions are up to date"
        );
        triggerRefresh();
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleToggleStatus = async (r: RecurringTransactionDTO) => {
    const res = await fetch(`/api/recurring/${r.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_status" }),
    });
    if (res.ok) {
      toast.success(r.status === "active" ? "Paused rule" : "Resumed rule");
      triggerRefresh();
    }
  };

  const handleGenerateNow = async (r: RecurringTransactionDTO) => {
    const res = await fetch(`/api/recurring/${r.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "generate_now" }),
    });
    if (res.ok) {
      toast.success(`Recorded transaction for "${r.title}"`);
      triggerRefresh();
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/recurring/${deleteTarget.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success("Recurring rule deleted");
      setDeleteTarget(null);
      triggerRefresh();
    }
  };

  const openHistory = async (r: RecurringTransactionDTO) => {
    const res = await fetch(`/api/recurring/${r.id}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setHistoryRule({ rule: r, history: data.history ?? [] });
    }
  };

  const activeCount = rules.filter((r) => r.status === "active").length;
  const activeExpenseSum = rules
    .filter((r) => r.status === "active" && r.type === "expense")
    .reduce((s, r) => s + r.amountMinor, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Automate salaries, rent, utilities, and subscriptions without duplicate entries.
        </p>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={handleProcessDue}
            disabled={processing}
          >
            <RefreshCw className={cn("size-3.5", processing && "animate-spin")} />
            Process Due Now
          </Button>
          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={openCreate}>
            <Plus className="size-3.5" />
            New Recurring
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="rounded-lg border bg-card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x">
        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Active Schedules
          </p>
          <p className="text-lg font-semibold font-mono tabular-nums">
            {activeCount}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Scheduled Expense Total
          </p>
          <p className="text-lg font-semibold font-mono tabular-nums">
            {formatCurrency(activeExpenseSum, preferences.defaultCurrency)}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Total Rules
          </p>
          <p className="text-lg font-semibold font-mono tabular-nums">
            {rules.length}
          </p>
        </div>
      </div>

      {/* Rules List */}
      <div className="rounded-lg border bg-card overflow-hidden">
        {rules.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-xs text-muted-foreground">
              No recurring transactions scheduled yet.
            </p>
            <Button size="sm" variant="outline" onClick={openCreate}>
              Schedule rent, salary, or subscription
            </Button>
          </div>
        ) : (
          <div className="divide-y">
            {rules.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-muted/30 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm">{r.title}</span>
                    <Badge
                      variant={
                        r.status === "active"
                          ? "secondary"
                          : r.status === "paused"
                          ? "outline"
                          : "secondary"
                      }
                      className="text-[10px] capitalize"
                    >
                      {r.status}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {r.frequency === "custom"
                        ? `Every ${r.customIntervalDays}d`
                        : r.frequency}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {r.categoryName} · {r.accountName} · Next due:{" "}
                    <strong className="font-medium text-foreground">
                      {format(new Date(r.nextDueDate), "dd MMM yyyy")}
                    </strong>
                    {r.lastGeneratedAt &&
                      ` · Last run ${format(new Date(r.lastGeneratedAt), "dd MMM yyyy")}`}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "text-sm font-mono tabular-nums font-semibold",
                      r.type === "income" && "text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    {r.type === "income" ? "+" : r.type === "expense" ? "-" : ""}
                    {formatCurrency(r.amountMinor, r.currency)}
                  </span>

                  <div className="flex items-center gap-1">
                    {r.status !== "completed" && (
                      <>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => handleGenerateNow(r)}
                          title="Generate entry now"
                        >
                          <Zap className="size-3.5" />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => handleToggleStatus(r)}
                          title={r.status === "active" ? "Pause" : "Resume"}
                        >
                          {r.status === "active" ? (
                            <Pause className="size-3.5" />
                          ) : (
                            <Play className="size-3.5" />
                          )}
                        </Button>
                      </>
                    )}
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => openHistory(r)}
                      title="Generated history"
                    >
                      <History className="size-3.5" />
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => openEdit(r)}
                      title="Edit"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => setDeleteTarget(r)}
                      title="Delete"
                    >
                      <Trash2 className="size-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editing ? "Edit recurring schedule" : "New recurring schedule"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure automatic entries with duplicate protection.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="grid grid-cols-3 gap-1 rounded-md border bg-muted/40 p-1">
              {(["expense", "income", "transfer"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setType(t);
                    if (t !== "transfer") {
                      const first = categories.find(
                        (c) => !c.isArchived && c.type === t
                      );
                      setCategoryId(first?.id ?? "");
                    }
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
                  placeholder="Monthly Rent"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Amount</Label>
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
                <Label className="text-xs">Account</Label>
                <Select
                  items={Object.fromEntries(activeAccounts.map((a) => [a.id, a.name]))}
                  value={accountId}
                  onValueChange={(v) => setAccountId(v ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Account" />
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

              {type === "transfer" ? (
                <div className="space-y-1.5">
                  <Label className="text-xs">Destination Account</Label>
                  <Select
                    items={Object.fromEntries(activeAccounts.map((a) => [a.id, a.name]))}
                    value={toAccountId}
                    onValueChange={(v) => setToAccountId(v ?? "")}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="To account" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeAccounts
                        .filter((a) => a.id !== accountId)
                        .map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label className="text-xs">Category</Label>
                  <Select
                    items={Object.fromEntries(filteredCategories.map((c) => [c.id, c.name]))}
                    value={categoryId}
                    onValueChange={(v) => setCategoryId(v ?? "")}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Category" />
                    </SelectTrigger>
                    <SelectContent>
                      {filteredCategories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Frequency</Label>
                <Select
                  items={{
                    daily: "Daily",
                    weekly: "Weekly",
                    monthly: "Monthly",
                    quarterly: "Quarterly",
                    yearly: "Yearly",
                    custom: "Custom Days",
                  }}
                  value={frequency}
                  onValueChange={(v) =>
                    setFrequency((v as RecurrenceFrequency) ?? "monthly")
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">Daily</SelectItem>
                    <SelectItem value="weekly">Weekly</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="quarterly">Quarterly</SelectItem>
                    <SelectItem value="yearly">Yearly</SelectItem>
                    <SelectItem value="custom">Custom Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {frequency === "custom" ? (
                <div className="space-y-1.5">
                  <Label className="text-xs">Every (days)</Label>
                  <Input
                    type="number"
                    min="1"
                    value={customIntervalDays}
                    onChange={(e) => setCustomIntervalDays(e.target.value)}
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label className="text-xs">Payment method</Label>
                  <Select
                    value={paymentMethod}
                    onValueChange={(v) => setPaymentMethod(v ?? PAYMENT_METHODS[3])}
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
              )}

              <div className="space-y-1.5">
                <Label className="text-xs">Start date</Label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">End date (optional)</Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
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
                {editing ? "Save changes" : "Create schedule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* History Dialog */}
      <Dialog
        open={Boolean(historyRule)}
        onOpenChange={() => setHistoryRule(null)}
      >
        <DialogContent className="sm:max-w-md">
          {historyRule && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base">
                  {historyRule.rule.title} — History
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Transactions generated by this recurring schedule
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-64 overflow-y-auto divide-y rounded-md border">
                {historyRule.history.length === 0 ? (
                  <p className="p-6 text-center text-xs text-muted-foreground">
                    No generated transactions yet.
                  </p>
                ) : (
                  historyRule.history.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <span>{format(new Date(h.date), "dd MMM yyyy")}</span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatCurrency(h.amountMinor, h.currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setHistoryRule(null)}>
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
              Delete recurring schedule &ldquo;{deleteTarget?.title}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Future transactions will stop generating. Previously recorded transactions
              remain in your ledger.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
