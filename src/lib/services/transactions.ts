import { ClientSession, Db, ObjectId } from "mongodb";
import { convertMinorUnits, toMinorUnits } from "@/lib/currency";
import { recordAuditLog } from "@/lib/audit";
import type { TransactionDTO, TransactionType } from "@/types/finance";

export interface BalanceDelta {
  accountId: ObjectId;
  deltaMinor: number;
}

/**
 * Computes account balance deltas for creating (sign = 1) or reversing (sign = -1) a transaction.
 */
export function computeBalanceDeltas(
  txn: {
    type: TransactionType;
    accountId: ObjectId;
    toAccountId?: ObjectId | null;
    amountMinor: number;
    toAmountMinor?: number | null;
  },
  sign: 1 | -1
): BalanceDelta[] {
  const deltas: BalanceDelta[] = [];
  if (txn.type === "expense") {
    deltas.push({ accountId: txn.accountId, deltaMinor: -txn.amountMinor * sign });
  } else if (txn.type === "income" || txn.type === "refund") {
    deltas.push({ accountId: txn.accountId, deltaMinor: txn.amountMinor * sign });
  } else if (txn.type === "transfer") {
    deltas.push({ accountId: txn.accountId, deltaMinor: -txn.amountMinor * sign });
    if (txn.toAccountId) {
      const creditMinor = txn.toAmountMinor ?? txn.amountMinor;
      deltas.push({ accountId: txn.toAccountId, deltaMinor: creditMinor * sign });
    }
  }
  return deltas;
}

export async function applyBalanceDeltas(
  db: Db,
  userId: string,
  deltas: BalanceDelta[],
  session?: ClientSession
): Promise<void> {
  const now = new Date();
  for (const d of deltas) {
    if (d.deltaMinor === 0) continue;
    await db.collection("financial_accounts").updateOne(
      { _id: d.accountId, userId },
      {
        $inc: { currentBalanceMinor: d.deltaMinor },
        $set: { updatedAt: now },
      },
      session ? { session } : undefined
    );
  }
}

export interface CreateTransactionInput {
  userId: string;
  title: string;
  amountMajor: number;
  type: TransactionType;
  categoryId?: string | null;
  subcategory?: string;
  accountId: string;
  toAccountId?: string | null;
  date: Date;
  paymentMethod: string;
  description?: string;
  tags?: string[];
  receiptAttachment?: {
    name: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  } | null;
  exchangeRate?: number;
  recurringId?: ObjectId | null;
  plannedExpenseId?: ObjectId | null;
  markPlanCompleted?: boolean;
  auditAction?: "created" | "generated";
}

