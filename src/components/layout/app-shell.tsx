"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { format } from "date-fns";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FileText,
  HandCoins,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  Repeat,
  Search,
  Settings,
  Sun,
  Tags,
  Wallet,
} from "lucide-react";
import { signOut } from "@/lib/auth-client";
import { useFinance } from "@/components/providers/finance-context";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TransactionFormDialog } from "@/components/transactions/transaction-form-dialog";
import { GlobalSearchDialog } from "@/components/layout/global-search-dialog";
import { formatCurrency } from "@/lib/currency";
import { getCachedData, setCachedData } from "@/lib/client-cache";
import type { BudgetDTO, RecurringTransactionDTO } from "@/types/finance";
import { cn } from "cn";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/budgets", label: "Budgets", icon: PieChart },
  { href: "/planner", label: "Monthly Planner", icon: CalendarClock },
  { href: "/categories", label: "Categories", icon: Tags },
  { href: "/accounts", label: "Accounts", icon: Wallet },
  { href: "/recurring", label: "Recurring", icon: Repeat },
  { href: "/debts", label: "Debts & Loans", icon: HandCoins },
  { href: "/debts/transactions", label: "Debt Transactions", icon: History },
  { href: "/reports", label: "Reports", icon: FileText },
  { href: "/settings", label: "Settings", icon: Settings },
];

function getActiveNavItem(pathname: string) {
  const matches = NAV_ITEMS.filter((item) =>
    item.href === "/"
      ? pathname === "/"
      : pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  if (matches.length === 0) return NAV_ITEMS[0];
  return matches.sort((a, b) => b.href.length - a.href.length)[0];
}

interface AppShellProps {
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
  };
  children: React.ReactNode;
}

interface SidebarNavProps {
  isMobile?: boolean;
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  setMobileOpen: (v: boolean) => void;
  pathname: string;
  year: number;
  month: number;
  user: { name: string; email: string };
  initials: string;
}

