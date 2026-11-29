import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb, withDbTransaction } from "@/lib/db/mongodb";
import { transactionSchema } from "@/lib/validations";
import { convertMinorUnits, toMinorUnits } from "@/lib/currency";
import {
  applyBalanceDeltas,
  computeBalanceDeltas,
  recalculatePlannedExpenseActual,
  serializeTransaction,
} from "@/lib/services/transactions";
import { recordAuditLog } from "@/lib/audit";
import type { TransactionType } from "@/types/finance";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid transaction ID" }, { status: 400 });
  }

  const db = await getDb();
  const doc = await db.collection("transactions").findOne({
    _id: new ObjectId(id),
    userId: session.user.id,
    isDeleted: { $ne: true },
  });

  if (!doc) {
    return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
  }

  return NextResponse.json({
    transaction: serializeTransaction(doc as Record<string, unknown>),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid transaction ID" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = transactionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const parsedDate = new Date(parsed.data.date);
  if (isNaN(parsedDate.getTime())) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  }

  const userId = session.user.id;

  try {
    const updatedDoc = await withDbTransaction(async (dbSession, db) => {
      const existing = await db.collection("transactions").findOne(
        {
          _id: new ObjectId(id),
          userId,
          isDeleted: { $ne: true },
        },
        { session: dbSession }
      );
      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      const sourceAccount = await db.collection("financial_accounts").findOne(
        { _id: new ObjectId(parsed.data.accountId), userId },
        { session: dbSession }
      );
      if (!sourceAccount) {
        throw new Error("Source account not found");
      }

      let destAccount = null;
      if (parsed.data.type === "transfer") {
        if (!parsed.data.toAccountId || !ObjectId.isValid(parsed.data.toAccountId)) {
          throw new Error("Invalid destination account");
        }
        destAccount = await db.collection("financial_accounts").findOne(
          { _id: new ObjectId(parsed.data.toAccountId), userId },
          { session: dbSession }
        );
        if (!destAccount) {
          throw new Error("Destination account not found");
        }
      }

      let categoryDoc = null;
      if (parsed.data.type !== "transfer") {
        if (!parsed.data.categoryId || !ObjectId.isValid(parsed.data.categoryId)) {
          throw new Error("Valid category is required");
        }
        categoryDoc = await db.collection("categories").findOne(
          { _id: new ObjectId(parsed.data.categoryId), userId },
          { session: dbSession }
        );
        if (!categoryDoc) {
          throw new Error("Category not found");
        }
      }

      // 1. Reverse existing balance effect
      const reverseDeltas = computeBalanceDeltas(
        {
          type: existing.type as TransactionType,
          accountId: existing.accountId as ObjectId,
          toAccountId: existing.toAccountId as ObjectId | null,
          amountMinor: Number(existing.amountMinor),
          toAmountMinor: existing.toAmountMinor ?? null,
        },
        -1
      );
      await applyBalanceDeltas(db, userId, reverseDeltas, dbSession);

      // 2. Compute new amounts
      const prefs = await db
        .collection("user_preferences")
        .findOne({ userId }, { session: dbSession });
      const baseCurrency = (prefs?.defaultCurrency ?? "INR").toUpperCase();
      const currency = (sourceAccount.currency ?? "INR").toUpperCase();
      const amountMinor = toMinorUnits(parsed.data.amount, currency);
      const { convertedMinor: baseAmountMinor, rate } = convertMinorUnits(
        amountMinor,
        currency,
        baseCurrency,
        parsed.data.exchangeRate
      );

      let toAmountMinor: number | null = null;
      if (destAccount) {
        const converted = convertMinorUnits(
          amountMinor,
          currency,
          (destAccount.currency ?? "INR").toUpperCase()
        );
        toAmountMinor = converted.convertedMinor;
      }

      const now = new Date();
      const updates = {
        title: parsed.data.title.trim(),
        amountMinor,
        currency,
        baseAmountMinor,
        baseCurrency,
        exchangeRate: rate,
        type: parsed.data.type,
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
        subcategory: parsed.data.subcategory ?? "",
        accountId: sourceAccount._id,
        accountNameSnapshot: sourceAccount.name,
        toAccountId: destAccount ? destAccount._id : null,
        toAccountNameSnapshot: destAccount ? destAccount.name : null,
        toAmountMinor,
        date: parsedDate,
        paymentMethod: parsed.data.paymentMethod,
        description: parsed.data.description ?? "",
        tags: parsed.data.tags ?? [],
        receiptAttachment:
          parsed.data.receiptAttachment !== undefined
            ? parsed.data.receiptAttachment
            : existing.receiptAttachment ?? null,
        updatedAt: now,
      };

      await db
        .collection("transactions")
        .updateOne(
          { _id: new ObjectId(id), userId },
          { $set: updates },
          { session: dbSession }
        );

      // 3. Apply new balance effect
      const newDeltas = computeBalanceDeltas(
        {
          type: updates.type,
          accountId: updates.accountId,
          toAccountId: updates.toAccountId,
          amountMinor: updates.amountMinor,
          toAmountMinor: updates.toAmountMinor,
        },
        1
      );
      await applyBalanceDeltas(db, userId, newDeltas, dbSession);

      if (existing.plannedExpenseId) {
        await recalculatePlannedExpenseActual(
          db,
          userId,
          existing.plannedExpenseId as ObjectId,
          dbSession
        );
      }

      await recordAuditLog({
        userId,
        entityType: "transaction",
        entityId: id,
        action: "updated",
        summary: `Updated ${updates.type} "${updates.title}"`,
        before: {
          title: existing.title,
          type: existing.type,
          amountMinor: existing.amountMinor,
          category: existing.categorySnapshot?.name,
          date: existing.date?.toISOString?.(),
        },
        after: {
          title: updates.title,
          type: updates.type,
          amountMinor: updates.amountMinor,
          category: updates.categorySnapshot.name,
          date: updates.date.toISOString(),
        },
        db,
        session: dbSession,
      });

      return await db
        .collection("transactions")
        .findOne({ _id: new ObjectId(id), userId }, { session: dbSession });
    });

    return NextResponse.json({
      transaction: serializeTransaction(updatedDoc as Record<string, unknown>),
    });
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }
    const msg = err instanceof Error ? err.message : "Failed to update transaction";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid transaction ID" }, { status: 400 });
  }

  const userId = session.user.id;
  try {
    await withDbTransaction(async (dbSession, db) => {
      const existing = await db.collection("transactions").findOne(
        {
          _id: new ObjectId(id),
          userId,
          isDeleted: { $ne: true },
        },
        { session: dbSession }
      );
      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      const reverseDeltas = computeBalanceDeltas(
        {
          type: existing.type as TransactionType,
          accountId: existing.accountId as ObjectId,
          toAccountId: existing.toAccountId as ObjectId | null,
          amountMinor: Number(existing.amountMinor),
          toAmountMinor: existing.toAmountMinor ?? null,
        },
        -1
      );
      await applyBalanceDeltas(db, userId, reverseDeltas, dbSession);

      await db.collection("transactions").updateOne(
        { _id: new ObjectId(id), userId },
        {
          $set: {
            isDeleted: true,
            deletedAt: new Date(),
            updatedAt: new Date(),
          },
        },
        { session: dbSession }
      );

      if (existing.plannedExpenseId) {
        await recalculatePlannedExpenseActual(
          db,
          userId,
          existing.plannedExpenseId as ObjectId,
          dbSession
        );
      }

      await recordAuditLog({
        userId,
        entityType: "transaction",
        entityId: id,
        action: "deleted",
        summary: `Deleted ${existing.type} "${existing.title}"`,
        before: {
          title: existing.title,
          type: existing.type,
          amountMinor: existing.amountMinor,
          currency: existing.currency,
          category: existing.categorySnapshot?.name,
          date: existing.date?.toISOString?.(),
        },
        db,
        session: dbSession,
      });
    });

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }
    return NextResponse.json(
      { error: "Failed to delete transaction" },
      { status: 500 }
    );
  }
}
