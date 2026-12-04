"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  Loader2,
  Share2,
  Trash2,
} from "lucide-react";
import type { DebtShareDTO } from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { toast } from "sonner";

interface ShareDebtDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  personName: string | null;
}

export function ShareDebtDialog({
  open,
  onOpenChange,
  personName,
}: ShareDebtDialogProps) {
  const [title, setTitle] = useState(() =>
    personName ? `${personName} — Debt & Loan Statement` : ""
  );
  const [note, setNote] = useState("");
  const [showNotes, setShowNotes] = useState(true);
  const [showTransactions, setShowTransactions] = useState(true);
  const [showSettled, setShowSettled] = useState(true);
  const [expiresInDays, setExpiresInDays] = useState<string>("never");

  const [shares, setShares] = useState<DebtShareDTO[]>([]);
  const [loading, setLoading] = useState(Boolean(open && personName));
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !personName) return;

    let active = true;
    const key = personName.trim().toLowerCase();
    fetch(`/api/debt-shares?personKey=${encodeURIComponent(key)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data = await res.json();
        if (active) setShares(data.shares ?? []);
      })
      .catch((err) => {
        console.error("Failed to load debt shares:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, personName]);

  const buildShareUrl = (token: string) =>
    typeof window !== "undefined"
      ? `${window.location.origin}/share/debt/${token}`
      : `/share/debt/${token}`;

  const copyLink = async (id: string, token: string) => {
    const url = buildShareUrl(token);
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    toast.success("Share link copied to clipboard");
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName || !title.trim()) {
      toast.error("Please enter a share title");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/debt-shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personName,
          title: title.trim(),
          note: note.trim(),
          options: {
            showNotes,
            showTransactions,
            showSettled,
          },
          expiresInDays:
            expiresInDays === "never" ? null : parseInt(expiresInDays, 10),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Failed to create share link");
        return;
      }
      setShares((prev) => [data as DebtShareDTO, ...prev]);
      await copyLink(data.id, data.token);
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    const res = await fetch(`/api/debt-shares/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to revoke link");
      return;
    }
    setShares((prev) => prev.filter((s) => s.id !== id));
    toast.success("Share link revoked");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Share2 className="size-4" />
            Share {personName ? `${personName}'s` : "Person"} Statement
          </DialogTitle>
          <DialogDescription>
            Generate a live read-only link for {personName ?? "this person"} showing their Debts &amp; Loans and transactions.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="debt-share-title">Statement Title *</Label>
            <Input
              id="debt-share-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="debt-share-note">Message / Note (optional)</Label>
            <Textarea
              id="debt-share-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Updated balance as of this week"
            />
          </div>

          <div className="space-y-2.5 rounded-md border bg-muted/20 p-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Show Debt Transactions</Label>
              <Switch
                checked={showTransactions}
                onCheckedChange={setShowTransactions}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Show Notes</Label>
              <Switch checked={showNotes} onCheckedChange={setShowNotes} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Include Settled Entries</Label>
              <Switch checked={showSettled} onCheckedChange={setShowSettled} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Link Expiration</Label>
            <Select
              value={expiresInDays}
              onValueChange={(v) => v && setExpiresInDays(v)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">Never expires</SelectItem>
                <SelectItem value="7">7 days</SelectItem>
                <SelectItem value="30">30 days</SelectItem>
                <SelectItem value="90">90 days</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={creating} className="w-full sm:w-auto">
              {creating && <Loader2 className="mr-1.5 size-4 animate-spin" />}
              Create &amp; Copy Share Link
            </Button>
          </DialogFooter>
        </form>

        {/* Existing Links for this Person */}
        <div className="space-y-2 border-t pt-4">
          <p className="text-xs font-semibold text-muted-foreground">
            Active Share Links ({shares.length})
          </p>
          {loading ? (
            <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              Loading links...
            </div>
          ) : shares.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No active share links for {personName} yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {shares.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-md border p-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">{s.title}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="size-3" />
                        {s.viewCount} views
                      </span>
                      <span>
                        {s.expiresAt
                          ? `Expires ${format(new Date(s.expiresAt), "dd MMM yyyy")}`
                          : "No expiry"}
                      </span>
                      {!s.isActive && (
                        <Badge variant="outline" className="text-[10px]">
                          Paused
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      title="Copy link"
                      onClick={() => copyLink(s.id, s.token)}
                    >
                      {copiedId === s.id ? (
                        <Check className="size-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      title="Open link"
                      nativeButton={false}
                      render={
                        <a
                          href={`/share/debt/${s.token}`}
                          target="_blank"
                          rel="noreferrer"
                        />
                      }
                    >
                      <ExternalLink className="size-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 text-destructive hover:text-destructive"
                      title="Revoke link"
                      onClick={() => handleRevoke(s.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
