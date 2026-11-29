"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowUpDown,
  Copy,
  Download,
  Eye,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useFinance } from "@/components/providers/finance-context";
import { PAYMENT_METHODS } from "@/lib/constants";
import { formatCurrency } from "@/lib/currency";
import type { TransactionDTO } from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryIcon } from "@/components/shared/category-icon";
import { TransactionFormDialog } from "@/components/transactions/transaction-form-dialog";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import { toast } from "sonner";
import { cn } from "cn";

function TransactionsContent() {
  const searchParams = useSearchParams();
  const {
    year,
    month,
    accounts,
    categories,
    refreshTick,
    triggerRefresh,
  } = useFinance();

  const [transactions, setTransactions] = useState<TransactionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // Filters
  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const [typeFilter, setTypeFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [scopeMode, setScopeMode] = useState<"month" | "all" | "range">("month");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sortBy, setSortBy] = useState<"date" | "amount">("date");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");

  // Selection & Modals
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionDTO | null>(null);
  const [viewingTx, setViewingTx] = useState<TransactionDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TransactionDTO | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkCatOpen, setBulkCatOpen] = useState(false);
  const [bulkCatId, setBulkCatId] = useState("");

  const buildQueryString = useCallback(
    (includePage = true) => {
      const qs = new URLSearchParams();
      if (includePage) {
        qs.set("page", String(page));
        qs.set("limit", "25");
      }
      if (search.trim()) qs.set("search", search.trim());
      if (typeFilter !== "all") qs.set("type", typeFilter);
      if (categoryFilter !== "all") qs.set("categoryId", categoryFilter);
      if (accountFilter !== "all") qs.set("accountId", accountFilter);
      if (paymentFilter !== "all") qs.set("paymentMethod", paymentFilter);
      qs.set("sortBy", sortBy);
      qs.set("sortOrder", sortOrder);

      if (scopeMode === "month") {
        qs.set("year", String(year));
        qs.set("month", String(month));
      } else if (scopeMode === "range") {
        if (startDate) qs.set("startDate", startDate);
        if (endDate) qs.set("endDate", endDate);
      }
      return qs.toString();
    },
    [
      page,
      search,
      typeFilter,
      categoryFilter,
      accountFilter,
      paymentFilter,
      sortBy,
      sortOrder,
      scopeMode,
      year,
      month,
      startDate,
      endDate,
    ]
  );

  const txQueryUrl = `/api/transactions?${buildQueryString(true)}`;

  useEffect(() => {
    let active = true;
    const cached = getCachedData<{
      transactions: TransactionDTO[];
      pagination: { totalPages: number; total: number };
    }>(txQueryUrl);
    if (cached) {
      queueMicrotask(() => {
        if (!active) return;
        setTransactions(cached.transactions ?? []);
        setTotalPages(cached.pagination?.totalPages ?? 1);
        setTotal(cached.pagination?.total ?? 0);
        setLoading(false);
      });
    }
    fetch(txQueryUrl, {
      cache: "no-store",
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load transactions");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setCachedData(txQueryUrl, data);
        setTransactions(data.transactions ?? []);
        setTotalPages(data.pagination?.totalPages ?? 1);
        setTotal(data.pagination?.total ?? 0);
        setSelectedIds([]);
      })
      .catch(() => {
        if (active) toast.error("Failed to fetch transactions");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [txQueryUrl, refreshTick]);

  const toggleSort = (col: "date" | "amount") => {
    if (sortBy === col) {
      setSortOrder((o) => (o === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortOrder("desc");
    }
    setPage(1);
  };

  const allSelected =
    transactions.length > 0 && selectedIds.length === transactions.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(transactions.map((t) => t.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDuplicate = async (tx: TransactionDTO) => {
    const res = await fetch(`/api/transactions/${tx.id}/duplicate`, {
      method: "POST",
    });
    if (!res.ok) {
      toast.error("Failed to duplicate transaction");
      return;
    }
    toast.success("Transaction duplicated");
    triggerRefresh();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/transactions/${deleteTarget.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete transaction");
      return;
    }
    toast.success("Transaction deleted and balance adjusted");
    setDeleteTarget(null);
    triggerRefresh();
  };

  const handleBulkDelete = async () => {
    const res = await fetch("/api/transactions/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", ids: selectedIds }),
    });
    if (!res.ok) {
      toast.error("Bulk delete failed");
      return;
    }
    toast.success(`Deleted ${selectedIds.length} transaction(s)`);
    setBulkDeleteOpen(false);
    setSelectedIds([]);
    triggerRefresh();
  };

  const handleBulkCategory = async () => {
    if (!bulkCatId) {
      toast.error("Select a target category");
      return;
    }
    const res = await fetch("/api/transactions/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_category",
        ids: selectedIds,
        categoryId: bulkCatId,
      }),
    });
    if (!res.ok) {
      toast.error("Bulk category update failed");
      return;
    }
    toast.success("Category updated for selected transactions");
    setBulkCatOpen(false);
    setSelectedIds([]);
    triggerRefresh();
  };

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.isArchived),
    [categories]
  );

  const typeItems = useMemo(
    () => ({
      all: "All Types",
      expense: "Expense",
      income: "Income",
      transfer: "Transfer",
      refund: "Refund",
    }),
    []
  );

  const categoryFilterItems = useMemo(
    () => ({
      all: "All Categories",
      ...Object.fromEntries(activeCategories.map((c) => [c.id, c.name])),
    }),
    [activeCategories]
  );

  const accountFilterItems = useMemo(
    () => ({
      all: "All Accounts",
      ...Object.fromEntries(accounts.map((a) => [a.id, a.name])),
    }),
    [accounts]
  );

  const paymentFilterItems = useMemo(
    () => ({
      all: "All Methods",
      ...Object.fromEntries(PAYMENT_METHODS.map((pm) => [pm, pm])),
    }),
    []
  );

  const bulkCatItems = useMemo(
    () =>
      Object.fromEntries(
        activeCategories.map((c) => [c.id, `${c.name} (${c.type})`])
      ),
    [activeCategories]
  );

  const exportCsvUrl = `/api/transactions/export?${buildQueryString(false)}`;

  return (
    <div className="space-y-4">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            {total} transaction{total === 1 ? "" : "s"} ·{" "}
            {scopeMode === "month"
              ? format(new Date(year, month - 1, 1), "MMMM yyyy")
              : scopeMode === "all"
              ? "All History"
              : "Custom Date Range"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a href={exportCsvUrl}>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
              <Download className="size-3.5" />
              Export CSV
            </Button>
          </a>
          <Button
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => {
              setEditingTx(null);
              setFormOpen(true);
            }}
          >
            <Plus className="size-3.5" />
            New Transaction
          </Button>
        </div>
      </div>

      {/* Filters bar */}
      <div className="rounded-lg border bg-card p-3 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search title, category, notes, tags..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8 h-8 text-xs"
            />
          </div>

          <Select
            items={typeItems}
            value={typeFilter}
            onValueChange={(v) => {
              setTypeFilter(v ?? "all");
              setPage(1);
            }}
          >
            <SelectTrigger className="h-8 text-xs w-full">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="expense">Expense</SelectItem>
              <SelectItem value="income">Income</SelectItem>
              <SelectItem value="transfer">Transfer</SelectItem>
              <SelectItem value="refund">Refund</SelectItem>
            </SelectContent>
          </Select>

          <Select
            items={categoryFilterItems}
            value={categoryFilter}
            onValueChange={(v) => {
              setCategoryFilter(v ?? "all");
              setPage(1);
            }}
          >
            <SelectTrigger className="h-8 text-xs w-full">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {activeCategories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            items={accountFilterItems}
            value={accountFilter}
            onValueChange={(v) => {
              setAccountFilter(v ?? "all");
              setPage(1);
            }}
          >
            <SelectTrigger className="h-8 text-xs w-full">
              <SelectValue placeholder="All accounts" />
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

          <Select
            items={paymentFilterItems}
            value={paymentFilter}
            onValueChange={(v) => {
              setPaymentFilter(v ?? "all");
              setPage(1);
            }}
          >
            <SelectTrigger className="h-8 text-xs w-full">
              <SelectValue placeholder="Payment method" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Methods</SelectItem>
              {PAYMENT_METHODS.map((pm) => (
                <SelectItem key={pm} value={pm}>
                  {pm}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border p-0.5 text-xs">
              {(
                [
                  { id: "month", label: "Selected Month" },
                  { id: "all", label: "All History" },
                  { id: "range", label: "Date Range" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setScopeMode(m.id);
                    setPage(1);
                  }}
                  className={cn(
                    "rounded px-2.5 py-1 font-medium transition-colors",
                    scopeMode === m.id
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {scopeMode === "range" && (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setPage(1);
                  }}
                  className="h-7 text-xs w-36"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setPage(1);
                  }}
                  className="h-7 text-xs w-36"
                />
              </div>
            )}
          </div>

          {(search ||
            typeFilter !== "all" ||
            categoryFilter !== "all" ||
            accountFilter !== "all" ||
            paymentFilter !== "all") && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setSearch("");
                setTypeFilter("all");
                setCategoryFilter("all");
                setAccountFilter("all");
                setPaymentFilter("all");
                setPage(1);
              }}
              className="gap-1 text-xs text-muted-foreground"
            >
              <X className="size-3" />
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {/* Bulk actions bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-xs">
          <span className="font-medium">
            {selectedIds.length} transaction{selectedIds.length === 1 ? "" : "s"} selected
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="xs"
              variant="outline"
              onClick={() => setBulkCatOpen(true)}
            >
              Change Category
            </Button>
            <Button
              size="xs"
              variant="destructive"
              onClick={() => setBulkDeleteOpen(true)}
            >
              Delete Selected
            </Button>
          </div>
        </div>
      )}

      {/* Ledger Table */}
      <div className="rounded-lg border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={toggleSelectAll}
                    aria-label="Select all"
                  />
                </TableHead>
                <TableHead>
                  <button
                    type="button"
                    onClick={() => toggleSort("date")}
                    className="inline-flex items-center gap-1 text-xs font-medium hover:text-foreground"
                  >
                    Date
                    <ArrowUpDown className="size-3" />
                  </button>
                </TableHead>
                <TableHead className="text-xs">Title</TableHead>
                <TableHead className="text-xs">Category</TableHead>
                <TableHead className="text-xs">Account</TableHead>
                <TableHead className="text-xs">Method</TableHead>
                <TableHead className="text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("amount")}
                    className="inline-flex items-center gap-1 text-xs font-medium hover:text-foreground ml-auto"
                  >
                    Amount
                    <ArrowUpDown className="size-3" />
                  </button>
                </TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>

            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={8}>
                      <Skeleton className="h-7 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : transactions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-12 text-center">
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground">
                        No transactions match your current filters.
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingTx(null);
                          setFormOpen(true);
                        }}
                      >
                        Add Transaction
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                transactions.map((tx) => (
                  <TableRow key={tx.id} className="text-xs">
                    <TableCell>
                      <Checkbox
                        checked={selectedIds.includes(tx.id)}
                        onCheckedChange={() => toggleSelectOne(tx.id)}
                        aria-label={`Select ${tx.title}`}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono tabular-nums text-muted-foreground">
                      {format(new Date(tx.date), "dd MMM yyyy")}
                    </TableCell>
                    <TableCell className="max-w-[240px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium truncate">{tx.title}</span>
                        {tx.receiptAttachment && (
                          <Badge variant="outline" className="text-[10px] px-1 py-0">
                            Receipt
                          </Badge>
                        )}
                        {tx.recurringId && (
                          <Badge variant="secondary" className="text-[10px] px-1 py-0">
                            Recurring
                          </Badge>
                        )}
                      </div>
                      {tx.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {tx.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] text-muted-foreground bg-muted px-1.5 rounded"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <CategoryIcon
                          name={tx.categoryIcon}
                          className="size-3.5 shrink-0"
                          style={{ color: tx.categoryColor }}
                        />
                        <span className="truncate max-w-[140px]">
                          {tx.categoryName}
                        </span>
                      </div>
                      {tx.subcategory && (
                        <span className="text-[10px] text-muted-foreground block">
                          {tx.subcategory}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span>{tx.accountName}</span>
                      {tx.toAccountName && (
                        <span className="text-muted-foreground">
                          {" "}
                          → {tx.toAccountName}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-nowrap">
                      {tx.paymentMethod}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono tabular-nums font-medium whitespace-nowrap",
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
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              aria-label="Actions"
                            />
                          }
                        >
                          <MoreHorizontal className="size-3.5" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setViewingTx(tx)}>
                            <Eye className="size-3.5 mr-2" />
                            View details
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              setEditingTx(tx);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="size-3.5 mr-2" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleDuplicate(tx)}>
                            <Copy className="size-3.5 mr-2" />
                            Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setDeleteTarget(tx)}
                          >
                            <Trash2 className="size-3.5 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs">
          <span className="text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              size="xs"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {/* Add/Edit Dialog */}
      <TransactionFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingTransaction={editingTx}
      />

      {/* Detail Dialog */}
      <Dialog open={Boolean(viewingTx)} onOpenChange={() => setViewingTx(null)}>
        <DialogContent className="sm:max-w-md">
          {viewingTx && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base">{viewingTx.title}</DialogTitle>
                <DialogDescription className="text-xs capitalize">
                  {viewingTx.type} · {format(new Date(viewingTx.date), "dd MMM yyyy")}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="rounded-md border p-3 flex items-center justify-between">
                  <span className="text-muted-foreground">Amount</span>
                  <span className="text-base font-mono font-semibold tabular-nums">
                    {formatCurrency(viewingTx.amountMinor, viewingTx.currency)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md border p-2.5">
                    <p className="text-[11px] text-muted-foreground">Category</p>
                    <p className="font-medium mt-0.5">
                      {viewingTx.categoryName}
                      {viewingTx.subcategory ? ` / ${viewingTx.subcategory}` : ""}
                    </p>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <p className="text-[11px] text-muted-foreground">Account</p>
                    <p className="font-medium mt-0.5">
                      {viewingTx.accountName}
                      {viewingTx.toAccountName ? ` → ${viewingTx.toAccountName}` : ""}
                    </p>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <p className="text-[11px] text-muted-foreground">Payment Method</p>
                    <p className="font-medium mt-0.5">{viewingTx.paymentMethod}</p>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <p className="text-[11px] text-muted-foreground">Recorded</p>
                    <p className="font-medium mt-0.5">
                      {format(new Date(viewingTx.createdAt), "dd MMM yyyy HH:mm")}
                    </p>
                  </div>
                </div>
                {viewingTx.description && (
                  <div className="rounded-md border p-2.5">
                    <p className="text-[11px] text-muted-foreground">Notes</p>
                    <p className="mt-1 whitespace-pre-wrap">{viewingTx.description}</p>
                  </div>
                )}
                {viewingTx.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {viewingTx.tags.map((t) => (
                      <Badge key={t} variant="secondary" className="text-[11px]">
                        #{t}
                      </Badge>
                    ))}
                  </div>
                )}
                {viewingTx.receiptAttachment && (
                  <div className="rounded-md border p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">
                        {viewingTx.receiptAttachment.name}
                      </span>
                      <a
                        href={viewingTx.receiptAttachment.dataUrl}
                        download={viewingTx.receiptAttachment.name}
                        className="text-primary underline"
                      >
                        Download
                      </a>
                    </div>
                    {viewingTx.receiptAttachment.mimeType.startsWith("image/") && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={viewingTx.receiptAttachment.dataUrl}
                        alt={viewingTx.receiptAttachment.name}
                        className="max-h-48 rounded border object-contain"
                      />
                    )}
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setViewingTx(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Bulk Category Dialog */}
      <Dialog open={bulkCatOpen} onOpenChange={setBulkCatOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Update Category</DialogTitle>
            <DialogDescription className="text-xs">
              Applies to {selectedIds.length} selected non-transfer transaction(s).
            </DialogDescription>
          </DialogHeader>
          <Select items={bulkCatItems} value={bulkCatId} onValueChange={(v) => setBulkCatId(v ?? "")}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Choose new category" />
            </SelectTrigger>
            <SelectContent>
              {activeCategories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} ({c.type})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkCatOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleBulkCategory}>Apply Category</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={() => setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove &ldquo;{deleteTarget?.title}&rdquo; from your active ledger,
              reverse its effect on the account balance, and preserve an audit record.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Delete Confirmation */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {selectedIds.length} selected transactions?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Account balances will be recalculated and audit logs will record this action.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkDelete}>
              Delete All Selected
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function TransactionsPage() {
  return (
    <Suspense
      fallback={<div className="text-xs text-muted-foreground">Loading ledger...</div>}
    >
      <TransactionsContent />
    </Suspense>
  );
}
