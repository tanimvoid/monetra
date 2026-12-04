"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpDown,
  ArrowUpRight,
  HandCoins,
  History,
  Loader2,
  Pencil,
  Search,
  Share2,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import { ShareDebtDialog } from "@/components/shared/share-debt-dialog";
import { useFinance } from "@/components/providers/finance-context";
import { formatCurrency, fromMinorUnits } from "@/lib/currency";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import type { DebtDirection, DebtDTO } from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "cn";

interface DebtsResponse {
  debts: DebtDTO[];
  summary: {
    currency: string;
    totalReceivableMinor: number;
    totalPayableMinor: number;
    netBalanceMinor: number;
    openCount: number;
    overdueCount: number;
  };
}

type GroupingMode = "all" | "person";
type EventTypeFilter = "all" | "lent" | "borrowed" | "received" | "paid_back";
type SortField = "date" | "amount";
type SortDir = "asc" | "desc";

interface DebtTxEvent {
  id: string;
  debtId: string;
  settlementId?: string;
  personKey: string;
  personName: string;
  contact: string;
  title: string;
  direction: DebtDirection;
  eventType: "lent" | "borrowed" | "received" | "paid_back";
  amountMinor: number;
  currency: string;
  date: string;
  note: string;
}

const PAGE_SIZE = 20;

