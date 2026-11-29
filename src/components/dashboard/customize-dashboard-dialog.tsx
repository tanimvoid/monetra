"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { DashboardWidgetPreference } from "@/types/finance";
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react";
import { toast } from "sonner";

export function CustomizeDashboardDialog({
  open,
  onOpenChange,
  widgets,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  widgets: DashboardWidgetPreference[];
  onSaved: () => void;
}) {
  const [items, setItems] = useState<DashboardWidgetPreference[]>(widgets);
  const [saving, setSaving] = useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) setItems(widgets);
    onOpenChange(nextOpen);
  };

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    setItems(copy);
  };

  const toggle = (id: string) => {
    setItems((prev) =>
      prev.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w))
    );
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dashboardWidgets: items }),
      });
      if (!res.ok) {
        toast.error("Could not save dashboard layout");
        return;
      }
      toast.success("Dashboard layout saved");
      onSaved();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            Customize dashboard
          </DialogTitle>
          <DialogDescription className="text-xs">
            Show, hide, or reorder overview sections. Saved to your account.
          </DialogDescription>
        </DialogHeader>

        <div className="divide-y rounded-md border">
          {items.map((w, idx) => (
            <div
              key={w.id}
              className="flex items-center justify-between px-3 py-2.5 text-xs"
            >
              <span className="font-medium">{w.label}</span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={idx === 0}
                  onClick={() => move(idx, -1)}
                  aria-label="Move up"
                >
                  <ArrowUp className="size-3" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={idx === items.length - 1}
                  onClick={() => move(idx, 1)}
                  aria-label="Move down"
                >
                  <ArrowDown className="size-3" />
                </Button>
                <Switch
                  checked={w.visible}
                  onCheckedChange={() => toggle(w.id)}
                />
              </div>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
            Save layout
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
