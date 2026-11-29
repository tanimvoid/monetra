import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { withDbTransaction } from "@/lib/db/mongodb";
import { bulkTransactionActionSchema } from "@/lib/validations";
import {
  applyBalanceDeltas,
  computeBalanceDeltas,
  recalculatePlannedExpenseActual,
} from "@/lib/services/transactions";
import { recordAuditLog } from "@/lib/audit";
import type { TransactionType } from "@/types/finance";

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const body = await req.json().catch(() => null);
  const parsed = bulkTransactionActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const validIds = parsed.data.ids
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  if (validIds.length === 0) {
    return NextResponse.json({ error: "No valid IDs supplied" }, { status: 400 });
  }

  const userId = session.user.id;

  try {
    const result = await withDbTransaction(async (dbSession, db) => {
      if (parsed.data.action === "delete") {
        const docs = await db
          .collection("transactions")
          .find(
            { _id: { $in: validIds }, userId, isDeleted: { $ne: true } },
            { session: dbSession }
          )
          .toArray();

        for (const doc of docs) {
          const deltas = computeBalanceDeltas(
            {
              type: doc.type as TransactionType,
              accountId: doc.accountId as ObjectId,
              toAccountId: doc.toAccountId as ObjectId | null,
              amountMinor: Number(doc.amountMinor),
              toAmountMinor: doc.toAmountMinor ?? null,
            },
            -1
          );
          await applyBalanceDeltas(db, userId, deltas, dbSession);
        }

        const now = new Date();
        await db.collection("transactions").updateMany(
          { _id: { $in: docs.map((d) => d._id) }, userId },
          { $set: { isDeleted: true, deletedAt: now, updatedAt: now } },
          { session: dbSession }
        );

        const affectedPlanIds = Array.from(
          new Set(
            docs
              .map((d) => (d.plannedExpenseId ? String(d.plannedExpenseId) : null))
              .filter((x): x is string => Boolean(x))
          )
        );
        for (const planId of affectedPlanIds) {
          await recalculatePlannedExpenseActual(
            db,
            userId,
            new ObjectId(planId),
            dbSession
          );
        }

        await recordAuditLog({
          userId,
          entityType: "transaction",
          entityId: "bulk",
          action: "deleted",
          summary: `Bulk deleted ${docs.length} transaction(s)`,
          before: { count: docs.length, ids: docs.map((d) => d._id.toString()) },
          db,
          session: dbSession,
        });

        return { affected: docs.length };
      }

      // update_category
      if (!ObjectId.isValid(parsed.data.categoryId)) {
        throw new Error("Invalid category ID");
      }
      const category = await db.collection("categories").findOne(
        { _id: new ObjectId(parsed.data.categoryId), userId },
        { session: dbSession }
      );
      if (!category) {
        throw new Error("Category not found");
      }

      const updateRes = await db.collection("transactions").updateMany(
        {
          _id: { $in: validIds },
          userId,
          isDeleted: { $ne: true },
          type: { $ne: "transfer" },
        },
        {
          $set: {
            categoryId: category._id,
            categorySnapshot: {
              name: category.name,
              color: category.color,
              icon: category.icon,
            },
            subcategory: parsed.data.subcategory ?? "",
            updatedAt: new Date(),
          },
        },
        { session: dbSession }
      );

      await recordAuditLog({
        userId,
        entityType: "transaction",
        entityId: "bulk",
        action: "updated",
        summary: `Bulk updated category to "${category.name}" on ${updateRes.modifiedCount} transaction(s)`,
        after: { categoryName: category.name, count: updateRes.modifiedCount },
        db,
        session: dbSession,
      });

      return { affected: updateRes.modifiedCount };
    });

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bulk operation failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
