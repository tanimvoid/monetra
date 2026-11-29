"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { format } from "date-fns";
import {
  Download,
  Loader2,
  Monitor,
  Moon,
  Shield,
  Sun,
  Trash2,
} from "lucide-react";
import { authClient, useSession } from "@/lib/auth-client";
import { useFinance } from "@/components/providers/finance-context";
import { DATE_FORMATS } from "@/lib/constants";
import { CURRENCY_LIST } from "@/lib/currency";
import type { AuditLogDTO } from "@/types/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

interface SessionItem {
  id: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: string | Date;
  expiresAt: string | Date;
}

export default function SettingsPage() {
  const router = useRouter();
  const { data: sessionData } = useSession();
  const { setTheme, theme } = useTheme();
  const { preferences, refreshMeta, triggerRefresh } = useFinance();

  // Profile
  const [nameInput, setNameInput] = useState<string | null>(null);
  const name = nameInput ?? sessionData?.user?.name ?? "";
  const [savingProfile, setSavingProfile] = useState(false);

  // Financial Preferences (override state only when user changes a field)
  const [currencyOverride, setCurrencyOverride] = useState<string | null>(null);
  const [dateFormatOverride, setDateFormatOverride] = useState<string | null>(null);
  const [firstDayOverride, setFirstDayOverride] = useState<string | null>(null);
  const [resetDayOverride, setResetDayOverride] = useState<string | null>(null);
  const [thresholdOverride, setThresholdOverride] = useState<string | null>(null);

  const defaultCurrency = currencyOverride ?? preferences.defaultCurrency;
  const dateFormat = dateFormatOverride ?? preferences.dateFormat;
  const firstDayOfWeek = firstDayOverride ?? String(preferences.firstDayOfWeek);
  const budgetResetDay = resetDayOverride ?? String(preferences.monthlyBudgetResetDay);
  const alertThreshold = thresholdOverride ?? String(preferences.budgetAlertThreshold);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Security
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [sessions, setSessions] = useState<SessionItem[]>([]);

  // Audit Logs
  const [logs, setLogs] = useState<AuditLogDTO[]>([]);
  const [logFilter, setLogFilter] = useState("all");
  const [logPage, setLogPage] = useState(1);
  const [logTotalPages, setLogTotalPages] = useState(1);

  // Danger Zone
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearPhrase, setClearPhrase] = useState("");
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);

  const loadSessions = useCallback(async () => {
    const res = await authClient.listSessions();
    if (res.data) {
      setSessions(res.data as unknown as SessionItem[]);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    const qs = new URLSearchParams({
      page: String(logPage),
      limit: "25",
    });
    if (logFilter !== "all") qs.set("entityType", logFilter);
    const res = await fetch(`/api/audit-logs?${qs.toString()}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      setLogs(data.logs ?? []);
      setLogTotalPages(data.pagination?.totalPages ?? 1);
    }
  }, [logPage, logFilter]);

  useEffect(() => {
    let active = true;
    authClient.listSessions().then((res) => {
      if (active && res.data) {
        setSessions(res.data as unknown as SessionItem[]);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({
      page: String(logPage),
      limit: "25",
    });
    if (logFilter !== "all") qs.set("entityType", logFilter);
    fetch(`/api/audit-logs?${qs.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setLogs(data.logs ?? []);
          setLogTotalPages(data.pagination?.totalPages ?? 1);
        }
      });
    return () => {
      active = false;
    };
  }, [logPage, logFilter]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingProfile(true);
    try {
      const { error } = await authClient.updateUser({ name: name.trim() });
      if (error) {
        toast.error(error.message || "Failed to update profile");
        return;
      }
      toast.success("Profile updated");
      router.refresh();
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const res = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultCurrency,
          dateFormat,
          firstDayOfWeek: Number(firstDayOfWeek),
          monthlyBudgetResetDay: Number(budgetResetDay),
          budgetAlertThreshold: Number(alertThreshold),
        }),
      });
      if (!res.ok) {
        toast.error("Failed to save preferences");
        return;
      }
      toast.success("Financial preferences saved");
      await refreshMeta();
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters");
      return;
    }
    setSavingPassword(true);
    try {
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: false,
      });
      if (error) {
        toast.error(error.message || "Could not change password");
        return;
      }
      toast.success("Password updated");
      setCurrentPassword("");
      setNewPassword("");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeSession = async (token: string) => {
    const { error } = await authClient.revokeSession({ token });
    if (error) {
      toast.error("Failed to revoke session");
      return;
    }
    toast.success("Session revoked");
    loadSessions();
  };

  const handleClearData = async () => {
    if (clearPhrase !== "CLEAR ALL DATA") {
      toast.error('Type "CLEAR ALL DATA" to confirm');
      return;
    }
    const res = await fetch("/api/account-data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation: clearPhrase }),
    });
    if (!res.ok) {
      toast.error("Failed to clear financial data");
      return;
    }
    toast.success("Financial data cleared and default categories restored");
    setClearConfirmOpen(false);
    setClearPhrase("");
    triggerRefresh();
    loadAuditLogs();
  };

  const handleDeleteAccount = async () => {
    const { error } = await authClient.deleteUser();
    if (error) {
      toast.error(error.message || "Failed to delete account");
      return;
    }
    toast.success("Account deleted");
    router.push("/login");
  };

  return (
    <div className="max-w-4xl space-y-6">
      <Tabs defaultValue="preferences" className="space-y-4">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="preferences">Preferences & Profile</TabsTrigger>
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
          <TabsTrigger value="security">Security & Sessions</TabsTrigger>
          <TabsTrigger value="audit">Audit History</TabsTrigger>
          <TabsTrigger value="data">Backup & Data</TabsTrigger>
        </TabsList>

        <TabsContent value="preferences" className="space-y-5">
          {/* Profile */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-lg border bg-card p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold">Profile</h2>
              <p className="text-xs text-muted-foreground">
                Your identity across Monetra sessions and exported statements.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Full name</Label>
                <Input
                  value={name}
                  onChange={(e) => setNameInput(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Email</Label>
                <Input value={sessionData?.user?.email ?? ""} disabled />
              </div>
            </div>

            <Button type="submit" size="sm" disabled={savingProfile}>
              {savingProfile && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
              Save Profile
            </Button>
          </form>

          {/* Financial Preferences */}
          <form
            onSubmit={handleSavePreferences}
            className="rounded-lg border bg-card p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold">Financial Preferences</h2>
              <p className="text-xs text-muted-foreground">
                Default currency, date formatting, and monthly budget cycle settings.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Default Currency</Label>
                <Select
                  items={Object.fromEntries(
                    CURRENCY_LIST.map((c) => [c.code, `${c.code} (${c.symbol}) — ${c.name}`])
                  )}
                  value={defaultCurrency}
                  onValueChange={(v) => setCurrencyOverride(v ?? "INR")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCY_LIST.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.code} ({c.symbol}) — {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Date Format</Label>
                <Select
                  items={Object.fromEntries(DATE_FORMATS.map((d) => [d.value, d.label]))}
                  value={dateFormat}
                  onValueChange={(v) => setDateFormatOverride(v ?? "dd MMM yyyy")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATE_FORMATS.map((d) => (
                      <SelectItem key={d.value} value={d.value}>
                        {d.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">First Day of Week</Label>
                <Select
                  items={{ "1": "Monday", "0": "Sunday", "6": "Saturday" }}
                  value={firstDayOfWeek}
                  onValueChange={(v) => setFirstDayOverride(v ?? "1")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Monday</SelectItem>
                    <SelectItem value="0">Sunday</SelectItem>
                    <SelectItem value="6">Saturday</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Default Budget Alert (%)</Label>
                <Input
                  type="number"
                  min="10"
                  max="100"
                  value={alertThreshold}
                  onChange={(e) => setThresholdOverride(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Monthly Budget Reset Day (1-28)</Label>
                <Input
                  type="number"
                  min="1"
                  max="28"
                  value={budgetResetDay}
                  onChange={(e) => setResetDayOverride(e.target.value)}
                />
              </div>
            </div>

            <Button type="submit" size="sm" disabled={savingPrefs}>
              {savingPrefs && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
              Save Preferences
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="appearance">
          <div className="rounded-lg border bg-card p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold">Theme</h2>
              <p className="text-xs text-muted-foreground">
                Choose light mode, dark mode, or follow your operating system.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: "light", label: "Light Mode", icon: Sun },
                { id: "dark", label: "Dark Mode", icon: Moon },
                { id: "system", label: "System Default", icon: Monitor },
              ].map((t) => {
                const Icon = t.icon;
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTheme(t.id)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md border p-3 text-xs font-medium transition-colors",
                      active
                        ? "border-foreground bg-muted/60"
                        : "hover:bg-muted/30 text-muted-foreground"
                    )}
                  >
                    <Icon className="size-4" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="security" className="space-y-5">
          <form
            onSubmit={handleChangePassword}
            className="rounded-lg border bg-card p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold">Change Password</h2>
              <p className="text-xs text-muted-foreground">
                Use a strong password of at least 8 characters.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Current password</Label>
                <Input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">New password</Label>
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
            </div>
            <Button type="submit" size="sm" disabled={savingPassword}>
              {savingPassword && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
              Update Password
            </Button>
          </form>

          <div className="rounded-lg border bg-card overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center gap-2">
              <Shield className="size-4 text-muted-foreground" />
              <div>
                <h2 className="text-sm font-semibold">Active Sessions</h2>
                <p className="text-xs text-muted-foreground">
                  Manage signed-in browsers and devices.
                </p>
              </div>
            </div>
            <div className="divide-y">
              {sessions.length === 0 ? (
                <p className="p-5 text-xs text-muted-foreground">
                  No active session details available.
                </p>
              ) : (
                sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-medium truncate max-w-md">
                        {s.userAgent || "Authenticated Browser Session"}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        IP: {s.ipAddress || "—"} · Created{" "}
                        {format(new Date(s.createdAt), "dd MMM yyyy HH:mm")}
                      </p>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => handleRevokeSession(s.token)}
                    >
                      Revoke
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="audit" className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              Immutable audit trail of ledger, budget, category, and account changes.
            </p>
            <Select
              items={{
                all: "All Entities",
                transaction: "Transactions",
                category: "Categories",
                budget: "Budgets",
                planner: "Monthly Planner",
                share: "Share Links",
                account: "Accounts",
                recurring: "Recurring",
                preferences: "Preferences",
              }}
              value={logFilter}
              onValueChange={(v) => {
                setLogFilter(v ?? "all");
                setLogPage(1);
              }}
            >
              <SelectTrigger className="h-8 text-xs w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Entities</SelectItem>
                <SelectItem value="transaction">Transactions</SelectItem>
                <SelectItem value="category">Categories</SelectItem>
                <SelectItem value="budget">Budgets</SelectItem>
                <SelectItem value="account">Accounts</SelectItem>
                <SelectItem value="recurring">Recurring</SelectItem>
                <SelectItem value="preferences">Preferences</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-lg border bg-card overflow-hidden">
            <div className="divide-y">
              {logs.length === 0 ? (
                <p className="p-8 text-center text-xs text-muted-foreground">
                  No audit entries recorded yet.
                </p>
              ) : (
                logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {log.entityType}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px] capitalize">
                          {log.action}
                        </Badge>
                        <span className="font-medium truncate">{log.summary}</span>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                      {format(new Date(log.createdAt), "dd MMM yyyy HH:mm")}
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="flex items-center justify-between border-t px-4 py-2 text-xs">
              <span className="text-muted-foreground">
                Page {logPage} of {logTotalPages}
              </span>
              <div className="flex gap-1.5">
                <Button
                  size="xs"
                  variant="outline"
                  disabled={logPage <= 1}
                  onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={logPage >= logTotalPages}
                  onClick={() => setLogPage((p) => Math.min(logTotalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="data" className="space-y-5">
          <div className="rounded-lg border bg-card p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Export Full Account Backup</h2>
              <p className="text-xs text-muted-foreground">
                Download all transactions, accounts, categories, budgets, recurring rules, and audit logs as JSON.
              </p>
            </div>
            <a href="/api/account-data">
              <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                <Download className="size-3.5" />
                Download JSON Backup
              </Button>
            </a>
          </div>

          <div className="rounded-lg border border-destructive/30 bg-card p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-destructive">Danger Zone</h2>
              <p className="text-xs text-muted-foreground">
                Irreversible actions affecting your stored financial history and account.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t">
              <div>
                <p className="text-xs font-medium">Clear Financial Data</p>
                <p className="text-[11px] text-muted-foreground">
                  Deletes all transactions, budgets, recurring rules, and custom accounts while keeping your login.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive border-destructive/30"
                onClick={() => setClearConfirmOpen(true)}
              >
                Clear Financial Data
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t">
              <div>
                <p className="text-xs font-medium">Delete Account</p>
                <p className="text-[11px] text-muted-foreground">
                  Permanently deletes your user profile and authentication access.
                </p>
              </div>
              <Button
                variant="destructive"
                size="sm"
                className="gap-1.5"
                onClick={() => setDeleteAccountOpen(true)}
              >
                <Trash2 className="size-3.5" />
                Delete Account
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Clear Financial Data Confirmation */}
      <AlertDialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear all financial data?</AlertDialogTitle>
            <AlertDialogDescription>
              Type <strong>CLEAR ALL DATA</strong> below to permanently delete all
              transactions, budgets, and accounts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={clearPhrase}
            onChange={(e) => setClearPhrase(e.target.value)}
            placeholder="CLEAR ALL DATA"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleClearData}>
              Confirm Clear
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Account Confirmation */}
      <AlertDialog open={deleteAccountOpen} onOpenChange={setDeleteAccountOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your Monetra account?</AlertDialogTitle>
            <AlertDialogDescription>
              This action is permanent and immediately revokes all active sessions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteAccount}>
              Delete Permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
