"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFinance } from "@/components/providers/finance-context";
import { PAYMENT_METHODS } from "@/lib/constants";
import { fromMinorUnits, getCurrencyConfig } from "@/lib/currency";
import type {
  PlannedExpenseDTO,
  ReceiptAttachmentDTO,
  TransactionDTO,
  TransactionType,
} from "@/types/finance";
import { Loader2, Paperclip, X } from "lucide-react";
import { toast } from "sonner";

const formSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  amount: z.string().refine((v) => !isNaN(Number(v)) && Number(v) > 0, {
    message: "Enter a positive amount",
  }),
  type: z.enum(["expense", "income", "transfer", "refund"]),
  categoryId: z.string().optional(),
  subcategory: z.string().optional(),
  accountId: z.string().min(1, "Select an account"),
  toAccountId: z.string().optional(),
  date: z.string().min(1, "Date is required"),
  paymentMethod: z.string().min(1),
  description: z.string().max(1000).optional(),
  tagsInput: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

interface TransactionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTransaction?: TransactionDTO | null;
  onSaved?: () => void;
}

export function TransactionFormDialog({
  open,
  onOpenChange,
  editingTransaction,
  onSaved,
}: TransactionFormDialogProps) {
  const { accounts, categories, triggerRefresh } = useFinance();
  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === "active"),
    [accounts]
  );

  const [receipt, setReceipt] = useState<ReceiptAttachmentDTO | null>(null);
  const [plannedOptions, setPlannedOptions] = useState<PlannedExpenseDTO[]>([]);
  const [plannedExpenseId, setPlannedExpenseId] = useState<string>("__none__");

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      amount: "",
      type: "expense",
      categoryId: "",
      subcategory: "",
      accountId: "",
      toAccountId: "",
      date: format(new Date(), "yyyy-MM-dd"),
      paymentMethod: PAYMENT_METHODS[0],
      description: "",
      tagsInput: "",
    },
  });

  const txType = watch("type");
  const selectedCategoryId = watch("categoryId");
  const selectedAccountId = watch("accountId");
  const txDateStr = watch("date");

  useEffect(() => {
    if (!open || editingTransaction || txType === "transfer" || !txDateStr) return;
    const d = new Date(txDateStr);
    if (isNaN(d.getTime())) return;
    let active = true;
    fetch(`/api/planner?year=${d.getFullYear()}&month=${d.getMonth() + 1}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.items) return;
        const list = (json.items as PlannedExpenseDTO[]).filter(
          (p) => p.status === "planned" || p.status === "partial"
        );
        setPlannedOptions(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, editingTransaction, txType, txDateStr]);

  const filteredCategories = useMemo(() => {
    if (txType === "transfer") return [];
    const targetType = txType === "income" ? "income" : "expense";
    return categories.filter((c) => !c.isArchived && c.type === targetType);
  }, [categories, txType]);

  const selectedCategory = useMemo(
    () => filteredCategories.find((c) => c.id === selectedCategoryId) ?? null,
    [filteredCategories, selectedCategoryId]
  );

  const selectedAccount = useMemo(
    () => activeAccounts.find((a) => a.id === selectedAccountId) ?? activeAccounts[0],
    [activeAccounts, selectedAccountId]
  );

  const accountItems = useMemo(
    () =>
      Object.fromEntries(
        activeAccounts.map((acc) => [acc.id, `${acc.name} (${acc.currency})`])
      ),
    [activeAccounts]
  );

  const categoryItems = useMemo(
    () => Object.fromEntries(filteredCategories.map((cat) => [cat.id, cat.name])),
    [filteredCategories]
  );

  const subcategoryItems = useMemo(
    () => ({
      __none__: "None",
      ...Object.fromEntries(
        (selectedCategory?.subcategories ?? []).map((sub) => [sub, sub])
      ),
    }),
    [selectedCategory]
  );

  useEffect(() => {
    if (!open) return;
    if (editingTransaction) {
      reset({
        title: editingTransaction.title,
        amount: String(
          fromMinorUnits(editingTransaction.amountMinor, editingTransaction.currency)
        ),
        type: editingTransaction.type,
        categoryId: editingTransaction.categoryId ?? "",
        subcategory: editingTransaction.subcategory ?? "",
        accountId: editingTransaction.accountId,
        toAccountId: editingTransaction.toAccountId ?? "",
        date: format(new Date(editingTransaction.date), "yyyy-MM-dd"),
        paymentMethod: editingTransaction.paymentMethod || PAYMENT_METHODS[0],
        description: editingTransaction.description ?? "",
        tagsInput: editingTransaction.tags.join(", "),
      });
      setReceipt(editingTransaction.receiptAttachment ?? null);
      setPlannedExpenseId(editingTransaction.plannedExpenseId ?? "__none__");
    } else {
      const defaultAcc = activeAccounts[0]?.id ?? "";
      const defaultExpCat =
        categories.find((c) => !c.isArchived && c.type === "expense")?.id ?? "";
      reset({
        title: "",
        amount: "",
        type: "expense",
        categoryId: defaultExpCat,
        subcategory: "",
        accountId: defaultAcc,
        toAccountId: "",
        date: format(new Date(), "yyyy-MM-dd"),
        paymentMethod: PAYMENT_METHODS[0],
        description: "",
        tagsInput: "",
      });
      setReceipt(null);
      setPlannedExpenseId("__none__");
    }
  }, [open, editingTransaction, activeAccounts, categories, reset]);

  const handleTypeChange = (nextType: TransactionType) => {
    setValue("type", nextType);
    if (nextType === "transfer") {
      setValue("categoryId", "");
      setValue("subcategory", "");
      const secondAcc = activeAccounts.find((a) => a.id !== selectedAccountId);
      if (secondAcc) setValue("toAccountId", secondAcc.id);
    } else {
      const targetCatType = nextType === "income" ? "income" : "expense";
      const firstMatch = categories.find(
        (c) => !c.isArchived && c.type === targetCatType
      );
      setValue("categoryId", firstMatch?.id ?? "");
      setValue("subcategory", "");
      setValue("toAccountId", "");
    }
  };

  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Receipt file must be under 2 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setReceipt({
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
          dataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const onSubmit = async (values: FormValues) => {
    if (values.type !== "transfer" && !values.categoryId) {
      toast.error("Please select a category");
      return;
    }
    if (values.type === "transfer" && (!values.toAccountId || values.toAccountId === values.accountId)) {
      toast.error("Select a different destination account for transfer");
      return;
    }

    const tags = (values.tagsInput ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);

    const payload = {
      title: values.title,
      amount: Number(values.amount),
      type: values.type,
      categoryId: values.type === "transfer" ? null : values.categoryId || null,
      subcategory: values.subcategory ?? "",
      accountId: values.accountId,
      toAccountId: values.type === "transfer" ? values.toAccountId || null : null,
      date: values.date,
      paymentMethod: values.paymentMethod,
      description: values.description ?? "",
      tags,
      receiptAttachment: receipt,
      plannedExpenseId:
        !editingTransaction &&
        values.type !== "transfer" &&
        plannedExpenseId !== "__none__"
          ? plannedExpenseId
          : null,
    };

    const url = editingTransaction
      ? `/api/transactions/${editingTransaction.id}`
      : "/api/transactions";
    const method = editingTransaction ? "PATCH" : "POST";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error(err.error || "Failed to save transaction");
      return;
    }

    toast.success(
      editingTransaction ? "Transaction updated" : "Transaction recorded"
    );
    triggerRefresh();
    onSaved?.();
    onOpenChange(false);
  };

  const currencySymbol = getCurrencyConfig(selectedAccount?.currency).symbol;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            {editingTransaction ? "Edit transaction" : "Record transaction"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            All amounts persist directly in MongoDB and update account balances atomically.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Type Selector */}
          <div className="grid grid-cols-4 gap-1 rounded-md border bg-muted/40 p-1">
            {(["expense", "income", "transfer", "refund"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTypeChange(t)}
                className={`rounded px-2 py-1.5 text-xs font-medium capitalize transition-colors ${
                  txType === t
                    ? "bg-background text-foreground shadow-xs border"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="tx-title" className="text-xs">
                Title
              </Label>
              <Input
                id="tx-title"
                placeholder={
                  txType === "transfer"
                    ? "Savings transfer"
                    : txType === "income"
                    ? "Monthly salary"
                    : "Groceries at BigBasket"
                }
                {...register("title")}
              />
              {errors.title && (
                <p className="text-xs text-destructive">{errors.title.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tx-amount" className="text-xs">
                Amount ({currencySymbol})
              </Label>
              <Input
                id="tx-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                className="font-mono tabular-nums"
                {...register("amount")}
              />
              {errors.amount && (
                <p className="text-xs text-destructive">{errors.amount.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">
                {txType === "transfer" ? "From account" : "Account"}
              </Label>
              <Select
                items={accountItems}
                value={selectedAccountId}
                onValueChange={(v) => setValue("accountId", v ?? "")}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select account" />
                </SelectTrigger>
                <SelectContent>
                  {activeAccounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.name} ({acc.currency})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.accountId && (
                <p className="text-xs text-destructive">{errors.accountId.message}</p>
              )}
            </div>

            {txType === "transfer" ? (
              <div className="space-y-1.5">
                <Label className="text-xs">To account</Label>
                <Select
                  items={accountItems}
                  value={watch("toAccountId") || ""}
                  onValueChange={(v) => setValue("toAccountId", v ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Destination account" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeAccounts
                      .filter((a) => a.id !== selectedAccountId)
                      .map((acc) => (
                        <SelectItem key={acc.id} value={acc.id}>
                          {acc.name} ({acc.currency})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs">Category</Label>
                <Select
                  items={categoryItems}
                  value={selectedCategoryId || ""}
                  onValueChange={(v) => {
                    setValue("categoryId", v ?? "");
                    setValue("subcategory", "");
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredCategories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        <span className="flex items-center gap-2">
                          <span
                            className="size-2 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          {cat.name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {txType !== "transfer" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Subcategory</Label>
                <Select
                  items={subcategoryItems}
                  value={watch("subcategory") || "__none__"}
                  onValueChange={(v) =>
                    setValue("subcategory", v === "__none__" ? "" : v ?? "")
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Optional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    {(selectedCategory?.subcategories ?? []).map((sub) => (
                      <SelectItem key={sub} value={sub}>
                        {sub}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="tx-date" className="text-xs">
                Date
              </Label>
              <Input id="tx-date" type="date" {...register("date")} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Payment method</Label>
              <Select
                value={watch("paymentMethod")}
                onValueChange={(v) => setValue("paymentMethod", v ?? PAYMENT_METHODS[0])}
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

          {!editingTransaction &&
            txType !== "transfer" &&
            plannedOptions.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Link to Monthly Plan (tracks spent vs remaining)
                </Label>
                <Select
                  items={{
                    __none__: "Do not link to a plan item",
                    ...Object.fromEntries(
                      plannedOptions.map((p) => [
                        p.id,
                        `${p.title} (${fromMinorUnits(p.remainingMinor, p.currency)} left)`,
                      ])
                    ),
                  }}
                  value={plannedExpenseId}
                  onValueChange={(v) => setPlannedExpenseId(v ?? "__none__")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">
                      Do not link to a plan item
                    </SelectItem>
                    {plannedOptions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.title} ({fromMinorUnits(p.remainingMinor, p.currency)} left)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

          <div className="space-y-1.5">
            <Label htmlFor="tx-tags" className="text-xs">
              Tags (comma separated)
            </Label>
            <Input
              id="tx-tags"
              placeholder="monthly, essentials, reimbursable"
              {...register("tagsInput")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-notes" className="text-xs">
              Notes
            </Label>
            <Textarea
              id="tx-notes"
              rows={2}
              placeholder="Optional description or reference ID..."
              {...register("description")}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Receipt attachment (Image or PDF, max 2 MB)</Label>
            {receipt ? (
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-xs">
                <span className="truncate font-medium">{receipt.name}</span>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  className="text-muted-foreground hover:text-destructive ml-2"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : (
              <label className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/30 cursor-pointer transition-colors">
                <Paperclip className="size-3.5" />
                <span>Attach receipt file</span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleReceiptChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
              {editingTransaction ? "Save changes" : "Save transaction"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