function DebtTransactionsContent() {
  const { preferences, refreshTick, triggerRefresh } = useFinance();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const cached = getCachedData<DebtsResponse>("/api/debts");
  const [debts, setDebts] = useState<DebtDTO[]>(() => cached?.debts ?? []);
  const [currency, setCurrency] = useState<string>(
    () => cached?.summary?.currency || preferences.defaultCurrency
  );
  const [loading, setLoading] = useState(!cached);

  const grouping: GroupingMode =
    searchParams.get("view") === "person" ? "person" : "all";
  const setGrouping = (mode: GroupingMode) => {
    const params = new URLSearchParams(searchParams.toString());
    if (mode === "all") params.delete("view");
    else params.set("view", mode);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const [eventFilter, setEventFilter] = useState<EventTypeFilter>("all");
  const [personFilter, setPersonFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(1);

  // Edit Debt Entry state
  const [editDebt, setEditDebt] = useState<DebtDTO | null>(null);
  const [editPersonName, setEditPersonName] = useState("");
  const [editContact, setEditContact] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingDebt, setSavingDebt] = useState(false);

  // Edit Settlement state
  const [editSettleEvent, setEditSettleEvent] = useState<DebtTxEvent | null>(null);
  const [editSettleAmount, setEditSettleAmount] = useState("");
  const [editSettleDate, setEditSettleDate] = useState("");
  const [editSettleNote, setEditSettleNote] = useState("");
  const [savingSettle, setSavingSettle] = useState(false);

  // Delete confirmation state
  const [deleteEvent, setDeleteEvent] = useState<DebtTxEvent | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [sharePerson, setSharePerson] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/debts", { cache: "no-store" })
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data: DebtsResponse = await res.json();
        if (!active) return;
        setDebts(data.debts ?? []);
        if (data.summary?.currency) setCurrency(data.summary.currency);
        setCachedData("/api/debts", data);
      })
      .catch((err) => {
        console.error("Failed to load debt transactions:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
    setPage(1);
  };

  const knownPeople = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of debts) {
      const key = d.personName.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, d.personName.trim());
      }
    }
    return Array.from(map.entries())
      .map(([key, name]) => ({ key, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [debts]);

  const allEvents = useMemo<DebtTxEvent[]>(() => {
    const events: DebtTxEvent[] = [];
    const q = search.trim().toLowerCase();

    for (const d of debts) {
      const personKey = d.personName.trim().toLowerCase() || "unknown";
      if (personFilter !== "all" && personKey !== personFilter) continue;

      const initType = d.direction === "receivable" ? "lent" : "borrowed";
      if (eventFilter === "all" || eventFilter === initType) {
        const initEvent: DebtTxEvent = {
          id: `init-${d.id}`,
          debtId: d.id,
          personKey,
          personName: d.personName,
          contact: d.contact,
          title: d.title,
          direction: d.direction,
          eventType: initType,
          amountMinor: d.amountMinor,
          currency: d.currency,
          date: d.createdAt,
          note: d.notes,
        };
        if (
          !q ||
          `${initEvent.personName} ${initEvent.title} ${initEvent.note}`
            .toLowerCase()
            .includes(q)
        ) {
          events.push(initEvent);
        }
      }

      const settleType = d.direction === "receivable" ? "received" : "paid_back";
      if (eventFilter === "all" || eventFilter === settleType) {
        for (const s of d.settlements) {
          const settleEvent: DebtTxEvent = {
            id: `settle-${d.id}-${s.id}`,
            debtId: d.id,
            settlementId: s.id,
            personKey,
            personName: d.personName,
            contact: d.contact,
            title: d.title,
            direction: d.direction,
            eventType: settleType,
            amountMinor: s.amountMinor,
            currency: d.currency,
            date: s.date,
            note: s.note,
          };
          if (
            !q ||
            `${settleEvent.personName} ${settleEvent.title} ${settleEvent.note}`
              .toLowerCase()
              .includes(q)
          ) {
            events.push(settleEvent);
          }
        }
      }
    }

    return events.sort((a, b) => {
      const cmp =
        sortField === "amount"
          ? a.amountMinor - b.amountMinor
          : new Date(a.date).getTime() - new Date(b.date).getTime();
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [debts, eventFilter, personFilter, search, sortDir, sortField]);

  const totalPages = Math.max(1, Math.ceil(allEvents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedEvents = useMemo(
    () => allEvents.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [allEvents, safePage]
  );

  const totals = useMemo(() => {
    let lentMinor = 0;
    let receivedMinor = 0;
    let borrowedMinor = 0;
    let paidBackMinor = 0;

    for (const ev of allEvents) {
      if (ev.eventType === "lent") lentMinor += ev.amountMinor;
      else if (ev.eventType === "received") receivedMinor += ev.amountMinor;
      else if (ev.eventType === "borrowed") borrowedMinor += ev.amountMinor;
      else if (ev.eventType === "paid_back") paidBackMinor += ev.amountMinor;
    }

    return { lentMinor, receivedMinor, borrowedMinor, paidBackMinor };
  }, [allEvents]);

  const byPerson = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        personName: string;
        contact: string;
        currency: string;
        lentMinor: number;
        receivedMinor: number;
        borrowedMinor: number;
        paidBackMinor: number;
        events: DebtTxEvent[];
      }
    >();

    for (const ev of allEvents) {
      let group = map.get(ev.personKey);
      if (!group) {
        group = {
          key: ev.personKey,
          personName: ev.personName,
          contact: ev.contact,
          currency: ev.currency,
          lentMinor: 0,
          receivedMinor: 0,
          borrowedMinor: 0,
          paidBackMinor: 0,
          events: [],
        };
        map.set(ev.personKey, group);
      }
      if (!group.contact && ev.contact) group.contact = ev.contact;
      if (ev.eventType === "lent") group.lentMinor += ev.amountMinor;
      else if (ev.eventType === "received") group.receivedMinor += ev.amountMinor;
      else if (ev.eventType === "borrowed") group.borrowedMinor += ev.amountMinor;
      else if (ev.eventType === "paid_back") group.paidBackMinor += ev.amountMinor;
      group.events.push(ev);
    }

    return Array.from(map.values()).sort((a, b) =>
      a.personName.localeCompare(b.personName)
    );
  }, [allEvents]);

  const getEventBadge = (type: DebtTxEvent["eventType"]) => {
    switch (type) {
      case "lent":
        return {
          label: "Lent",
          cls: "bg-amber-600/15 text-amber-700 dark:text-amber-400",
          isInflow: false,
        };
      case "borrowed":
        return {
          label: "Borrowed",
          cls: "bg-rose-600/15 text-rose-700 dark:text-rose-400",
          isInflow: true,
        };
      case "received":
        return {
          label: "Received",
          cls: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400",
          isInflow: true,
        };
      case "paid_back":
        return {
          label: "Paid Back",
          cls: "bg-blue-600/15 text-blue-700 dark:text-blue-400",
          isInflow: false,
        };
    }
  };

  const hasFilters = Boolean(
    search || eventFilter !== "all" || personFilter !== "all"
  );

  const openEditEvent = (ev: DebtTxEvent) => {
    if (ev.settlementId) {
      setEditSettleEvent(ev);
      setEditSettleAmount(String(fromMinorUnits(ev.amountMinor, ev.currency)));
      setEditSettleDate(format(new Date(ev.date), "yyyy-MM-dd"));
      setEditSettleNote(ev.note);
      return;
    }
    const debt = debts.find((d) => d.id === ev.debtId);
    if (!debt) return;
    setEditDebt(debt);
    setEditPersonName(debt.personName);
    setEditContact(debt.contact);
    setEditTitle(debt.title);
    setEditAmount(String(fromMinorUnits(debt.amountMinor, debt.currency)));
    setEditDueDate(debt.dueDate ? format(new Date(debt.dueDate), "yyyy-MM-dd") : "");
    setEditNotes(debt.notes);
  };

  const handleSaveDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDebt) return;
    const numericAmount = parseFloat(editAmount);
    if (!editPersonName.trim() || !editTitle.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Please enter person name, title, and a valid amount.");
      return;
    }

    setSavingDebt(true);
    try {
      const res = await fetch(`/api/debts/${editDebt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personName: editPersonName.trim(),
          contact: editContact.trim(),
          title: editTitle.trim(),
          amount: numericAmount,
          dueDate: editDueDate || null,
          notes: editNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Failed to update entry");
        return;
      }
      toast.success("Debt entry updated");
      setEditDebt(null);
      triggerRefresh();
    } finally {
      setSavingDebt(false);
    }
  };

  const handleSaveSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSettleEvent?.settlementId) return;
    const numericAmount = parseFloat(editSettleAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Enter a valid payment amount");
      return;
    }

    setSavingSettle(true);
    try {
      const res = await fetch(`/api/debts/${editSettleEvent.debtId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_settlement",
          settlementId: editSettleEvent.settlementId,
          amount: numericAmount,
          date: editSettleDate,
          note: editSettleNote.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Failed to update payment");
        return;
      }
      toast.success("Payment updated");
      setEditSettleEvent(null);
      triggerRefresh();
    } finally {
      setSavingSettle(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteEvent) return;
    setDeleting(true);
    try {
      if (deleteEvent.settlementId) {
        const res = await fetch(`/api/debts/${deleteEvent.debtId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "delete_settlement",
            settlementId: deleteEvent.settlementId,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(data.error ?? "Failed to delete payment");
          return;
        }
        toast.success("Payment deleted");
      } else {
        const res = await fetch(`/api/debts/${deleteEvent.debtId}`, {
          method: "DELETE",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(data.error ?? "Failed to delete debt record");
          return;
        }
        toast.success("Debt record deleted");
      }
      setDeleteEvent(null);
      triggerRefresh();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Debt &amp; Loan Transactions
            </h1>
            <Badge variant="outline" className="text-[10px]">
              Separate Ledger
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Standalone ledger of all lent, borrowed, received, and repaid entries — separate from main transactions and dashboard totals.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<Link href="/debts" />}
        >
          <ArrowLeft className="mr-1.5 size-4" />
          Back to Debts &amp; Loans
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Lent</span>
            <ArrowUpRight className="size-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold">
            {formatCurrency(totals.lentMinor, currency)}
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Received Back</span>
            <ArrowDownLeft className="size-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold text-emerald-600 dark:text-emerald-400">
            {formatCurrency(totals.receivedMinor, currency)}
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Borrowed</span>
            <ArrowDownLeft className="size-4 text-rose-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold">
            {formatCurrency(totals.borrowedMinor, currency)}
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Paid Back</span>
            <ArrowUpRight className="size-4 text-blue-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold text-blue-600 dark:text-blue-400">
            {formatCurrency(totals.paidBackMinor, currency)}
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border bg-muted/40 p-0.5">
            <Button
              size="sm"
              variant={grouping === "all" ? "default" : "ghost"}
              onClick={() => setGrouping("all")}
              className="h-7 px-2.5 text-xs"
            >
              <History className="mr-1.5 size-3.5" />
              All Together
            </Button>
            <Button
              size="sm"
              variant={grouping === "person" ? "default" : "ghost"}
              onClick={() => setGrouping("person")}
              className="h-7 px-2.5 text-xs"
            >
              <Users className="mr-1.5 size-3.5" />
              Per Person
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "lent", label: "Lent" },
                { id: "received", label: "Received" },
                { id: "borrowed", label: "Borrowed" },
                { id: "paid_back", label: "Paid Back" },
              ] as const
            ).map((f) => (
              <Button
                key={f.id}
                size="sm"
                variant={eventFilter === f.id ? "secondary" : "ghost"}
                onClick={() => {
                  setEventFilter(f.id);
                  setPage(1);
                }}
                className="h-7 px-2.5 text-xs"
              >
                {f.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={personFilter}
            onChange={(e) => {
              setPersonFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border bg-background px-2.5 text-xs outline-none"
          >
            <option value="all">All People</option>
            {knownPeople.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search person, title, note..."
              className="h-8 pl-8 text-xs"
            />
          </div>

          {hasFilters && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setSearch("");
                setEventFilter("all");
                setPersonFilter("all");
                setPage(1);
              }}
              className="gap-1 text-xs text-muted-foreground"
            >
              <X className="size-3" />
              Clear
            </Button>
          )}
        </div>
      </div>

      {/* Content */}
      {grouping === "all" ? (
        <div className="rounded-lg border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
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
                  <TableHead className="text-xs">Person</TableHead>
                  <TableHead className="text-xs">Title</TableHead>
                  <TableHead className="text-xs">Type</TableHead>
                  <TableHead className="text-xs">Notes</TableHead>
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
                  <TableHead className="w-20 text-right text-xs">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={7}>
                        <Skeleton className="h-7 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : paginatedEvents.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center">
                      <div className="space-y-2">
                        <p className="text-xs text-muted-foreground">
                          No debt transactions match your current filters.
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          nativeButton={false}
                          render={<Link href="/debts" />}
                        >
                          Go to Debts &amp; Loans
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedEvents.map((ev) => {
                    const badge = getEventBadge(ev.eventType);
                    return (
                      <TableRow key={ev.id} className="text-xs">
                        <TableCell className="whitespace-nowrap font-mono tabular-nums text-muted-foreground">
                          {format(new Date(ev.date), "dd MMM yyyy")}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="font-medium">{ev.personName}</div>
                          {ev.contact && (
                            <div className="text-[10px] text-muted-foreground">
                              {ev.contact}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[220px]">
                          <span className="font-medium truncate block">
                            {ev.title}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge className={cn("text-[10px]", badge.cls)}>
                            {badge.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-[260px] text-muted-foreground">
                          {ev.note ? (
                            <span className="line-clamp-2">{ev.note}</span>
                          ) : (
                            <span className="text-muted-foreground/50">—</span>
                          )}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right font-mono tabular-nums font-medium whitespace-nowrap",
                            badge.isInflow
                              ? "text-emerald-600 dark:text-emerald-400"
                              : ""
                          )}
                        >
                          {badge.isInflow ? "+" : "-"}
                          {formatCurrency(ev.amountMinor, ev.currency)}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7"
                              title="Edit"
                              onClick={() => openEditEvent(ev)}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7 text-destructive hover:text-destructive"
                              title="Delete"
                              onClick={() => setDeleteEvent(ev)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs text-muted-foreground">
            <span>
              Page {safePage} of {totalPages} · {allEvents.length}{" "}
              {allEvents.length === 1 ? "entry" : "entries"}
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="xs"
                variant="outline"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="rounded-lg border bg-card p-4 space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : byPerson.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card py-14 text-center">
          <HandCoins className="mb-3 size-9 text-muted-foreground/60" />
          <p className="text-sm font-medium">No debt transactions found</p>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Add a debt or record a payment in Debts &amp; Loans to see its standalone transaction history here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {byPerson.map((group) => {
            const receivableOutstanding = Math.max(
              0,
              group.lentMinor - group.receivedMinor
            );
            const payableOutstanding = Math.max(
              0,
              group.borrowedMinor - group.paidBackMinor
            );
            const netMinor = receivableOutstanding - payableOutstanding;

            return (
              <div
                key={group.key}
                className="rounded-lg border bg-card overflow-hidden"
              >
                <div className="flex flex-col gap-2 border-b bg-muted/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <User className="size-4 text-muted-foreground" />
                      <span className="text-sm font-semibold">
                        {group.personName}
                      </span>
                      {group.contact && (
                        <span className="text-xs text-muted-foreground">
                          {group.contact}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        ({group.events.length}{" "}
                        {group.events.length === 1 ? "tx" : "txs"})
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {group.lentMinor > 0 && (
                        <span>
                          Lent:{" "}
                          <strong className="font-mono text-foreground">
                            {formatCurrency(group.lentMinor, group.currency)}
                          </strong>
                        </span>
                      )}
                      {group.receivedMinor > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Received:{" "}
                          <strong className="font-mono">
                            {formatCurrency(group.receivedMinor, group.currency)}
                          </strong>
                        </span>
                      )}
                      {group.borrowedMinor > 0 && (
                        <span>
                          Borrowed:{" "}
                          <strong className="font-mono text-foreground">
                            {formatCurrency(group.borrowedMinor, group.currency)}
                          </strong>
                        </span>
                      )}
                      {group.paidBackMinor > 0 && (
                        <span className="text-blue-600 dark:text-blue-400">
                          Paid Back:{" "}
                          <strong className="font-mono">
                            {formatCurrency(group.paidBackMinor, group.currency)}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-left sm:text-right">
                      <p className="text-[11px] text-muted-foreground">
                        {netMinor > 0
                          ? "Net They Owe"
                          : netMinor < 0
                            ? "Net You Owe"
                            : "Net Balance"}
                      </p>
                      <p
                        className={cn(
                          "font-mono text-sm font-semibold",
                          netMinor > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : netMinor < 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-muted-foreground"
                        )}
                      >
                        {netMinor === 0
                          ? "Settled"
                          : formatCurrency(Math.abs(netMinor), group.currency)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => setSharePerson(group.personName)}
                      title={`Share ${group.personName}'s statement`}
                    >
                      <Share2 className="mr-1 size-3" />
                      Share
                    </Button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="text-xs">Date</TableHead>
                        <TableHead className="text-xs">Title</TableHead>
                        <TableHead className="text-xs">Type</TableHead>
                        <TableHead className="text-xs">Notes</TableHead>
                        <TableHead className="text-right text-xs">
                          Amount
                        </TableHead>
                        <TableHead className="w-20 text-right text-xs">
                          Actions
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {group.events.map((ev) => {
                        const badge = getEventBadge(ev.eventType);
                        return (
                          <TableRow key={ev.id} className="text-xs">
                            <TableCell className="whitespace-nowrap font-mono tabular-nums text-muted-foreground">
                              {format(new Date(ev.date), "dd MMM yyyy")}
                            </TableCell>
                            <TableCell className="max-w-[220px]">
                              <span className="font-medium truncate block">
                                {ev.title}
                              </span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge className={cn("text-[10px]", badge.cls)}>
                                {badge.label}
                              </Badge>
                            </TableCell>
                            <TableCell className="max-w-[280px] text-muted-foreground">
                              {ev.note ? (
                                <span className="line-clamp-2">{ev.note}</span>
                              ) : (
                                <span className="text-muted-foreground/50">
                                  —
                                </span>
                              )}
                            </TableCell>
                            <TableCell
                              className={cn(
                                "text-right font-mono tabular-nums font-medium whitespace-nowrap",
                                badge.isInflow
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : ""
                              )}
                            >
                              {badge.isInflow ? "+" : "-"}
                              {formatCurrency(ev.amountMinor, ev.currency)}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-0.5">
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="size-7"
                                  title="Edit"
                                  onClick={() => openEditEvent(ev)}
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="size-7 text-destructive hover:text-destructive"
                                  title="Delete"
                                  onClick={() => setDeleteEvent(ev)}
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Debt Entry Dialog */}
      <Dialog
        open={Boolean(editDebt)}
        onOpenChange={(open) => !open && setEditDebt(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Debt / Loan</DialogTitle>
            <DialogDescription>
              Update the details, amount, or notes for this entry.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveDebt} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tx-edit-person">Person / Party *</Label>
                <Input
                  id="tx-edit-person"
                  value={editPersonName}
                  onChange={(e) => setEditPersonName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-edit-contact">Contact (optional)</Label>
                <Input
                  id="tx-edit-contact"
                  value={editContact}
                  onChange={(e) => setEditContact(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tx-edit-title">Title / Reason *</Label>
              <Input
                id="tx-edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tx-edit-amount">Amount *</Label>
                <Input
                  id="tx-edit-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-edit-due">Due Date (optional)</Label>
                <Input
                  id="tx-edit-due"
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tx-edit-notes">Notes (optional)</Label>
              <Textarea
                id="tx-edit-notes"
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Add or edit notes..."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditDebt(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingDebt}>
                {savingDebt && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Payment / Settlement Dialog */}
      <Dialog
        open={Boolean(editSettleEvent)}
        onOpenChange={(open) => !open && setEditSettleEvent(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Payment</DialogTitle>
            <DialogDescription>
              {editSettleEvent
                ? `${editSettleEvent.personName} — ${editSettleEvent.title}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSettlement} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tx-settle-amount">Amount *</Label>
                <Input
                  id="tx-settle-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={editSettleAmount}
                  onChange={(e) => setEditSettleAmount(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-settle-date">Date *</Label>
                <Input
                  id="tx-settle-date"
                  type="date"
                  value={editSettleDate}
                  onChange={(e) => setEditSettleDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tx-settle-note">Note (optional)</Label>
              <Textarea
                id="tx-settle-note"
                rows={2}
                value={editSettleNote}
                onChange={(e) => setEditSettleNote(e.target.value)}
                placeholder="Add or edit payment note..."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditSettleEvent(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingSettle}>
                {savingSettle && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Save Payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteEvent)}
        onOpenChange={(open) => !open && setDeleteEvent(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteEvent?.settlementId
                ? "Delete payment entry?"
                : "Delete debt record?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteEvent?.settlementId
                ? `This removes the payment of ${formatCurrency(deleteEvent.amountMinor, deleteEvent.currency)} for "${deleteEvent.title}" (${deleteEvent.personName}) and updates the remaining balance.`
                : `This permanently deletes "${deleteEvent?.title}" (${deleteEvent?.personName}) along with all its payment records.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ShareDebtDialog
        key={sharePerson ?? ""}
        open={Boolean(sharePerson)}
        onOpenChange={(open) => !open && setSharePerson(null)}
        personName={sharePerson}
      />
    </div>
  );
}

export default function DebtTransactionsPage() {
  return (
    <Suspense fallback={null}>
      <DebtTransactionsContent />
    </Suspense>
  );
}
