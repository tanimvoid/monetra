"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useFinance } from "@/components/providers/finance-context";
import { formatCurrency } from "@/lib/currency";
import type { TransactionDTO } from "@/types/finance";
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  CreditCard,
  FileText,
  HandCoins,
  History,
  LayoutDashboard,
  PieChart,
  Plus,
  Repeat,
  Settings,
  Tags,
  Wallet,
} from "lucide-react";

const NAV_COMMANDS = [
  { label: "Overview Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Transactions Ledger", href: "/transactions", icon: ArrowRight },
  { label: "Analytics & Trends", href: "/analytics", icon: BarChart3 },
  { label: "Budgets", href: "/budgets", icon: PieChart },
  { label: "Monthly Planner (Future Expenses)", href: "/planner", icon: CalendarClock },
  { label: "Categories", href: "/categories", icon: Tags },
  { label: "Accounts", href: "/accounts", icon: Wallet },
  { label: "Recurring Transactions", href: "/recurring", icon: Repeat },
  { label: "Debts & Loans (Receivable / Payable)", href: "/debts", icon: HandCoins },
  { label: "Debt & Loan Transactions", href: "/debts/transactions", icon: History },
  { label: "Reports & Export", href: "/reports", icon: FileText },
  { label: "Settings & Audit Log", href: "/settings", icon: Settings },
];

export function GlobalSearchDialog() {
  const router = useRouter();
  const { searchOpen, setSearchOpen, setQuickAddOpen, accounts } = useFinance();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TransactionDTO[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!searchOpen) return;

    const trimmed = query.trim();
    if (!trimmed) return;

    const handle = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/transactions?search=${encodeURIComponent(trimmed)}&limit=8`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          setResults(data.transactions ?? []);
        }
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => clearTimeout(handle);
  }, [query, searchOpen]);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setQuery("");
      setResults([]);
    }
    setSearchOpen(open);
  };

  return (
    <CommandDialog
      open={searchOpen}
      onOpenChange={handleOpenChange}
      title="Global Search"
      description="Search transactions, accounts, categories, tags, or navigate pages"
    >
      <CommandInput
        placeholder="Search transactions, categories, tags, or jump to page..."
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>
          {loading ? "Searching MongoDB ledger..." : "No matching transactions or commands."}
        </CommandEmpty>

        {results.length > 0 && (
          <CommandGroup heading="Matching Transactions">
            {results.map((tx) => (
              <CommandItem
                key={tx.id}
                value={`${tx.title} ${tx.categoryName} ${tx.tags.join(" ")}`}
                onSelect={() => {
                  setSearchOpen(false);
                  router.push(`/transactions?search=${encodeURIComponent(tx.title)}`);
                }}
                className="flex items-center justify-between gap-2"
              >
                <div className="flex flex-col min-w-0">
                  <span className="truncate font-medium text-xs">{tx.title}</span>
                  <span className="text-[11px] text-muted-foreground truncate">
                    {tx.categoryName} · {tx.accountName} ·{" "}
                    {format(new Date(tx.date), "dd MMM yyyy")}
                  </span>
                </div>
                <span
                  className={`font-mono text-xs tabular-nums shrink-0 ${
                    tx.type === "income" || tx.type === "refund"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : ""
                  }`}
                >
                  {tx.type === "income" || tx.type === "refund" ? "+" : "-"}
                  {formatCurrency(tx.amountMinor, tx.currency)}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {accounts.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Accounts">
              {accounts.slice(0, 5).map((acc) => (
                <CommandItem
                  key={acc.id}
                  onSelect={() => {
                    setSearchOpen(false);
                    router.push("/accounts");
                  }}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <CreditCard className="size-3.5 text-muted-foreground" />
                    <span className="text-xs">{acc.name}</span>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    {formatCurrency(acc.currentBalanceMinor, acc.currency)}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        <CommandSeparator />
        <CommandGroup heading="Quick Actions">
          <CommandItem
            onSelect={() => {
              setSearchOpen(false);
              setQuickAddOpen(true);
            }}
          >
            <Plus className="size-3.5 mr-2" />
            <span className="text-xs">Add new transaction</span>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading="Navigation">
          {NAV_COMMANDS.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.href}
                onSelect={() => {
                  setSearchOpen(false);
                  router.push(item.href);
                }}
              >
                <Icon className="size-3.5 mr-2 text-muted-foreground" />
                <span className="text-xs">{item.label}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
