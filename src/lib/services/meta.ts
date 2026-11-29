import { getDb } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { DEFAULT_DASHBOARD_WIDGETS } from "@/lib/constants";
import type {
  CategoryDTO,
  FinancialAccountDTO,
  UserPreferencesDTO,
} from "@/types/finance";

export async function getInitialUserMeta(userId: string): Promise<{
  accounts: FinancialAccountDTO[];
  categories: CategoryDTO[];
  preferences: UserPreferencesDTO;
}> {
  await ensureUserSeeded(userId);
  const db = await getDb();

  const [accDocs, catDocs, prefDoc] = await Promise.all([
    db
      .collection("financial_accounts")
      .find({ userId })
      .sort({ status: 1, createdAt: 1 })
      .toArray(),
    db
      .collection("categories")
      .find({ userId })
      .sort({ type: 1, isDefault: -1, name: 1 })
      .toArray(),
    db.collection("user_preferences").findOne({ userId }),
  ]);

  const accounts: FinancialAccountDTO[] = accDocs.map((doc) => ({
    id: doc._id.toString(),
    name: String(doc.name),
    type: doc.type,
    openingBalanceMinor: Number(doc.openingBalanceMinor ?? 0),
    currentBalanceMinor: Number(doc.currentBalanceMinor ?? 0),
    currency: String(doc.currency ?? "INR"),
    description: String(doc.description ?? ""),
    status: doc.status ?? "active",
    createdAt: doc.createdAt?.toISOString?.() ?? new Date().toISOString(),
    updatedAt: doc.updatedAt?.toISOString?.() ?? new Date().toISOString(),
  }));

  const categories: CategoryDTO[] = catDocs.map((doc) => ({
    id: doc._id.toString(),
    name: String(doc.name),
    type: doc.type,
    color: String(doc.color),
    icon: String(doc.icon),
    subcategories: Array.isArray(doc.subcategories) ? doc.subcategories : [],
    isArchived: Boolean(doc.isArchived),
    isDefault: Boolean(doc.isDefault),
    createdAt: doc.createdAt?.toISOString?.() ?? new Date().toISOString(),
    updatedAt: doc.updatedAt?.toISOString?.() ?? new Date().toISOString(),
  }));

  const preferences: UserPreferencesDTO = {
    defaultCurrency: String(prefDoc?.defaultCurrency ?? "INR"),
    dateFormat: String(prefDoc?.dateFormat ?? "dd MMM yyyy"),
    firstDayOfWeek: Number(prefDoc?.firstDayOfWeek ?? 1),
    monthlyBudgetResetDay: Number(prefDoc?.monthlyBudgetResetDay ?? 1),
    budgetAlertThreshold: Number(prefDoc?.budgetAlertThreshold ?? 80),
    dashboardWidgets:
      prefDoc?.dashboardWidgets ??
      DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
  };

  return { accounts, categories, preferences };
}