export async function createTransactionRecord(
  db: Db,
  input: CreateTransactionInput,
  session?: ClientSession
) {
  if (!ObjectId.isValid(input.accountId)) {
    throw new Error("Invalid source account ID");
  }
  const sourceAccount = await db.collection("financial_accounts").findOne(
    { _id: new ObjectId(input.accountId), userId: input.userId },
    session ? { session } : undefined
  );
  if (!sourceAccount) {
    throw new Error("Source account not found");
  }

  let destAccount = null;
  if (input.type === "transfer") {
    if (!input.toAccountId || !ObjectId.isValid(input.toAccountId)) {
      throw new Error("Invalid destination account ID");
    }
    if (input.toAccountId === input.accountId) {
      throw new Error("Source and destination accounts must differ");
    }
    destAccount = await db.collection("financial_accounts").findOne(
      { _id: new ObjectId(input.toAccountId), userId: input.userId },
      session ? { session } : undefined
    );
    if (!destAccount) {
      throw new Error("Destination account not found");
    }
  }

  let categoryDoc = null;
  if (input.type !== "transfer") {
    if (!input.categoryId || !ObjectId.isValid(input.categoryId)) {
      throw new Error("Valid category is required");
    }
    categoryDoc = await db.collection("categories").findOne(
      { _id: new ObjectId(input.categoryId), userId: input.userId },
      session ? { session } : undefined
    );
    if (!categoryDoc) {
      throw new Error("Category not found");
    }
  }

  const prefs = await db
    .collection("user_preferences")
    .findOne({ userId: input.userId }, session ? { session } : undefined);
  const baseCurrency = (prefs?.defaultCurrency ?? "INR").toUpperCase();
  const currency = (sourceAccount.currency ?? "INR").toUpperCase();
  const amountMinor = toMinorUnits(input.amountMajor, currency);

  const { convertedMinor: baseAmountMinor, rate } = convertMinorUnits(
    amountMinor,
    currency,
    baseCurrency,
    input.exchangeRate
  );

  let toAmountMinor: number | null = null;
  if (destAccount) {
    const destCurrency = (destAccount.currency ?? "INR").toUpperCase();
    const converted = convertMinorUnits(amountMinor, currency, destCurrency);
    toAmountMinor = converted.convertedMinor;
  }

  const now = new Date();
  const doc = {
    userId: input.userId,
    title: input.title.trim(),
    amountMinor,
    currency,
    baseAmountMinor,
    baseCurrency,
    exchangeRate: rate,
    type: input.type,
    categoryId: categoryDoc ? categoryDoc._id : null,
    categorySnapshot: categoryDoc
      ? {
          name: categoryDoc.name,
          color: categoryDoc.color,
          icon: categoryDoc.icon,
        }
      : {
          name: "Transfer",
          color: "#475569",
          icon: "ArrowLeftRight",
        },
    subcategory: input.subcategory ?? "",
    accountId: sourceAccount._id,
    accountNameSnapshot: sourceAccount.name,
    toAccountId: destAccount ? destAccount._id : null,
    toAccountNameSnapshot: destAccount ? destAccount.name : null,
    toAmountMinor,
    date: input.date,
    paymentMethod: input.paymentMethod,
    description: input.description ?? "",
    tags: input.tags ?? [],
    receiptAttachment: input.receiptAttachment ?? null,
    recurringId: input.recurringId ?? null,
    plannedExpenseId: input.plannedExpenseId ?? null,
    isDeleted: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db
    .collection("transactions")
    .insertOne(doc, session ? { session } : undefined);

  if (input.plannedExpenseId) {
    const planDoc = await db.collection("planned_expenses").findOne(
      { _id: input.plannedExpenseId, userId: input.userId },
      session ? { session } : undefined
    );
    if (planDoc) {
      const nextSpent = Number(planDoc.actualSpentMinor ?? 0) + amountMinor;
      const isDone =
        Boolean(input.markPlanCompleted) ||
        nextSpent >= Number(planDoc.amountMinor ?? 0);
      await db.collection("planned_expenses").updateOne(
        { _id: planDoc._id, userId: input.userId },
        {
          $set: {
            actualSpentMinor: nextSpent,
            status: isDone ? "converted" : "partial",
            manuallyCompleted: Boolean(input.markPlanCompleted) || Boolean(planDoc.manuallyCompleted),
            convertedTransactionId: res.insertedId,
            convertedAt: isDone ? now : planDoc.convertedAt ?? null,
            updatedAt: now,
          },
          $addToSet: {
            linkedTransactionIds: res.insertedId,
          },
        },
        session ? { session } : undefined
      );
    }
  }

  const deltas = computeBalanceDeltas(
    {
      type: doc.type,
      accountId: doc.accountId,
      toAccountId: doc.toAccountId,
      amountMinor: doc.amountMinor,
      toAmountMinor: doc.toAmountMinor,
    },
    1
  );
  await applyBalanceDeltas(db, input.userId, deltas, session);

  await recordAuditLog({
    userId: input.userId,
    entityType: "transaction",
    entityId: res.insertedId.toString(),
    action: input.auditAction ?? "created",
    summary: `${input.auditAction === "generated" ? "Auto-generated" : "Created"} ${doc.type} "${doc.title}" (${currency} ${(amountMinor / 100).toFixed(2)})`,
    after: {
      title: doc.title,
      type: doc.type,
      amountMinor: doc.amountMinor,
      currency: doc.currency,
      category: doc.categorySnapshot.name,
      account: doc.accountNameSnapshot,
      date: doc.date.toISOString(),
    },
    db,
    session,
  });

  return {
    id: res.insertedId.toString(),
    ...doc,
  };
}

export async function recalculatePlannedExpenseActual(
  db: Db,
  userId: string,
  plannedExpenseId: ObjectId,
  session?: ClientSession
): Promise<void> {
  const planDoc = await db.collection("planned_expenses").findOne(
    { _id: plannedExpenseId, userId },
    session ? { session } : undefined
  );
  if (!planDoc) return;

  const linkedTxns = await db
    .collection("transactions")
    .find(
      { userId, plannedExpenseId, isDeleted: { $ne: true } },
      session ? { session } : undefined
    )
    .project({ _id: 1, amountMinor: 1 })
    .toArray();

  const totalSpentMinor = linkedTxns.reduce(
    (s, t) => s + Number(t.amountMinor ?? 0),
    0
  );
  const linkedIds = linkedTxns.map((t) => t._id);
  const targetMinor = Number(planDoc.amountMinor ?? 0);

  let nextStatus = planDoc.status;
  if (planDoc.status !== "skipped") {
    if (totalSpentMinor >= targetMinor && targetMinor > 0) {
      nextStatus = "converted";
    } else if (totalSpentMinor > 0) {
      nextStatus = planDoc.manuallyCompleted ? "converted" : "partial";
    } else {
      nextStatus = planDoc.manuallyCompleted ? "converted" : "planned";
    }
  }

  await db.collection("planned_expenses").updateOne(
    { _id: plannedExpenseId, userId },
    {
      $set: {
        actualSpentMinor: totalSpentMinor,
        linkedTransactionIds: linkedIds,
        status: nextStatus,
        convertedTransactionId: linkedIds[linkedIds.length - 1] ?? null,
        updatedAt: new Date(),
      },
    },
    session ? { session } : undefined
  );
}

export function serializeTransaction(
  doc: Record<string, unknown>,
  accountMap?: Map<string, string>
): TransactionDTO {
  const accountIdStr = doc.accountId ? String(doc.accountId) : "";
  const toAccountIdStr = doc.toAccountId ? String(doc.toAccountId) : null;
  const catSnap = (doc.categorySnapshot as Record<string, string> | undefined) ?? {
    name: "Uncategorized",
    color: "#64748B",
    icon: "CircleDot",
  };

  return {
    id: String(doc._id),
    title: String(doc.title ?? ""),
    amountMinor: Number(doc.amountMinor ?? 0),
    currency: String(doc.currency ?? "INR"),
    baseAmountMinor: Number(doc.baseAmountMinor ?? doc.amountMinor ?? 0),
    baseCurrency: String(doc.baseCurrency ?? doc.currency ?? "INR"),
    exchangeRate: Number(doc.exchangeRate ?? 1),
    type: doc.type as TransactionType,
    categoryId: doc.categoryId ? String(doc.categoryId) : null,
    categoryName: catSnap.name ?? "Uncategorized",
    categoryColor: catSnap.color ?? "#64748B",
    categoryIcon: catSnap.icon ?? "CircleDot",
    subcategory: String(doc.subcategory ?? ""),
    accountId: accountIdStr,
    accountName:
      accountMap?.get(accountIdStr) ??
      String(doc.accountNameSnapshot ?? "Account"),
    toAccountId: toAccountIdStr,
    toAccountName: toAccountIdStr
      ? accountMap?.get(toAccountIdStr) ??
        String(doc.toAccountNameSnapshot ?? "Account")
      : null,
    date:
      doc.date instanceof Date
        ? doc.date.toISOString()
        : String(doc.date ?? new Date().toISOString()),
    paymentMethod: String(doc.paymentMethod ?? ""),
    description: String(doc.description ?? ""),
    tags: Array.isArray(doc.tags) ? (doc.tags as string[]) : [],
    receiptAttachment:
      (doc.receiptAttachment as TransactionDTO["receiptAttachment"]) ?? null,
    recurringId: doc.recurringId ? String(doc.recurringId) : null,
    plannedExpenseId: doc.plannedExpenseId ? String(doc.plannedExpenseId) : null,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt ?? new Date().toISOString()),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt ?? new Date().toISOString()),
  };
}
