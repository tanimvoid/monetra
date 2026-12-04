"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  HandCoins,
  History,
  LayoutList,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  User,
  Users,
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
import { Progress } from "@/components/ui/progress";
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
import { cn } from "cn";

interface DebtsSummary {
  currency: string;
  totalReceivableMinor: number;
  totalPayableMinor: number;
  netBalanceMinor: number;
  openCount: number;
  overdueCount: number;
}

interface DebtsResponse {
  debts: DebtDTO[];
  summary: DebtsSummary;
}

type FilterTab = "all" | "receivable" | "payable" | "settled";
type ViewMode = "person" | "list" | "transactions";
type TxGroupingMode = "all" | "person";
type TxActivityFilter = "all" | "payments" | "initial";

interface DebtTxEvent {
  id: string;
  debtId: string;
  personKey: string;
  personName: string;
  title: string;
  direction: DebtDirection;
  eventType: "lent" | "borrowed" | "received" | "paid_back";
  amountMinor: number;
  currency: string;
  date: string;
  note: string;
}

interface PersonGroup {
  key: string;
  personName: string;
  contact: string;
  currency: string;
  receivableRemainingMinor: number;
  payableRemainingMinor: number;
  netMinor: number;
  openCount: number;
  settledCount: number;
  overdueCount: number;
  items: DebtDTO[];
}

