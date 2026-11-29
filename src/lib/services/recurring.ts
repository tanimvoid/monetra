import { addDays, addMonths, addQuarters, addWeeks, addYears, endOfDay, startOfDay } from "date-fns";
import { ObjectId } from "mongodb";
import { getDb, withDbTransaction } from "@/lib/db/mongodb";
import { fromMinorUnits } from "@/lib/currency";
import { createTransactionRecord } from "@/lib/services/transactions";
import type { RecurrenceFrequency } from "@/types/finance";

export function computeNextDueDate(
  current: Date,
  frequency: RecurrenceFrequency,
  customIntervalDays?: number | null
): Date {
  switch (frequency) {
    case "daily":
      return addDays(current, 1);
    case "weekly":
      return addWeeks(current, 1);
    case "monthly":
      return addMonths(current, 1);
    case "quarterly":
      return addQuarters(current, 1);
    case "yearly":
      return addYears(current, 1);
    case "custom":
      return addDays(current, Math.max(1, customIntervalDays ?? 30));
  }
}

const recurringCooldown = new Map<string, number>();

export function invalidateRecurringCache(userId: string): void {
  recurringCooldown.delete(userId);
}

/**
 * Processes all active due recurring rules for a user up to today.
 * Prevents duplicates by checking (userId, recurringId, date window) inside a DB transaction.
 * Uses a 60s per-user cooldown unless force=true to avoid redundant DB scans on rapid navigation.
 */
export async function processDueRecurringTransactions(
  userId: string,
  force = false
): Promise<number> {
  const lastRun = recurringCooldown.get(userId) ?? 0;
  if (!force && Date.now() - lastRun < 60_000) {
    return 0;
  }
  recurringCooldown.set(userId, Date.now());

  const db = await getDb();
  const nowEnd = endOfDay(new Date());

  const dueRules = await db
    .collection("recurring_transactions")
    .find({
      userId,
      status: "active",
      nextDueDate: { $lte: nowEnd },
    })
    .toArray();

  let generatedCount = 0;

  for (const rule of dueRules) {
    await withDbTransaction(async (dbSession, txDb) => {
      // Re-read inside transaction to prevent race conditions
      const freshRule = await txDb
        .collection("recurring_transactions")
        .findOne(
          { _id: rule._id, userId, status: "active" },
          { session: dbSession }
        );
      if (!freshRule) return;

      let cursorDate = new Date(freshRule.nextDueDate);
      const endDate = freshRule.endDate ? endOfDay(new Date(freshRule.endDate)) : null;
      let loops = 0;
      const maxCatchup = 12; // Guard against runaway loops on very old dates

      while (cursorDate <= nowEnd && loops < maxCatchup) {
        if (endDate && cursorDate > endDate) {
          await txDb.collection("recurring_transactions").updateOne(
            { _id: freshRule._id, userId },
            { $set: { status: "completed", updatedAt: new Date() } },
            { session: dbSession }
          );
          break;
        }

        // Idempotency check for this exact due day
        const dayStart = startOfDay(cursorDate);
        const dayEnd = endOfDay(cursorDate);
        const alreadyExists = await txDb.collection("transactions").findOne(
          {
            userId,
            recurringId: freshRule._id,
            date: { $gte: dayStart, $lte: dayEnd },
            isDeleted: { $ne: true },
          },
          { session: dbSession }
        );

        if (!alreadyExists) {
          await createTransactionRecord(
            txDb,
            {
              userId,
              title: freshRule.title,
              amountMajor: fromMinorUnits(
                Number(freshRule.amountMinor),
                freshRule.currency ?? "INR"
              ),
              type: freshRule.type,
              categoryId: freshRule.categoryId ? String(freshRule.categoryId) : null,
              subcategory: freshRule.subcategory ?? "",
              accountId: String(freshRule.accountId),
              toAccountId: freshRule.toAccountId ? String(freshRule.toAccountId) : null,
              date: cursorDate,
              paymentMethod: freshRule.paymentMethod ?? "Bank Transfer",
              description: freshRule.description ?? "",
              tags: Array.isArray(freshRule.tags) ? freshRule.tags : [],
              recurringId: freshRule._id as ObjectId,
              auditAction: "generated",
            },
            dbSession
          );
          generatedCount += 1;
        }

        const nextDate = computeNextDueDate(
          cursorDate,
          freshRule.frequency as RecurrenceFrequency,
          freshRule.customIntervalDays
        );

        const nextStatus =
          endDate && nextDate > endDate ? "completed" : "active";

        await txDb.collection("recurring_transactions").updateOne(
          { _id: freshRule._id, userId },
          {
            $set: {
              nextDueDate: nextDate,
              lastGeneratedAt: cursorDate,
              status: nextStatus,
              updatedAt: new Date(),
            },
          },
          { session: dbSession }
        );

        cursorDate = nextDate;
        loops += 1;
        if (nextStatus === "completed") break;
      }
    });
  }

  return generatedCount;
}
