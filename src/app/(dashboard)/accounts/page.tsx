"use client";

import { useState } from "react";
import { format } from "date-fns";
import {
  Archive,
  Eye,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useFinance } from "@/components/providers/finance-context";
import { ACCOUNT_TYPES } from "@/lib/constants";
import { CURRENCY_LIST, formatCurrency } from "@/lib/currency";
import type { AccountType, FinancialAccountDTO } from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
import { toast } from "sonner";
import { cn } from "cn";

export default function AccountsPage() {
  const { accounts, preferences, triggerRefresh } = useFinance();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FinancialAccountDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FinancialAccountDTO | null>(null);
  const [detailAccount, setDetailAccount] = useState<{
    account: FinancialAccountDTO;
    transactions: Array<{
      id: string;
      title: string;
      amountMinor: number;
      currency: string;
      type: string;
      date: string;
      categoryName: string;
    }>;
  } | null>(null);

  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("bank");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [currency, setCurrency] = useState(preferences.defaultCurrency || "INR");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const activeAccounts = accounts.filter((a) => a.status === "active");
  const archivedAccounts = accounts.filter((a) => a.status === "archived");
  const totalNetMinor = activeAccounts.reduce(
    (s, a) => s + a.currentBalanceMinor,
    0
  );

  const openCreate = () => {
    setEditing(null);
    setName("");
    setType("bank");
    setOpeningBalance("0");
    setCurrency(preferences.defaultCurrency || "INR");
    setDescription("");
    setDialogOpen(true);
  };

  const openEdit = (acc: FinancialAccountDTO) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setCurrency(acc.currency);
    setDescription(acc.description);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Account name is required");
      return;
    }
    setSaving(true);
    try {
      const url = editing ? `/api/accounts/${editing.id}` : "/api/accounts";
      const method = editing ? "PATCH" : "POST";
      const payload = editing
        ? { name: name.trim(), type, currency, description: description.trim() }
        : {
            name: name.trim(),
            type,
            openingBalance: Number(openingBalance) || 0,
            currency,
            description: description.trim(),
          };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save account");
        return;
      }
      toast.success(editing ? "Account updated" : "Account created");
      setDialogOpen(false);
      triggerRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOrArchive = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/accounts/${deleteTarget.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to remove account");
      return;
    }
    const data = await res.json();
    toast.success(
      data.archived
        ? "Account archived (linked transactions preserved)"
        : "Account deleted"
    );
    setDeleteTarget(null);
    triggerRefresh();
  };

  const handleRestore = async (acc: FinancialAccountDTO) => {
    const res = await fetch(`/api/accounts/${acc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "active" }),
    });
    if (res.ok) {
      toast.success("Account restored");
      triggerRefresh();
    }
  };

  const openDetails = async (acc: FinancialAccountDTO) => {
    const res = await fetch(`/api/accounts/${acc.id}`, { cache: "no-store" });
    if (res.ok) {
      setDetailAccount(await res.json());
    }
  };

  const typeLabel = (t: string) =>
    ACCOUNT_TYPES.find((x) => x.value === t)?.label ?? t;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            Manage cash wallets, bank accounts, digital wallets, and credit cards.
          </p>
        </div>
        <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={openCreate}>
          <Plus className="size-3.5" />
          Add Account
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="rounded-lg border bg-card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x">
        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Combined Active Balance
          </p>
          <p className="text-lg font-semibold font-mono tabular-nums">
            {formatCurrency(totalNetMinor, preferences.defaultCurrency)}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Active Accounts
          </p>
          <p className="text-lg font-semibold font-mono tabular-nums">
            {activeAccounts.length}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Archived Accounts
          </p>
          <p className="text-lg font-semibold font-mono tabular-nums text-muted-foreground">
            {archivedAccounts.length}
          </p>
        </div>
      </div>

      {/* Active Accounts Table */}
      <div className="rounded-lg border bg-card overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center justify-between">
          <h2 className="text-sm font-semibold">Active Accounts</h2>
          <span className="text-xs text-muted-foreground">
            Transfers adjust balances without inflating income or expenses
          </span>
        </div>

        <div className="divide-y">
          {activeAccounts.map((acc) => (
            <div
              key={acc.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-muted/30 transition-colors"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">{acc.name}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {typeLabel(acc.type)}
                  </Badge>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {acc.currency}
                  </span>
                </div>
                {acc.description && (
                  <p className="text-muted-foreground truncate max-w-md">
                    {acc.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p
                    className={cn(
                      "text-sm font-mono tabular-nums font-semibold",
                      acc.currentBalanceMinor < 0 && "text-destructive"
                    )}
                  >
                    {formatCurrency(acc.currentBalanceMinor, acc.currency)}
                  </p>
                  <p className="text-[11px] text-muted-foreground font-mono tabular-nums">
                    Opening: {formatCurrency(acc.openingBalanceMinor, acc.currency)}
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => openDetails(acc)}
                    title="View account transactions"
                  >
                    <Eye className="size-3.5" />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => openEdit(acc)}
                    title="Edit account"
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => setDeleteTarget(acc)}
                    title="Archive or delete"
                  >
                    <Archive className="size-3.5 text-muted-foreground" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Archived Accounts */}
      {archivedAccounts.length > 0 && (
        <div className="rounded-lg border bg-card overflow-hidden">
          <div className="px-4 py-3 border-b">
            <h2 className="text-sm font-semibold text-muted-foreground">
              Archived Accounts
            </h2>
          </div>
          <div className="divide-y">
            {archivedAccounts.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between px-4 py-2.5 text-xs"
              >
                <div>
                  <span className="font-medium">{acc.name}</span>
                  <span className="text-muted-foreground ml-2">
                    ({typeLabel(acc.type)} · {formatCurrency(acc.currentBalanceMinor, acc.currency)})
                  </span>
                </div>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => handleRestore(acc)}
                  className="gap-1"
                >
                  <RotateCcw className="size-3" />
                  Restore
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editing ? "Edit account" : "Add financial account"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Track balances accurately across bank accounts, cash, wallets, and cards.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs">Account name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="HDFC Savings"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Account type</Label>
                <Select
                  items={Object.fromEntries(ACCOUNT_TYPES.map((t) => [t.value, t.label]))}
                  value={type}
                  onValueChange={(v) => setType((v as AccountType) ?? "bank")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACCOUNT_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Currency</Label>
                <Select
                  items={Object.fromEntries(
                    CURRENCY_LIST.map((c) => [c.code, `${c.code} (${c.symbol})`])
                  )}
                  value={currency}
                  onValueChange={(v) => setCurrency(v ?? "INR")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCY_LIST.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.code} ({c.symbol})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {!editing && (
              <div className="space-y-1.5">
                <Label className="text-xs">Opening balance</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs">Description</Label>
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional account notes or last 4 digits..."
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
                {editing ? "Save changes" : "Create account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Account Detail History */}
      <Dialog
        open={Boolean(detailAccount)}
        onOpenChange={() => setDetailAccount(null)}
      >
        <DialogContent className="sm:max-w-lg">
          {detailAccount && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base">
                  {detailAccount.account.name}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Current balance:{" "}
                  <span className="font-mono font-medium text-foreground">
                    {formatCurrency(
                      detailAccount.account.currentBalanceMinor,
                      detailAccount.account.currency
                    )}
                  </span>
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-72 overflow-y-auto divide-y rounded-md border">
                {detailAccount.transactions.length === 0 ? (
                  <p className="p-6 text-center text-xs text-muted-foreground">
                    No transactions recorded for this account yet.
                  </p>
                ) : (
                  detailAccount.transactions.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium">{t.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {t.categoryName} ·{" "}
                          {format(new Date(t.date), "dd MMM yyyy")}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-medium">
                        {formatCurrency(t.amountMinor, t.currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDetailAccount(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Archive / Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={() => setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Archive or delete &ldquo;{deleteTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              If this account has transactions, it will be archived so historical balances
              and reports remain intact. Unused accounts are permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteOrArchive}>
              Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