function DebtsPageContent() {
  const { preferences, refreshTick, triggerRefresh } = useFinance();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const cached = getCachedData<DebtsResponse>("/api/debts");
  const [debts, setDebts] = useState<DebtDTO[]>(() => cached?.debts ?? []);
  const [summary, setSummary] = useState<DebtsSummary>(
    () =>
      cached?.summary ?? {
        currency: preferences.defaultCurrency,
        totalReceivableMinor: 0,
        totalPayableMinor: 0,
        netBalanceMinor: 0,
        openCount: 0,
        overdueCount: 0,
      }
  );
  const [loading, setLoading] = useState(!cached);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const rawView = searchParams.get("view");
  const viewMode: ViewMode =
    rawView === "list"
      ? "list"
      : rawView === "transactions"
        ? "transactions"
        : "person";
  const setViewMode = (mode: ViewMode) => {
    const params = new URLSearchParams(searchParams.toString());
    if (mode === "person") params.delete("view");
    else params.set("view", mode);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const [txGrouping, setTxGrouping] = useState<TxGroupingMode>("all");
  const [txActivityFilter, setTxActivityFilter] = useState<TxActivityFilter>("all");
  const [txPersonFilter, setTxPersonFilter] = useState<string>("all");
  const [expandedPeople, setExpandedPeople] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");

  // Add / Edit dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<DebtDTO | null>(null);
  const [direction, setDirection] = useState<DebtDirection>("receivable");
  const [personName, setPersonName] = useState("");
  const [contact, setContact] = useState("");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Settlement dialog state
  const [settleTarget, setSettleTarget] = useState<DebtDTO | null>(null);
  const [settleAmount, setSettleAmount] = useState("");
  const [settleDate, setSettleDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [settleNote, setSettleNote] = useState("");
  const [settling, setSettling] = useState(false);

  // History & delete dialogs
  const [historyTarget, setHistoryTarget] = useState<DebtDTO | null>(null);
  const [editingSettlementId, setEditingSettlementId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DebtDTO | null>(null);
  const [sharePerson, setSharePerson] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/debts", { cache: "no-store" })
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data: DebtsResponse = await res.json();
        if (!active) return;
        setDebts(data.debts ?? []);
        if (data.summary) setSummary(data.summary);
        setCachedData("/api/debts", data);
      })
      .catch((err) => {
        console.error("Failed to load debts:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const openCreateDialog = (
    defaultDir: DebtDirection = "receivable",
    prefillPerson?: { personName: string; contact: string }
  ) => {
    setEditing(null);
    setDirection(defaultDir);
    setPersonName(prefillPerson?.personName ?? "");
    setContact(prefillPerson?.contact ?? "");
    setTitle("");
    setAmount("");
    setDueDate("");
    setNotes("");
    setDialogOpen(true);
  };

  const openEditDialog = (d: DebtDTO) => {
    setEditing(d);
    setDirection(d.direction);
    setPersonName(d.personName);
    setContact(d.contact);
    setTitle(d.title);
    setAmount(String(fromMinorUnits(d.amountMinor, d.currency)));
    setDueDate(d.dueDate ? format(new Date(d.dueDate), "yyyy-MM-dd") : "");
    setNotes(d.notes);
    setDialogOpen(true);
  };

  const openSettleDialog = (d: DebtDTO) => {
    setEditingSettlementId(null);
    setSettleTarget(d);
    const remMajor = fromMinorUnits(d.remainingMinor, d.currency);
    setSettleAmount(String(remMajor > 0 ? remMajor : fromMinorUnits(d.amountMinor, d.currency)));
    setSettleDate(format(new Date(), "yyyy-MM-dd"));
    setSettleNote("");
  };

  const openEditSettlement = (
    d: DebtDTO,
    s: DebtDTO["settlements"][number]
  ) => {
    setHistoryTarget(null);
    setEditingSettlementId(s.id);
    setSettleTarget(d);
    setSettleAmount(String(fromMinorUnits(s.amountMinor, d.currency)));
    setSettleDate(format(new Date(s.date), "yyyy-MM-dd"));
    setSettleNote(s.note);
  };

  const handleDeleteSettlement = async (debtId: string, settlementId: string) => {
    const res = await fetch(`/api/debts/${debtId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "delete_settlement",
        settlementId,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to delete payment");
      return;
    }
    toast.success("Payment deleted");
    setHistoryTarget((prev) =>
      prev
        ? { ...prev, settlements: prev.settlements.filter((s) => s.id !== settlementId) }
        : null
    );
    triggerRefresh();
  };

  const handleSaveDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!personName.trim() || !title.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Please enter person name, reason, and a valid amount.");
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        const res = await fetch(`/api/debts/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            direction,
            personName: personName.trim(),
            contact: contact.trim(),
            title: title.trim(),
            amount: numericAmount,
            dueDate: dueDate || null,
            notes: notes.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(data.error ?? "Failed to update record");
          return;
        }
        toast.success("Record updated");
      } else {
        const res = await fetch("/api/debts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            direction,
            personName: personName.trim(),
            contact: contact.trim(),
            title: title.trim(),
            amount: numericAmount,
            dueDate: dueDate || null,
            notes: notes.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(data.error ?? "Failed to create record");
          return;
        }
        toast.success(
          direction === "receivable" ? "Receivable added" : "Payable added"
        );
      }
      setDialogOpen(false);
      triggerRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleRecordSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    const numericAmount = parseFloat(settleAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Enter a valid payment amount");
      return;
    }

    setSettling(true);
    try {
      const res = await fetch(`/api/debts/${settleTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingSettlementId
            ? {
                action: "update_settlement",
                settlementId: editingSettlementId,
                amount: numericAmount,
                date: settleDate,
                note: settleNote.trim(),
              }
            : {
                action: "record_settlement",
                amount: numericAmount,
                date: settleDate,
                note: settleNote.trim(),
              }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Failed to record payment");
        return;
      }
      toast.success(
        editingSettlementId
          ? "Payment updated"
          : settleTarget.direction === "receivable"
            ? "Payment received recorded"
            : "Payment sent recorded"
      );
      setSettleTarget(null);
      setEditingSettlementId(null);
      triggerRefresh();
    } finally {
      setSettling(false);
    }
  };

  const handleQuickAction = async (
    debt: DebtDTO,
    action: "mark_settled" | "mark_forgiven" | "reopen"
  ) => {
    const res = await fetch(`/api/debts/${debt.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(
      action === "mark_settled"
        ? "Marked as settled"
        : action === "mark_forgiven"
          ? "Marked as forgiven"
          : "Reopened"
    );
    triggerRefresh();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/debts/${deleteTarget.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete record");
      return;
    }
    toast.success("Record deleted");
    setDeleteTarget(null);
    triggerRefresh();
  };

  const filteredDebts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return debts.filter((d) => {
      const isClosed = d.status === "settled" || d.status === "forgiven";
      if (filterTab === "receivable" && (d.direction !== "receivable" || isClosed)) {
        return false;
      }
      if (filterTab === "payable" && (d.direction !== "payable" || isClosed)) {
        return false;
      }
      if (filterTab === "settled" && !isClosed) {
        return false;
      }
      if (q) {
        const hay = `${d.personName} ${d.title} ${d.contact} ${d.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [debts, filterTab, search]);

  const knownPeople = useMemo(() => {
    const map = new Map<string, { personName: string; contact: string }>();
    for (const d of debts) {
      const key = d.personName.trim().toLowerCase();
      if (!key) continue;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { personName: d.personName.trim(), contact: d.contact.trim() });
      } else if (!existing.contact && d.contact.trim()) {
        existing.contact = d.contact.trim();
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.personName.localeCompare(b.personName)
    );
  }, [debts]);

  const personGroups = useMemo<PersonGroup[]>(() => {
    const groups = new Map<string, PersonGroup>();
    const now = new Date();

    for (const d of filteredDebts) {
      const key = d.personName.trim().toLowerCase() || "unknown";
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          personName: d.personName.trim() || "Unknown",
          contact: d.contact.trim(),
          currency: d.currency,
          receivableRemainingMinor: 0,
          payableRemainingMinor: 0,
          netMinor: 0,
          openCount: 0,
          settledCount: 0,
          overdueCount: 0,
          items: [],
        };
        groups.set(key, group);
      }

      if (!group.contact && d.contact.trim()) {
        group.contact = d.contact.trim();
      }

      const isClosed = d.status === "settled" || d.status === "forgiven";
      if (isClosed) {
        group.settledCount += 1;
      } else {
        group.openCount += 1;
        if (d.direction === "receivable") {
          group.receivableRemainingMinor += d.remainingMinor;
        } else {
          group.payableRemainingMinor += d.remainingMinor;
        }
        if (d.dueDate && new Date(d.dueDate) < now) {
          group.overdueCount += 1;
        }
      }
      group.netMinor = group.receivableRemainingMinor - group.payableRemainingMinor;
      group.items.push(d);
    }

    return Array.from(groups.values()).sort((a, b) => {
      if (a.openCount > 0 && b.openCount === 0) return -1;
      if (a.openCount === 0 && b.openCount > 0) return 1;
      return Math.abs(b.netMinor) - Math.abs(a.netMinor);
    });
  }, [filteredDebts]);

  const togglePersonExpanded = (key: string, defaultOpen: boolean) => {
    setExpandedPeople((prev) => ({
      ...prev,
      [key]: !(prev[key] ?? defaultOpen),
    }));
  };

  const debtTransactions = useMemo<DebtTxEvent[]>(() => {
    const events: DebtTxEvent[] = [];
    const q = search.trim().toLowerCase();

    for (const d of debts) {
      if (filterTab === "receivable" && d.direction !== "receivable") continue;
      if (filterTab === "payable" && d.direction !== "payable") continue;
      if (filterTab === "settled" && d.status !== "settled" && d.status !== "forgiven") {
        continue;
      }

      const personKey = d.personName.trim().toLowerCase() || "unknown";
      if (txPersonFilter !== "all" && personKey !== txPersonFilter) continue;

      if (txActivityFilter !== "payments") {
        const initEvent: DebtTxEvent = {
          id: `init-${d.id}`,
          debtId: d.id,
          personKey,
          personName: d.personName,
          title: d.title,
          direction: d.direction,
          eventType: d.direction === "receivable" ? "lent" : "borrowed",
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

      if (txActivityFilter !== "initial") {
        for (const s of d.settlements) {
          const settleEvent: DebtTxEvent = {
            id: `settle-${d.id}-${s.id}`,
            debtId: d.id,
            personKey,
            personName: d.personName,
            title: d.title,
            direction: d.direction,
            eventType: d.direction === "receivable" ? "received" : "paid_back",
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

    return events.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [debts, filterTab, search, txActivityFilter, txPersonFilter]);

  const debtTxByPerson = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        personName: string;
        currency: string;
        lentMinor: number;
        borrowedMinor: number;
        receivedMinor: number;
        paidBackMinor: number;
        events: DebtTxEvent[];
      }
    >();

    for (const ev of debtTransactions) {
      let group = map.get(ev.personKey);
      if (!group) {
        group = {
          key: ev.personKey,
          personName: ev.personName,
          currency: ev.currency,
          lentMinor: 0,
          borrowedMinor: 0,
          receivedMinor: 0,
          paidBackMinor: 0,
          events: [],
        };
        map.set(ev.personKey, group);
      }
      if (ev.eventType === "lent") group.lentMinor += ev.amountMinor;
      else if (ev.eventType === "borrowed") group.borrowedMinor += ev.amountMinor;
      else if (ev.eventType === "received") group.receivedMinor += ev.amountMinor;
      else if (ev.eventType === "paid_back") group.paidBackMinor += ev.amountMinor;
      group.events.push(ev);
    }

    return Array.from(map.values()).sort((a, b) =>
      a.personName.localeCompare(b.personName)
    );
  }, [debtTransactions]);

  const currency = summary.currency || preferences.defaultCurrency;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Debts &amp; Loans</h1>
          <p className="text-sm text-muted-foreground">
            Track money others owe you (receivables) and money you owe others (payables).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href="/debts/transactions" />}
          >
            <History className="mr-1.5 size-4" />
            Debt Transactions
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => openCreateDialog("payable")}
          >
            <ArrowUpRight className="mr-1.5 size-4 text-rose-600" />
            I Owe Someone
          </Button>
          <Button size="sm" onClick={() => openCreateDialog("receivable")}>
            <Plus className="mr-1.5 size-4" />
            Someone Owes Me
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>They Owe Me (Receivable)</span>
            <ArrowDownLeft className="size-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold text-emerald-600 dark:text-emerald-400">
            {formatCurrency(summary.totalReceivableMinor, currency)}
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>I Owe Them (Payable)</span>
            <ArrowUpRight className="size-4 text-rose-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-semibold text-rose-600 dark:text-rose-400">
            {formatCurrency(summary.totalPayableMinor, currency)}
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Net Position</span>
            <HandCoins className="size-4 text-muted-foreground" />
          </div>
          <p
            className={cn(
              "mt-2 font-mono text-xl font-semibold",
              summary.netBalanceMinor > 0
                ? "text-emerald-600 dark:text-emerald-400"
                : summary.netBalanceMinor < 0
                  ? "text-rose-600 dark:text-rose-400"
                  : ""
            )}
          >
            {formatCurrency(summary.netBalanceMinor, currency, { showSign: true })}
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Active Records</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-xl font-semibold">{summary.openCount}</span>
            {summary.overdueCount > 0 && (
              <Badge variant="destructive" className="text-[10px]">
                {summary.overdueCount} overdue
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "receivable", label: "They Owe Me" },
              { id: "payable", label: "I Owe Them" },
              { id: "settled", label: "Settled / Closed" },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.id}
              size="sm"
              variant={filterTab === tab.id ? "default" : "outline"}
              onClick={() => setFilterTab(tab.id)}
              className="h-8 text-xs"
            >
              {tab.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md border bg-card p-0.5">
            <Button
              size="sm"
              variant={viewMode === "person" ? "default" : "ghost"}
              onClick={() => setViewMode("person")}
              className="h-7 px-2.5 text-xs"
            >
              <Users className="mr-1.5 size-3.5" />
              By Person
            </Button>
            <Button
              size="sm"
              variant={viewMode === "list" ? "default" : "ghost"}
              onClick={() => setViewMode("list")}
              className="h-7 px-2.5 text-xs"
            >
              <LayoutList className="mr-1.5 size-3.5" />
              All Entries
            </Button>
            <Button
              size="sm"
              variant={viewMode === "transactions" ? "default" : "ghost"}
              onClick={() => setViewMode("transactions")}
              className="h-7 px-2.5 text-xs"
            >
              <History className="mr-1.5 size-3.5" />
              Debt Transactions
            </Button>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search person or reason..."
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Debts List */}
      {loading ? (
        <div className="flex items-center justify-center rounded-lg border bg-card py-16 text-sm text-muted-foreground">
          <Loader2 className="mr-2 size-4 animate-spin" />
          Loading debts &amp; loans...
        </div>
      ) : filteredDebts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card py-14 text-center">
          <HandCoins className="mb-3 size-9 text-muted-foreground/60" />
          <p className="text-sm font-medium">No matching debt or loan records</p>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Keep track of money you lent to friends or clients, or money you borrowed and need to repay.
          </p>
          <div className="mt-4 flex gap-2">
            <Button size="sm" variant="outline" onClick={() => openCreateDialog("payable")}>
              Add Payable
            </Button>
            <Button size="sm" onClick={() => openCreateDialog("receivable")}>
              Add Receivable
            </Button>
          </div>
        </div>
      ) : viewMode === "person" ? (
        <div className="space-y-3">
          {personGroups.map((group) => {
            const defaultOpen = group.openCount > 0;
            const isExpanded = expandedPeople[group.key] ?? defaultOpen;

            return (
              <div key={group.key} className="rounded-lg border bg-card">
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    onClick={() => togglePersonExpanded(group.key, defaultOpen)}
                    className="flex items-start gap-3 text-left"
                  >
                    <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                      <User className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">{group.personName}</span>
                        {group.contact && (
                          <span className="text-xs text-muted-foreground">
                            {group.contact}
                          </span>
                        )}
                        {group.overdueCount > 0 && (
                          <Badge variant="destructive" className="text-[10px]">
                            {group.overdueCount} overdue
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {group.receivableRemainingMinor > 0 && (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Owes you {formatCurrency(group.receivableRemainingMinor, group.currency)}
                          </span>
                        )}
                        {group.payableRemainingMinor > 0 && (
                          <span className="text-rose-600 dark:text-rose-400">
                            You owe {formatCurrency(group.payableRemainingMinor, group.currency)}
                          </span>
                        )}
                        <span>
                          {group.openCount} active · {group.settledCount} closed
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="text-[11px] text-muted-foreground">
                        {group.netMinor > 0
                          ? "Net They Owe You"
                          : group.netMinor < 0
                            ? "Net You Owe Them"
                            : "Net Balance"}
                      </p>
                      <p
                        className={cn(
                          "font-mono text-base font-semibold",
                          group.netMinor > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : group.netMinor < 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-muted-foreground"
                        )}
                      >
                        {group.netMinor === 0
                          ? "Settled"
                          : formatCurrency(Math.abs(group.netMinor), group.currency)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() =>
                          openCreateDialog("receivable", {
                            personName: group.personName,
                            contact: group.contact,
                          })
                        }
                      >
                        <Plus className="mr-1 size-3 text-emerald-600" />
                        Lent
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() =>
                          openCreateDialog("payable", {
                            personName: group.personName,
                            contact: group.contact,
                          })
                        }
                      >
                        <Plus className="mr-1 size-3 text-rose-600" />
                        Borrowed
                      </Button>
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
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        onClick={() => togglePersonExpanded(group.key, defaultOpen)}
                        title={isExpanded ? "Collapse" : "Expand"}
                      >
                        {isExpanded ? (
                          <ChevronDown className="size-4" />
                        ) : (
                          <ChevronRight className="size-4" />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="divide-y border-t bg-muted/20">
                    {group.items.map((debt) => {
                      const isReceivable = debt.direction === "receivable";
                      const isClosed = debt.status === "settled" || debt.status === "forgiven";
                      const isOverdue =
                        !isClosed &&
                        Boolean(debt.dueDate) &&
                        new Date(debt.dueDate!) < new Date();

                      return (
                        <div
                          key={debt.id}
                          className={cn(
                            "flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
                            isClosed && "opacity-70"
                          )}
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge
                                variant={isReceivable ? "default" : "secondary"}
                                className={cn(
                                  "text-[10px]",
                                  isReceivable
                                    ? "bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/20 dark:text-emerald-400"
                                    : "bg-rose-600/15 text-rose-700 hover:bg-rose-600/20 dark:text-rose-400"
                                )}
                              >
                                {isReceivable ? "They Owe Me" : "I Owe Them"}
                              </Badge>
                              <span className="text-sm font-medium">{debt.title}</span>
                              {debt.status === "partial" && (
                                <Badge variant="outline" className="text-[10px]">
                                  Partial
                                </Badge>
                              )}
                              {debt.status === "settled" && (
                                <Badge variant="outline" className="text-[10px]">
                                  Settled
                                </Badge>
                              )}
                              {debt.status === "forgiven" && (
                                <Badge variant="outline" className="text-[10px]">
                                  Forgiven
                                </Badge>
                              )}
                              {isOverdue && (
                                <Badge variant="destructive" className="text-[10px]">
                                  Overdue
                                </Badge>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                              <span>
                                Remaining:{" "}
                                <strong className="font-mono text-foreground">
                                  {formatCurrency(debt.remainingMinor, debt.currency)}
                                </strong>{" "}
                                / {formatCurrency(debt.amountMinor, debt.currency)}
                              </span>
                              {debt.settledMinor > 0 && (
                                <span>
                                  {isReceivable ? "Received" : "Paid"}:{" "}
                                  {formatCurrency(debt.settledMinor, debt.currency)} ({debt.percentSettled}%)
                                </span>
                              )}
                              {debt.dueDate && (
                                <span className={cn(isOverdue && "font-medium text-destructive")}>
                                  Due {format(new Date(debt.dueDate), "dd MMM yyyy")}
                                </span>
                              )}
                            </div>

                            {debt.notes && (
                              <p className="text-xs text-muted-foreground">{debt.notes}</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {!isClosed ? (
                              <>
                                <Button
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => openSettleDialog(debt)}
                                >
                                  {isReceivable ? "Receive" : "Pay"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() => handleQuickAction(debt, "mark_settled")}
                                >
                                  <CheckCircle2 className="mr-1 size-3" />
                                  Settle
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => handleQuickAction(debt, "reopen")}
                              >
                                <RotateCcw className="mr-1 size-3" />
                                Reopen
                              </Button>
                            )}

                            {debt.settlements.length > 0 && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-7"
                                title="Settlement history"
                                onClick={() => setHistoryTarget(debt)}
                              >
                                <History className="size-3.5" />
                              </Button>
                            )}
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7"
                              title="Edit"
                              onClick={() => openEditDialog(debt)}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7 text-destructive hover:text-destructive"
                              title="Delete"
                              onClick={() => setDeleteTarget(debt)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === "transactions" ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-md border bg-muted/40 p-0.5">
                <Button
                  size="sm"
                  variant={txGrouping === "all" ? "default" : "ghost"}
                  onClick={() => setTxGrouping("all")}
                  className="h-7 px-2.5 text-xs"
                >
                  All Together
                </Button>
                <Button
                  size="sm"
                  variant={txGrouping === "person" ? "default" : "ghost"}
                  onClick={() => setTxGrouping("person")}
                  className="h-7 px-2.5 text-xs"
                >
                  Per Person
                </Button>
              </div>

              <div className="flex items-center rounded-md border bg-muted/40 p-0.5">
                {(
                  [
                    { id: "all", label: "All Activity" },
                    { id: "payments", label: "Payments Only" },
                    { id: "initial", label: "Lent / Borrowed" },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.id}
                    size="sm"
                    variant={txActivityFilter === item.id ? "secondary" : "ghost"}
                    onClick={() => setTxActivityFilter(item.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={txPersonFilter}
                onChange={(e) => setTxPersonFilter(e.target.value)}
                className="h-8 rounded-md border bg-background px-2.5 text-xs outline-none"
              >
                <option value="all">All People</option>
                {knownPeople.map((p) => (
                  <option
                    key={p.personName}
                    value={p.personName.trim().toLowerCase()}
                  >
                    {p.personName}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted-foreground">
                {debtTransactions.length} {debtTransactions.length === 1 ? "event" : "events"}
              </span>
            </div>
          </div>

          {debtTransactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card py-14 text-center">
              <History className="mb-3 size-9 text-muted-foreground/60" />
              <p className="text-sm font-medium">No debt transactions yet</p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                All lent, borrowed, received, and repaid activity appears here separately from your main transactions.
              </p>
            </div>
          ) : txGrouping === "all" ? (
            <div className="divide-y rounded-lg border bg-card">
              {debtTransactions.map((ev) => {
                const badgeMeta =
                  ev.eventType === "lent"
                    ? {
                        label: "Lent",
                        cls: "bg-amber-600/15 text-amber-700 dark:text-amber-400",
                      }
                    : ev.eventType === "borrowed"
                      ? {
                          label: "Borrowed",
                          cls: "bg-rose-600/15 text-rose-700 dark:text-rose-400",
                        }
                      : ev.eventType === "received"
                        ? {
                            label: "Received",
                            cls: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400",
                          }
                        : {
                            label: "Paid Back",
                            cls: "bg-blue-600/15 text-blue-700 dark:text-blue-400",
                          };

                return (
                  <div
                    key={ev.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className={cn("text-[10px]", badgeMeta.cls)}>
                          {badgeMeta.label}
                        </Badge>
                        <span className="text-sm font-medium">{ev.personName}</span>
                        <span className="text-xs text-muted-foreground">
                          · {ev.title}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                        <span>{format(new Date(ev.date), "dd MMM yyyy")}</span>
                        {ev.note && <span className="truncate">{ev.note}</span>}
                      </div>
                    </div>
                    <div className="font-mono text-sm font-semibold shrink-0">
                      {formatCurrency(ev.amountMinor, ev.currency)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {debtTxByPerson.map((group) => (
                <div key={group.key} className="rounded-lg border bg-card">
                  <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                      <User className="size-4 text-muted-foreground" />
                      <span className="text-sm font-semibold">{group.personName}</span>
                      <span className="text-xs text-muted-foreground">
                        ({group.events.length} {group.events.length === 1 ? "event" : "events"})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      {group.lentMinor > 0 && (
                        <span>
                          Lent:{" "}
                          <strong className="font-mono">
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
                          <strong className="font-mono">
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
                  <div className="divide-y">
                    {group.events.map((ev) => {
                      const badgeMeta =
                        ev.eventType === "lent"
                          ? {
                              label: "Lent",
                              cls: "bg-amber-600/15 text-amber-700 dark:text-amber-400",
                            }
                          : ev.eventType === "borrowed"
                            ? {
                                label: "Borrowed",
                                cls: "bg-rose-600/15 text-rose-700 dark:text-rose-400",
                              }
                            : ev.eventType === "received"
                              ? {
                                  label: "Received",
                                  cls: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400",
                                }
                              : {
                                  label: "Paid Back",
                                  cls: "bg-blue-600/15 text-blue-700 dark:text-blue-400",
                                };

                      return (
                        <div
                          key={ev.id}
                          className="flex flex-col gap-1.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge className={cn("text-[10px]", badgeMeta.cls)}>
                                {badgeMeta.label}
                              </Badge>
                              <span className="text-xs font-medium">{ev.title}</span>
                              <span className="text-[11px] text-muted-foreground">
                                {format(new Date(ev.date), "dd MMM yyyy")}
                              </span>
                            </div>
                            {ev.note && (
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {ev.note}
                              </p>
                            )}
                          </div>
                          <span className="font-mono text-xs font-semibold shrink-0">
                            {formatCurrency(ev.amountMinor, ev.currency)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredDebts.map((debt) => {
            const isReceivable = debt.direction === "receivable";
            const isClosed = debt.status === "settled" || debt.status === "forgiven";
            const isOverdue =
              !isClosed &&
              Boolean(debt.dueDate) &&
              new Date(debt.dueDate!) < new Date();

            return (
              <div
                key={debt.id}
                className={cn(
                  "flex flex-col justify-between rounded-lg border bg-card p-4 transition-colors",
                  isClosed && "opacity-75"
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={isReceivable ? "default" : "secondary"}
                          className={cn(
                            "text-[10px]",
                            isReceivable
                              ? "bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/20 dark:text-emerald-400"
                              : "bg-rose-600/15 text-rose-700 hover:bg-rose-600/20 dark:text-rose-400"
                          )}
                        >
                          {isReceivable ? "They Owe Me" : "I Owe Them"}
                        </Badge>
                        {debt.status === "settled" && (
                          <Badge variant="outline" className="text-[10px]">
                            Settled
                          </Badge>
                        )}
                        {debt.status === "forgiven" && (
                          <Badge variant="outline" className="text-[10px]">
                            Forgiven
                          </Badge>
                        )}
                        {debt.status === "partial" && (
                          <Badge variant="outline" className="text-[10px]">
                            Partial
                          </Badge>
                        )}
                        {isOverdue && (
                          <Badge variant="destructive" className="text-[10px]">
                            Overdue
                          </Badge>
                        )}
                      </div>

                      <h3 className="mt-2 truncate text-sm font-semibold">
                        {debt.title}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1 font-medium text-foreground/90">
                          <User className="size-3" />
                          {debt.personName}
                        </span>
                        {debt.contact && <span>{debt.contact}</span>}
                        {debt.dueDate && (
                          <span className={cn(isOverdue && "font-medium text-destructive")}>
                            Due {format(new Date(debt.dueDate), "dd MMM yyyy")}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="font-mono text-base font-semibold">
                        {formatCurrency(debt.remainingMinor, debt.currency)}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        of {formatCurrency(debt.amountMinor, debt.currency)}
                      </p>
                    </div>
                  </div>

                  {/* Progress */}
                  <div className="mt-3 space-y-1">
                    <Progress value={debt.percentSettled} className="h-1.5" />
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>
                        {isReceivable ? "Received" : "Paid"}:{" "}
                        {formatCurrency(debt.settledMinor, debt.currency)}
                      </span>
                      <span>{debt.percentSettled}%</span>
                    </div>
                  </div>

                  {debt.notes && (
                    <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
                      {debt.notes}
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <div className="flex items-center gap-1.5">
                    {!isClosed ? (
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => openSettleDialog(debt)}
                      >
                        {isReceivable ? "Receive Payment" : "Pay Back"}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => handleQuickAction(debt, "reopen")}
                      >
                        <RotateCcw className="mr-1 size-3" />
                        Reopen
                      </Button>
                    )}

                    {!isClosed && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => handleQuickAction(debt, "mark_settled")}
                      >
                        <CheckCircle2 className="mr-1 size-3" />
                        Mark Settled
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {debt.settlements.length > 0 && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title="Settlement history"
                        onClick={() => setHistoryTarget(debt)}
                      >
                        <History className="size-3.5" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      title="Edit"
                      onClick={() => openEditDialog(debt)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 text-destructive hover:text-destructive"
                      title="Delete"
                      onClick={() => setDeleteTarget(debt)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Debt Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit Debt / Loan" : "Add Debt / Loan"}
            </DialogTitle>
            <DialogDescription>
              Track money someone owes you or money you owe someone.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveDebt} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={direction === "receivable" ? "default" : "outline"}
                className="h-9 text-xs"
                onClick={() => setDirection("receivable")}
              >
                <ArrowDownLeft className="mr-1.5 size-3.5" />
                They Owe Me
              </Button>
              <Button
                type="button"
                variant={direction === "payable" ? "default" : "outline"}
                className="h-9 text-xs"
                onClick={() => setDirection("payable")}
              >
                <ArrowUpRight className="mr-1.5 size-3.5" />
                I Owe Them
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="debt-person">Person / Party *</Label>
                <Input
                  id="debt-person"
                  list="debt-people-list"
                  value={personName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPersonName(val);
                    const match = knownPeople.find(
                      (p) => p.personName.toLowerCase() === val.trim().toLowerCase()
                    );
                    if (match && !contact && match.contact) {
                      setContact(match.contact);
                    }
                  }}
                  placeholder="e.g. Rahim, Client X"
                  required
                />
                <datalist id="debt-people-list">
                  {knownPeople.map((p) => (
                    <option key={p.personName} value={p.personName} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="debt-contact">Contact (optional)</Label>
                <Input
                  id="debt-contact"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Phone or email"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="debt-title">Title / Reason *</Label>
              <Input
                id="debt-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Dinner split, Short-term loan"
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="debt-amount">Amount *</Label>
                <Input
                  id="debt-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="debt-due">Due Date (optional)</Label>
                <Input
                  id="debt-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="debt-notes">Notes (optional)</Label>
              <Textarea
                id="debt-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any extra context..."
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
                {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                {editing ? "Save Changes" : "Save Record"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Settlement / Payment Dialog */}
      <Dialog
        open={Boolean(settleTarget)}
        onOpenChange={(open) => !open && setSettleTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingSettlementId
                ? "Edit Payment"
                : settleTarget?.direction === "receivable"
                  ? "Receive Payment"
                  : "Record Repayment"}
            </DialogTitle>
            <DialogDescription>
              {settleTarget
                ? `${settleTarget.personName} — ${settleTarget.title} (Remaining: ${formatCurrency(settleTarget.remainingMinor, settleTarget.currency)})`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRecordSettlement} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="settle-amount">Amount *</Label>
                <Input
                  id="settle-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="settle-date">Date *</Label>
                <Input
                  id="settle-date"
                  type="date"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settle-note">Note (optional)</Label>
              <Input
                id="settle-note"
                value={settleNote}
                onChange={(e) => setSettleNote(e.target.value)}
                placeholder="e.g. Partial transfer via UPI"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSettleTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={settling}>
                {settling && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Confirm Payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Settlement History Dialog */}
      <Dialog
        open={Boolean(historyTarget)}
        onOpenChange={(open) => !open && setHistoryTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Payment History</DialogTitle>
            <DialogDescription>
              {historyTarget
                ? `${historyTarget.title} (${historyTarget.personName})`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {historyTarget?.settlements.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-md border p-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {format(new Date(s.date), "dd MMM yyyy")}
                  </p>
                  {s.note && (
                    <p className="text-muted-foreground break-words">{s.note}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="mr-1 font-mono font-semibold">
                    {formatCurrency(s.amountMinor, historyTarget.currency)}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    title="Edit payment"
                    onClick={() => openEditSettlement(historyTarget, s)}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7 text-destructive hover:text-destructive"
                    title="Delete payment"
                    onClick={() => handleDeleteSettlement(historyTarget.id, s.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete debt record?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{deleteTarget?.title}&rdquo; ({deleteTarget?.personName}) from your Debts &amp; Loans records.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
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

export default function DebtsPage() {
  return (
    <Suspense fallback={null}>
      <DebtsPageContent />
    </Suspense>
  );
}
