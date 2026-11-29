"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Power,
  Trash2,
} from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import type {
  BudgetDTO,
  BudgetShareDTO,
  PlannedExpenseDTO,
} from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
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
import { toast } from "sonner";

interface ShareBudgetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  year: number;
  month: number;
  currency: string;
}

export function ShareBudgetDialog({
  open,
  onOpenChange,
  year,
  month,
  currency,
}: ShareBudgetDialogProps) {
  const [budgets, setBudgets] = useState<BudgetDTO[]>([]);
  const [plannedItems, setPlannedItems] = useState<PlannedExpenseDTO[]>([]);
  const [existingShares, setExistingShares] = useState<BudgetShareDTO[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [title, setTitle] = useState(
    `${format(new Date(year, month - 1, 1), "MMMM yyyy")} Budget Plan`
  );
  const [note, setNote] = useState("");
  const [selectedBudgets, setSelectedBudgets] = useState<string[]>([]);
  const [selectedPlans, setSelectedPlans] = useState<string[]>([]);
  const [showSpent, setShowSpent] = useState(true);
  const [showTotals, setShowTotals] = useState(true);
  const [showNotes, setShowNotes] = useState(false);
  const [expiryDays, setExpiryDays] = useState<string>("30");
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    queueMicrotask(() => {
      if (active) setLoadingData(true);
    });
    Promise.all([
      fetch(`/api/budgets?year=${year}&month=${month}`, { cache: "no-store" }),
      fetch(`/api/planner?year=${year}&month=${month}`, { cache: "no-store" }),
      fetch(`/api/shares?year=${year}&month=${month}`, { cache: "no-store" }),
    ])
      .then(async ([bRes, pRes, sRes]) => {
        if (!active) return;
        const bJson = bRes.ok ? await bRes.json() : { budgets: [] };
        const pJson = pRes.ok ? await pRes.json() : { items: [] };
        const sJson = sRes.ok ? await sRes.json() : { shares: [] };

        const bList: BudgetDTO[] = bJson.budgets ?? [];
        const pList: PlannedExpenseDTO[] = pJson.items ?? [];
        setBudgets(bList);
        setPlannedItems(pList);
        setExistingShares(sJson.shares ?? []);
        setTitle(`${format(new Date(year, month - 1, 1), "MMMM yyyy")} Budget Plan`);
        setSelectedBudgets(bList.map((b) => b.id));
        setSelectedPlans(pList.filter((p) => p.status !== "skipped").map((p) => p.id));
      })
      .finally(() => {
        if (active) setLoadingData(false);
      });
    return () => {
      active = false;
    };
  }, [open, year, month]);

  const toggleBudget = (id: string) => {
    setSelectedBudgets((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const togglePlan = (id: string) => {
    setSelectedPlans((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const copyShareUrl = async (token: string, id: string) => {
    const url = `${window.location.origin}/share/${token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    toast.success("Share link copied to clipboard");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Enter a title for your shared link");
      return;
    }
    if (selectedBudgets.length === 0 && selectedPlans.length === 0) {
      toast.error("Select at least one budget or planned item to share");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          note: note.trim(),
          year,
          month,
          selectedBudgetIds: selectedBudgets,
          selectedPlanIds: selectedPlans,
          options: { showSpent, showTotals, showNotes },
          expiresInDays: expiryDays === "never" ? null : Number(expiryDays),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to generate share link");
        return;
      }
      const data = await res.json();
      const created = data.share as BudgetShareDTO;
      setExistingShares((prev) => [created, ...prev]);
      await copyShareUrl(created.token, created.id);
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (share: BudgetShareDTO) => {
    const res = await fetch(`/api/shares/${share.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !share.isActive }),
    });
    if (res.ok) {
      const { isActive } = await res.json();
      setExistingShares((prev) =>
        prev.map((s) => (s.id === share.id ? { ...s, isActive } : s))
      );
      toast.success(isActive ? "Share link enabled" : "Share link revoked");
    }
  };

  const handleDeleteShare = async (id: string) => {
    const res = await fetch(`/api/shares/${id}`, { method: "DELETE" });
    if (res.ok) {
      setExistingShares((prev) => prev.filter((s) => s.id !== id));
      toast.success("Share link deleted");
    }
  };

  const periodLabel = format(new Date(year, month - 1, 1), "MMMM yyyy");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base">
            Share {periodLabel} Budget & Plan
          </DialogTitle>
          <DialogDescription className="text-xs">
            Choose exactly which budgets and planned items to include in a read-only link.
          </DialogDescription>
        </DialogHeader>

        {loadingData ? (
          <div className="py-10 flex items-center justify-center text-xs text-muted-foreground gap-2">
            <Loader2 className="size-4 animate-spin" />
            Loading items for {periodLabel}...
          </div>
        ) : (
          <div className="space-y-5">
            <form onSubmit={handleCreateShare} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <Label className="text-xs">Share Title</Label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="December Family Budget"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Link Expiry</Label>
                  <Select
                    items={{
                      "7": "7 days",
                      "30": "30 days",
                      "90": "90 days",
                      never: "Never expires",
                    }}
                    value={expiryDays}
                    onValueChange={(v) => setExpiryDays(v ?? "30")}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="7">7 days</SelectItem>
                      <SelectItem value="30">30 days</SelectItem>
                      <SelectItem value="90">90 days</SelectItem>
                      <SelectItem value="never">Never expires</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Note for recipient (optional)</Label>
                <Input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Shared monthly breakdown for our review"
                />
              </div>

              {/* Select Budgets */}
              {budgets.length > 0 && (
                <div className="rounded-md border p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">
                      Budgets ({selectedBudgets.length}/{budgets.length})
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedBudgets(budgets.map((b) => b.id))}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedBudgets([])}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1.5">
                    {budgets.map((b) => (
                      <label
                        key={b.id}
                        className="flex items-center justify-between gap-2 text-xs py-1 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Checkbox
                            checked={selectedBudgets.includes(b.id)}
                            onCheckedChange={() => toggleBudget(b.id)}
                          />
                          <span className="truncate">{b.name}</span>
                        </span>
                        <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                          {formatCurrency(b.amountMinor, b.currency)}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Select Planned Expenses */}
              {plannedItems.length > 0 && (
                <div className="rounded-md border p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">
                      Planned Monthly Items ({selectedPlans.length}/{plannedItems.length})
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPlans(plannedItems.map((p) => p.id))
                        }
                        className="text-muted-foreground hover:text-foreground"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedPlans([])}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1.5">
                    {plannedItems.map((p) => (
                      <label
                        key={p.id}
                        className="flex items-center justify-between gap-2 text-xs py-1 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Checkbox
                            checked={selectedPlans.includes(p.id)}
                            onCheckedChange={() => togglePlan(p.id)}
                          />
                          <span className="truncate">{p.title}</span>
                          <Badge variant="outline" className="text-[10px] px-1 py-0">
                            {p.categoryName}
                          </Badge>
                        </span>
                        <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                          {formatCurrency(p.amountMinor, currency)}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {budgets.length === 0 && plannedItems.length === 0 && (
                <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                  No budgets or planned items exist for {periodLabel} yet. Add at least
                  one budget or planned item first.
                </div>
              )}

              {/* Privacy Controls */}
              <div className="rounded-md border p-3 space-y-2.5 text-xs">
                <p className="font-semibold">Privacy & Visibility</p>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Show actual spent & remaining progress
                  </span>
                  <Switch checked={showSpent} onCheckedChange={setShowSpent} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Show summary total cards
                  </span>
                  <Switch checked={showTotals} onCheckedChange={setShowTotals} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Include item notes
                  </span>
                  <Switch checked={showNotes} onCheckedChange={setShowNotes} />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  disabled={
                    creating ||
                    (selectedBudgets.length === 0 && selectedPlans.length === 0)
                  }
                  className="gap-1.5"
                >
                  {creating ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Link2 className="size-3.5" />
                  )}
                  Generate & Copy Link
                </Button>
              </DialogFooter>
            </form>

            {/* Active Shared Links for this Month */}
            {existingShares.length > 0 && (
              <div className="border-t pt-4 space-y-2">
                <p className="text-xs font-semibold">
                  Shared Links for {periodLabel}
                </p>
                <div className="divide-y rounded-md border">
                  {existingShares.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium truncate">{s.title}</span>
                          <Badge
                            variant={s.isActive ? "secondary" : "outline"}
                            className="text-[10px]"
                          >
                            {s.isActive ? "Active" : "Revoked"}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {s.selectedBudgetIds.length} budget(s),{" "}
                          {s.selectedPlanIds.length} plan item(s) · {s.viewCount} view(s)
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => copyShareUrl(s.token, s.id)}
                          title="Copy link"
                        >
                          {copiedId === s.id ? (
                            <Check className="size-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                        </Button>
                        <a
                          href={`/share/${s.token}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            title="Open shared view"
                          >
                            <ExternalLink className="size-3.5" />
                          </Button>
                        </a>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => handleToggleActive(s)}
                          title={s.isActive ? "Revoke link" : "Enable link"}
                        >
                          <Power
                            className={
                              s.isActive
                                ? "size-3.5 text-emerald-600"
                                : "size-3.5 text-muted-foreground"
                            }
                          />
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => handleDeleteShare(s.id)}
                          title="Delete share link"
                        >
                          <Trash2 className="size-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
