import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { withDbTransaction } from "@/lib/db/mongodb";
import { fromMinorUnits } from "@/lib/currency";
import {
  createTransactionRecord,
  serializeTransaction,
} from "@/lib/services/transactions";
import type { TransactionType } from "@/types/finance";

export async function POST(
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
    const created = await withDbTransaction(async (dbSession, db) => {
      const source = await db.collection("transactions").findOne(
        { _id: new ObjectId(id), userId, isDeleted: { $ne: true } },
        { session: dbSession }
      );
      if (!source) {
        throw new Error("NOT_FOUND");
      }

      return createTransactionRecord(
        db,
        {
          userId,
          title: `${source.title} (Copy)`,
          amountMajor: fromMinorUnits(Number(source.amountMinor), source.currency),
          type: source.type as TransactionType,
          categoryId: source.categoryId ? String(source.categoryId) : null,
          subcategory: source.subcategory ?? "",
          accountId: String(source.accountId),
          toAccountId: source.toAccountId ? String(source.toAccountId) : null,
          date: new Date(),
          paymentMethod: source.paymentMethod,
          description: source.description ?? "",
          tags: Array.isArray(source.tags) ? source.tags : [],
          receiptAttachment: null,
        },
        dbSession
      );
    });

    return NextResponse.json(
      {
        transaction: serializeTransaction(
          created as unknown as Record<string, unknown>
        ),
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }
    const msg = err instanceof Error ? err.message : "Failed to duplicate";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
