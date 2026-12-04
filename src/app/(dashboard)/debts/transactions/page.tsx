"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpDown,
  ArrowUpRight,
  HandCoins,
  History,
  Search,
  User,
  Users,
  X,
} from "lucide-react";
import { useFinance } from "@/components/providers/finance-context";
import { formatCurrency } from "@/lib/currency";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import type { DebtDirection, DebtDTO } from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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

export default function DebtTransactionsPage() {
  const { preferences, refreshTick } = useFinance();

  const cached = getCachedData<DebtsResponse>("/api/debts");
  const [debts, setDebts] = useState<DebtDTO[]>(() => cached?.debts ?? []);
  const [currency, setCurrency] = useState<string>(
    () => cached?.summary?.currency || preferences.defaultCurrency
  );
  const [loading, setLoading] = useState(!cached);

  const [grouping, setGrouping] = useState<GroupingMode>("all");
  const [eventFilter, setEventFilter] = useState<EventTypeFilter>("all");
  const [personFilter, setPersonFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(1);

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
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={6}>
                        <Skeleton className="h-7 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : paginatedEvents.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center">
                      <div className="space-y-2">
                        <p className="text-xs text-muted-foreground">
                          No debt transactions match your current filters.
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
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

                  <div className="text-left sm:text-right shrink-0">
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
    </div>
  );
}
