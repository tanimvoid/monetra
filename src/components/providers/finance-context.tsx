"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type {
  CategoryDTO,
  FinancialAccountDTO,
  UserPreferencesDTO,
} from "@/types/finance";
import { DEFAULT_DASHBOARD_WIDGETS } from "@/lib/constants";
import { clearClientCache } from "@/lib/client-cache";

export type PeriodMode = "month" | "quarter" | "year";

interface FinanceContextValue {
  year: number;
  month: number;
  periodMode: PeriodMode;
  setPeriodMode: (mode: PeriodMode) => void;
  setYearMonth: (year: number, month: number) => void;
  goToPrevPeriod: () => void;
  goToNextPeriod: () => void;
  goToCurrentPeriod: () => void;
  accounts: FinancialAccountDTO[];
  categories: CategoryDTO[];
  preferences: UserPreferencesDTO;
  loadingMeta: boolean;
  refreshMeta: () => Promise<void>;
  refreshTick: number;
  triggerRefresh: () => void;
  quickAddOpen: boolean;
  setQuickAddOpen: (open: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
}

const defaultPreferences: UserPreferencesDTO = {
  defaultCurrency: "INR",
  dateFormat: "dd MMM yyyy",
  firstDayOfWeek: 1,
  monthlyBudgetResetDay: 1,
  budgetAlertThreshold: 80,
  dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
};

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({
  children,
  initialAccounts = [],
  initialCategories = [],
  initialPreferences,
}: {
  children: React.ReactNode;
  initialAccounts?: FinancialAccountDTO[];
  initialCategories?: CategoryDTO[];
  initialPreferences?: UserPreferencesDTO;
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [periodMode, setPeriodMode] = useState<PeriodMode>("month");
  const [accounts, setAccounts] = useState<FinancialAccountDTO[]>(initialAccounts);
  const [categories, setCategories] = useState<CategoryDTO[]>(initialCategories);
  const [preferences, setPreferences] = useState<UserPreferencesDTO>(
    initialPreferences ?? defaultPreferences
  );
  const [loadingMeta, setLoadingMeta] = useState(
    initialAccounts.length === 0 && initialCategories.length === 0
  );
  const [refreshTick, setRefreshTick] = useState(0);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const refreshMeta = useCallback(async () => {
    try {
      const [accRes, catRes, prefRes] = await Promise.all([
        fetch("/api/accounts", { cache: "no-store" }),
        fetch("/api/categories?includeArchived=true", { cache: "no-store" }),
        fetch("/api/preferences", { cache: "no-store" }),
      ]);
      if (accRes.ok) {
        const data = await accRes.json();
        setAccounts(data.accounts ?? []);
      }
      if (catRes.ok) {
        const data = await catRes.json();
        setCategories(data.categories ?? []);
      }
      if (prefRes.ok) {
        const data = await prefRes.json();
        if (data.preferences) setPreferences(data.preferences);
      }
    } catch (err) {
      console.error("Failed to fetch finance metadata:", err);
    } finally {
      setLoadingMeta(false);
    }
  }, []);

  // Only fetch metadata on mount if server did not already provide it
  useEffect(() => {
    if (initialAccounts.length > 0 || initialCategories.length > 0) {
      return;
    }
    let active = true;
    Promise.all([
      fetch("/api/accounts", { cache: "no-store" }),
      fetch("/api/categories?includeArchived=true", { cache: "no-store" }),
      fetch("/api/preferences", { cache: "no-store" }),
    ])
      .then(async ([accRes, catRes, prefRes]) => {
        if (!active) return;
        if (accRes.ok) {
          const data = await accRes.json();
          if (active) setAccounts(data.accounts ?? []);
        }
        if (catRes.ok) {
          const data = await catRes.json();
          if (active) setCategories(data.categories ?? []);
        }
        if (prefRes.ok) {
          const data = await prefRes.json();
          if (active && data.preferences) setPreferences(data.preferences);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch finance metadata:", err);
      })
      .finally(() => {
        if (active) setLoadingMeta(false);
      });
    return () => {
      active = false;
    };
  }, [initialAccounts.length, initialCategories.length]);

  // Keyboard shortcuts: Cmd/Ctrl+K for global search, Alt+N for quick add
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setQuickAddOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const triggerRefresh = () => {
    clearClientCache();
    setRefreshTick((t) => t + 1);
    void refreshMeta();
  };

  const setYearMonth = (y: number, m: number) => {
    setYear(y);
    setMonth(m);
  };

  const goToPrevPeriod = () => {
    if (periodMode === "year") {
      setYear((y) => y - 1);
      return;
    }
    if (periodMode === "quarter") {
      setMonth((m) => {
        if (m <= 3) {
          setYear((y) => y - 1);
          return m + 9;
        }
        return m - 3;
      });
      return;
    }
    setMonth((m) => {
      if (m === 1) {
        setYear((y) => y - 1);
        return 12;
      }
      return m - 1;
    });
  };

  const goToNextPeriod = () => {
    if (periodMode === "year") {
      setYear((y) => y + 1);
      return;
    }
    if (periodMode === "quarter") {
      setMonth((m) => {
        if (m >= 10) {
          setYear((y) => y + 1);
          return m - 9;
        }
        return m + 3;
      });
      return;
    }
    setMonth((m) => {
      if (m === 12) {
        setYear((y) => y + 1);
        return 1;
      }
      return m + 1;
    });
  };

  const goToCurrentPeriod = () => {
    const today = new Date();
    setYear(today.getFullYear());
    setMonth(today.getMonth() + 1);
  };

  return (
    <FinanceContext.Provider
      value={{
        year,
        month,
        periodMode,
        setPeriodMode,
        setYearMonth,
        goToPrevPeriod,
        goToNextPeriod,
        goToCurrentPeriod,
        accounts,
        categories,
        preferences,
        loadingMeta,
        refreshMeta,
        refreshTick,
        triggerRefresh,
        quickAddOpen,
        setQuickAddOpen,
        searchOpen,
        setSearchOpen,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance() {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error("useFinance must be used inside FinanceProvider");
  }
  return ctx;
}