function SidebarNav({
  isMobile = false,
  collapsed,
  setCollapsed,
  setMobileOpen,
  pathname,
  year,
  month,
  user,
  initials,
}: SidebarNavProps) {
  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div
          className={cn(
            "flex h-14 items-center border-b px-3",
            collapsed && !isMobile ? "justify-center" : "justify-between"
          )}
        >
          <Link
            href="/"
            onClick={() => isMobile && setMobileOpen(false)}
            className="flex items-center gap-2.5 min-w-0"
          >
            <div className="size-7 shrink-0 rounded-md bg-foreground text-background flex items-center justify-center font-mono text-xs font-semibold">
              M
            </div>
            {(!collapsed || isMobile) && (
              <div className="flex flex-col leading-none">
                <span className="text-sm font-semibold tracking-tight">
                  Monetra
                </span>
                <span className="text-[10px] text-muted-foreground mt-0.5">
                  {format(new Date(year, month - 1, 1), "MMMM yyyy")}
                </span>
              </div>
            )}
          </Link>
          {!isMobile && !collapsed && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="size-3.5 text-muted-foreground" />
            </Button>
          )}
        </div>

        <nav className="p-2 space-y-0.5">
          {(() => {
            const activeHref = getActiveNavItem(pathname).href;
            return NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.href === activeHref;

            const linkEl = (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => isMobile && setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors relative",
                  collapsed && !isMobile && "justify-center px-0",
                  isActive
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                )}
              >
                {isActive && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-foreground" />
                )}
                <Icon className="size-4 shrink-0" />
                {(!collapsed || isMobile) && (
                  <span className="truncate">{item.label}</span>
                )}
              </Link>
            );

            if (collapsed && !isMobile) {
              return (
                <Tooltip key={item.href}>
                  <TooltipTrigger render={linkEl} />
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              );
            }
            return linkEl;
          });
          })()}
        </nav>
      </div>

      <div className="border-t p-2 space-y-2">
        {!isMobile && collapsed && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="w-full"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="size-4 text-muted-foreground" />
          </Button>
        )}

        <div
          className={cn(
            "flex items-center gap-2.5 rounded-md px-2 py-1.5",
            collapsed && !isMobile && "justify-center px-0"
          )}
        >
          <div className="size-7 shrink-0 rounded-full border bg-muted flex items-center justify-center text-[11px] font-medium">
            {initials || "U"}
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium leading-tight">
                {user.name}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {user.email}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { setTheme, theme } = useTheme();
  const {
    year,
    month,
    periodMode,
    goToPrevPeriod,
    goToNextPeriod,
    goToCurrentPeriod,
    quickAddOpen,
    setQuickAddOpen,
    setSearchOpen,
    refreshTick,
  } = useFinance();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const alertsKey = `alerts:${year}:${month}`;
  const [alerts, setAlerts] = useState<{
    budgets: BudgetDTO[];
    dueSoon: RecurringTransactionDTO[];
  }>(() => getCachedData(alertsKey) ?? { budgets: [], dueSoon: [] });

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const [bRes, rRes] = await Promise.all([
          fetch(`/api/budgets?year=${year}&month=${month}`, { cache: "no-store" }),
          fetch(`/api/recurring`, { cache: "no-store" }),
        ]);
        if (!active) return;
        const budgets: BudgetDTO[] = bRes.ok ? (await bRes.json()).budgets ?? [] : [];
        const rec: RecurringTransactionDTO[] = rRes.ok
          ? (await rRes.json()).recurring ?? []
          : [];

        const flaggedBudgets = budgets.filter(
          (b) => b.isActive && b.percentUsed >= b.alertThreshold
        );
        const now = Date.now();
        const sevenDaysMs = 7 * 86400_000;
        const dueSoon = rec.filter(
          (r) =>
            r.status === "active" &&
            new Date(r.nextDueDate).getTime() - now <= sevenDaysMs
        );
        const next = { budgets: flaggedBudgets, dueSoon };
        setCachedData(alertsKey, next);
        setAlerts(next);
      } catch {
        // Silent fallback
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [year, month, refreshTick, alertsKey]);

  const currentNav = getActiveNavItem(pathname);

  const periodLabel =
    periodMode === "year"
      ? String(year)
      : periodMode === "quarter"
      ? `Q${Math.floor((month - 1) / 3) + 1} ${year}`
      : format(new Date(year, month - 1, 1), "MMM yyyy");

  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const handleSignOut = async () => {
    await signOut();
    router.push("/login");
    router.refresh();
  };

  const alertCount = alerts.budgets.length + alerts.dueSoon.length;

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden lg:flex flex-col border-r bg-sidebar shrink-0 transition-[width] duration-150 sticky top-0 h-screen",
          collapsed ? "w-[60px]" : "w-[228px]"
        )}
      >
        <SidebarNav
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          setMobileOpen={setMobileOpen}
          pathname={pathname}
          year={year}
          month={month}
          user={user}
          initials={initials}
        />
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 border-b bg-background/95 backdrop-blur-xs px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Mobile Menu Trigger */}
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="lg:hidden"
                    aria-label="Open navigation"
                  />
                }
              >
                <Menu className="size-4" />
              </SheetTrigger>
              <SheetContent side="left" className="p-0 w-64">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <SidebarNav
                  isMobile
                  collapsed={collapsed}
                  setCollapsed={setCollapsed}
                  setMobileOpen={setMobileOpen}
                  pathname={pathname}
                  year={year}
                  month={month}
                  user={user}
                  initials={initials}
                />
              </SheetContent>
            </Sheet>

            <h1 className="text-sm font-semibold tracking-tight truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search Trigger */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSearchOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 text-xs text-muted-foreground font-normal h-8 px-2.5 w-48 justify-between"
            >
              <span className="flex items-center gap-1.5">
                <Search className="size-3.5" />
                Search...
              </span>
              <kbd className="rounded border bg-muted px-1 text-[10px] font-mono">
                ⌘K
              </kbd>
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setSearchOpen(true)}
              className="sm:hidden"
              aria-label="Search"
            >
              <Search className="size-3.5" />
            </Button>

            {/* Month / Period Stepper */}
            <div className="hidden md:flex items-center rounded-md border bg-card h-8">
              <button
                type="button"
                onClick={goToPrevPeriod}
                className="px-2 h-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors border-r"
                aria-label="Previous period"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={goToCurrentPeriod}
                title="Jump to current month"
                className="px-2.5 h-full text-xs font-medium tabular-nums hover:bg-muted transition-colors min-w-[84px]"
              >
                {periodLabel}
              </button>
              <button
                type="button"
                onClick={goToNextPeriod}
                className="px-2 h-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors border-l"
                aria-label="Next period"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>

            {/* Quick Add Transaction */}
            <Button
              size="sm"
              onClick={() => setQuickAddOpen(true)}
              className="h-8 gap-1.5 text-xs font-medium"
            >
              <Plus className="size-3.5" />
              <span className="hidden sm:inline">Add Transaction</span>
            </Button>

            {/* Notifications */}
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    className="relative"
                    aria-label="Notifications"
                  />
                }
              >
                <Bell className="size-3.5" />
                {alertCount > 0 && (
                  <span className="absolute -top-1 -right-1 size-4 rounded-full bg-destructive text-[10px] font-medium text-white flex items-center justify-center">
                    {alertCount}
                  </span>
                )}
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-3">
                <div className="flex items-center justify-between pb-2 border-b">
                  <span className="text-xs font-semibold">Financial Alerts</span>
                  <span className="text-[11px] text-muted-foreground">
                    {alertCount} active
                  </span>
                </div>
                {alertCount === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    No budget warnings or upcoming due bills.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2 max-h-64 overflow-y-auto">
                    {alerts.budgets.map((b) => (
                      <Link
                        key={b.id}
                        href="/budgets"
                        className="block rounded-md border p-2 hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">{b.name}</span>
                          <span
                            className={cn(
                              "font-mono tabular-nums font-medium",
                              b.percentUsed >= 100
                                ? "text-destructive"
                                : "text-amber-600 dark:text-amber-400"
                            )}
                          >
                            {b.percentUsed.toFixed(0)}%
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {formatCurrency(b.spentMinor, b.currency)} of{" "}
                          {formatCurrency(b.amountMinor, b.currency)}
                        </p>
                      </Link>
                    ))}
                    {alerts.dueSoon.map((r) => (
                      <Link
                        key={r.id}
                        href="/recurring"
                        className="block rounded-md border p-2 hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">{r.title}</span>
                          <span className="font-mono tabular-nums">
                            {formatCurrency(r.amountMinor, r.currency)}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Due {format(new Date(r.nextDueDate), "dd MMM yyyy")}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </PopoverContent>
            </Popover>

            {/* Theme Switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label="Toggle theme"
                  />
                }
              >
                <Sun className="size-3.5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                <Moon className="absolute size-3.5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setTheme("light")}>
                  <Sun className="size-3.5 mr-2" />
                  Light {theme === "light" && "✓"}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("dark")}>
                  <Moon className="size-3.5 mr-2" />
                  Dark {theme === "dark" && "✓"}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("system")}>
                  <Monitor className="size-3.5 mr-2" />
                  System {theme === "system" && "✓"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* User Profile Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="icon-sm" className="rounded-full" />
                }
              >
                <span className="size-7 rounded-full border bg-muted flex items-center justify-center text-[11px] font-medium">
                  {initials || "U"}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <p className="text-xs font-medium text-foreground">{user.name}</p>
                    <p className="text-[11px] font-normal text-muted-foreground truncate">
                      {user.email}
                    </p>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/settings")}>
                  <Settings className="size-3.5 mr-2" />
                  Settings & Preferences
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/reports")}>
                  <FileText className="size-3.5 mr-2" />
                  Financial Reports
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={handleSignOut}>
                  <LogOut className="size-3.5 mr-2" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      <TransactionFormDialog
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
      />
      <GlobalSearchDialog />
    </div>
  );
}
