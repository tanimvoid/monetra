"use client";

import { useEffect, useState } from "react";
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
import { CATEGORY_COLORS, CATEGORY_ICON_NAMES } from "@/lib/constants";
import { formatCurrency } from "@/lib/currency";
import type { CategoryDTO } from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { getCachedData, setCachedData } from "@/lib/client-cache";
import { toast } from "sonner";
import { cn } from "cn";

export default function CategoriesPage() {
  const { categories: ctxCategories, preferences, triggerRefresh, refreshTick } =
    useFinance();
  const catStatsUrl = "/api/categories?includeArchived=true&withStats=true";
  const [cats, setCats] = useState<CategoryDTO[]>(
    () => getCachedData<CategoryDTO[]>(catStatsUrl) ?? ctxCategories
  );
  const [typeTab, setTypeTab] = useState<"expense" | "income">("expense");
  const [showArchived, setShowArchived] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryDTO | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<CategoryDTO | null>(null);
  const [historyData, setHistoryData] = useState<{
    category: CategoryDTO;
    totalMinor: number;
    transactions: Array<{
      id: string;
      title: string;
      amountMinor: number;
      currency: string;
      subcategory: string;
      date: string;
    }>;
  } | null>(null);

  const [name, setName] = useState("");
  const [type, setType] = useState<"expense" | "income">("expense");
  const [color, setColor] = useState<string>(CATEGORY_COLORS[0]);
  const [icon, setIcon] = useState<string>(CATEGORY_ICON_NAMES[0]);
  const [subInput, setSubInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(catStatsUrl, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          const list = data.categories ?? [];
          setCachedData(catStatsUrl, list);
          setCats(list);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const filtered = cats.filter(
    (c) => c.type === typeTab && (showArchived ? c.isArchived : !c.isArchived)
  );

  const openCreate = () => {
    setEditing(null);
    setName("");
    setType(typeTab);
    setColor(CATEGORY_COLORS[0]);
    setIcon(CATEGORY_ICON_NAMES[0]);
    setSubInput("");
    setFormOpen(true);
  };

  const openEdit = (cat: CategoryDTO) => {
    setEditing(cat);
    setName(cat.name);
    setType(cat.type);
    setColor(cat.color);
    setIcon(cat.icon);
    setSubInput(cat.subcategories.join(", "));
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Category name is required");
      return;
    }
    const subcategories = subInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      const url = editing ? `/api/categories/${editing.id}` : "/api/categories";
      const method = editing ? "PATCH" : "POST";
      const payload = editing
        ? { name: name.trim(), color, icon, subcategories }
        : { name: name.trim(), type, color, icon, subcategories };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save category");
        return;
      }
      toast.success(editing ? "Category updated" : "Category created");
      setFormOpen(false);
      triggerRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    const res = await fetch(`/api/categories/${archiveTarget.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success(
        `Archived "${archiveTarget.name}". Historical transactions remain intact.`
      );
      setArchiveTarget(null);
      triggerRefresh();
    }
  };

  const handleRestore = async (cat: CategoryDTO) => {
    const res = await fetch(`/api/categories/${cat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: false }),
    });
    if (res.ok) {
      toast.success(`Restored "${cat.name}"`);
      triggerRefresh();
    }
  };

  const openHistory = async (cat: CategoryDTO) => {
    const res = await fetch(`/api/categories/${cat.id}`, { cache: "no-store" });
    if (res.ok) {
      setHistoryData(await res.json());
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Tabs
            value={typeTab}
            onValueChange={(v) => setTypeTab((v as "expense" | "income") ?? "expense")}
          >
            <TabsList>
              <TabsTrigger value="expense">Expense Categories</TabsTrigger>
              <TabsTrigger value="income">Income Categories</TabsTrigger>
            </TabsList>
          </Tabs>
          <Button
            variant={showArchived ? "secondary" : "outline"}
            size="sm"
            className="h-8 text-xs"
            onClick={() => setShowArchived((s) => !s)}
          >
            {showArchived ? "Viewing Archived" : "Show Archived"}
          </Button>
        </div>

        <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={openCreate}>
          <Plus className="size-3.5" />
          New Category
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.length === 0 ? (
          <div className="col-span-full rounded-lg border bg-card p-8 text-center text-xs text-muted-foreground">
            {showArchived
              ? "No archived categories."
              : "No categories found in this view."}
          </div>
        ) : (
          filtered.map((cat) => (
            <div
              key={cat.id}
              className="rounded-lg border bg-card p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="size-8 rounded-md border flex items-center justify-center shrink-0"
                      style={{
                        borderColor: `${cat.color}35`,
                        backgroundColor: `${cat.color}14`,
                      }}
                    >
                      <CategoryIcon
                        name={cat.icon}
                        className="size-4"
                        style={{ color: cat.color }}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{cat.name}</p>
                      <p className="text-[11px] text-muted-foreground font-mono tabular-nums">
                        {cat.transactionCount ?? 0} txns ·{" "}
                        {formatCurrency(
                          cat.totalSpentMinor ?? 0,
                          preferences.defaultCurrency
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => openHistory(cat)}
                      title="Category history"
                    >
                      <Eye className="size-3.5" />
                    </Button>
                    {!cat.isArchived ? (
                      <>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => openEdit(cat)}
                          title="Edit category"
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => setArchiveTarget(cat)}
                          title="Archive category"
                        >
                          <Archive className="size-3.5 text-muted-foreground" />
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        onClick={() => handleRestore(cat)}
                        title="Restore category"
                      >
                        <RotateCcw className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {cat.subcategories.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {cat.subcategories.map((sub) => (
                      <Badge
                        key={sub}
                        variant="secondary"
                        className="text-[10px] font-normal px-1.5 py-0"
                      >
                        {sub}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create / Edit Category Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editing ? "Edit category" : "Create category"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Customize name, color, icon, and subcategories.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Category name</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Subscriptions"
                />
              </div>
              {!editing && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Type</Label>
                  <div className="grid grid-cols-2 rounded-md border p-0.5 text-xs h-9">
                    {(["expense", "income"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setType(t)}
                        className={cn(
                          "rounded capitalize font-medium",
                          type === t
                            ? "bg-muted text-foreground"
                            : "text-muted-foreground"
                        )}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Color</Label>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={cn(
                      "size-6 rounded-full border transition-transform",
                      color === c && "ring-2 ring-foreground ring-offset-2 scale-105"
                    )}
                    style={{ backgroundColor: c }}
                    aria-label={`Select color ${c}`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Icon</Label>
              <div className="grid grid-cols-9 gap-1.5 rounded-md border p-2">
                {CATEGORY_ICON_NAMES.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    className={cn(
                      "size-8 rounded flex items-center justify-center hover:bg-muted transition-colors",
                      icon === ic && "bg-muted ring-1 ring-foreground"
                    )}
                  >
                    <CategoryIcon name={ic} className="size-4" />
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Subcategories (comma separated)</Label>
              <Input
                value={subInput}
                onChange={(e) => setSubInput(e.target.value)}
                placeholder="Groceries, Restaurants, Coffee"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
                {editing ? "Save changes" : "Create category"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Category History Dialog */}
      <Dialog
        open={Boolean(historyData)}
        onOpenChange={() => setHistoryData(null)}
      >
        <DialogContent className="sm:max-w-lg">
          {historyData && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base">
                  {historyData.category.name} — History
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Recent transactions totaling{" "}
                  <span className="font-mono font-medium text-foreground">
                    {formatCurrency(
                      historyData.totalMinor,
                      preferences.defaultCurrency
                    )}
                  </span>
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-72 overflow-y-auto divide-y rounded-md border">
                {historyData.transactions.length === 0 ? (
                  <p className="p-6 text-center text-xs text-muted-foreground">
                    No transactions recorded under this category yet.
                  </p>
                ) : (
                  historyData.transactions.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium">{t.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {t.subcategory ? `${t.subcategory} · ` : ""}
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
                <Button variant="outline" onClick={() => setHistoryData(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Archive Confirmation */}
      <AlertDialog
        open={Boolean(archiveTarget)}
        onOpenChange={() => setArchiveTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Archive category &ldquo;{archiveTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Archiving hides this category from new transaction forms while preserving
              all historical transactions and reports accurately. You can restore it anytime.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleArchive}>Archive</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
