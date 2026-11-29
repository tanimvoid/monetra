import { getDb } from "@/lib/db/mongodb";
import {
  DEFAULT_DASHBOARD_WIDGETS,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
} from "@/lib/constants";

declare global {
  var _monetraSeededUsers: Set<string> | undefined;
}

const seededUsers =
  globalThis._monetraSeededUsers ?? new Set<string>();
globalThis._monetraSeededUsers = seededUsers;

const seedInFlight = new Map<string, Promise<void>>();

export function invalidateUserSeeded(userId: string): void {
  seededUsers.delete(userId);
}

/**
 * Ensures a newly registered or first-time authenticated user has default
 * preferences, expense/income categories, and a starter cash account.
 * Cached in-memory once confirmed so subsequent requests incur zero DB overhead.
 */
export async function ensureUserSeeded(userId: string): Promise<void> {
  if (seededUsers.has(userId)) {
    return;
  }
  if (seedInFlight.has(userId)) {
    return seedInFlight.get(userId)!;
  }

  const promise = (async () => {
    const db = await getDb();
    const now = new Date();

    const [existingPrefs, catCount, accCount] = await Promise.all([
      db.collection("user_preferences").findOne({ userId }),
      db.collection("categories").countDocuments({ userId }),
      db.collection("financial_accounts").countDocuments({ userId }),
    ]);

    const ops: Promise<unknown>[] = [];

    if (!existingPrefs) {
      ops.push(
        db.collection("user_preferences").updateOne(
          { userId },
          {
            $setOnInsert: {
              userId,
              defaultCurrency: "INR",
              dateFormat: "dd MMM yyyy",
              firstDayOfWeek: 1,
              monthlyBudgetResetDay: 1,
              budgetAlertThreshold: 80,
              dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
              createdAt: now,
              updatedAt: now,
            },
          },
          { upsert: true }
        )
      );
    }

    if (catCount === 0) {
      const allSeeds = [
        ...DEFAULT_EXPENSE_CATEGORIES,
        ...DEFAULT_INCOME_CATEGORIES,
      ].map((cat) => ({
        userId,
        name: cat.name,
        type: cat.type,
        color: cat.color,
        icon: cat.icon,
        subcategories: cat.subcategories,
        isArchived: false,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      }));
      ops.push(db.collection("categories").insertMany(allSeeds));
    }

    if (accCount === 0) {
      const defaultCurrency = existingPrefs?.defaultCurrency || "INR";
      ops.push(
        db.collection("financial_accounts").insertOne({
          userId,
          name: "Cash Wallet",
          type: "cash",
          openingBalanceMinor: 0,
          currentBalanceMinor: 0,
          currency: defaultCurrency,
          description: "Default cash wallet",
          status: "active",
          createdAt: now,
          updatedAt: now,
        })
      );
    }

    if (ops.length > 0) {
      await Promise.all(ops);
    }
    seededUsers.add(userId);
  })().finally(() => {
    seedInFlight.delete(userId);
  });

  seedInFlight.set(userId, promise);
  return promise;
}
