import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb, withDbTransaction } from "@/lib/db/mongodb";
import { plannedExpenseSchema } from "@/lib/validations";
import { fromMinorUnits, toMinorUnits } from "@/lib/currency";
import {
  createTransactionRecord,
  serializeTransaction,
} from "@/lib/services/transactions";
import { recordAuditLog } from "@/lib/audit";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid planned item ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();

  const [txns, accounts] = await Promise.all([
    db
      .collection("transactions")
      .find({
        userId,
        plannedExpenseId: new ObjectId(id),
        isDeleted: { $ne: true },
      })
      .sort({ date: -1, createdAt: -1 })
      .toArray(),
    db.collection("financial_accounts").find({ userId }).project({ name: 1 }).toArray(),
  ]);

  const accMap = new Map(accounts.map((a) => [a._id.toString(), String(a.name)]));
  return NextResponse.json({
    transactions: txns.map((d) =>
      serializeTransaction(d as Record<string, unknown>, accMap)
    ),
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
    return NextResponse.json({ error: "Invalid planned item ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const body = await req.json().catch(() => null);

  // Record a partial or full spend from the planned item, creating a real transaction
  if (body?.action === "convert" || body?.action === "record_spend") {
    try {
      const result = await withDbTransaction(async (dbSession, db) => {
        const planned = await db
          .collection("planned_expenses")
          .findOne({ _id: new ObjectId(id), userId }, { session: dbSession });

        if (!planned) throw new Error("NOT_FOUND");

        const targetAccountId =
          body?.accountId && ObjectId.isValid(body.accountId)
            ? body.accountId
            : planned.accountId
            ? String(planned.accountId)
            : null;

        let fallbackAccountId = targetAccountId;
        if (!fallbackAccountId) {
          const firstActiveAcc = await db
            .collection("financial_accounts")
            .findOne({ userId, status: "active" }, { session: dbSession });
          if (!firstActiveAcc) {
            throw new Error("Create an active account first");
          }
          fallbackAccountId = firstActiveAcc._id.toString();
        }

        let categoryIdStr = planned.categoryId ? String(planned.categoryId) : null;
        if (!categoryIdStr) {
          const fallbackCat = await db.collection("categories").findOne(
            {
              userId,
              type: planned.type === "income" ? "income" : "expense",
              isArchived: { $ne: true },
            },
            { session: dbSession }
          );
          categoryIdStr = fallbackCat ? fallbackCat._id.toString() : null;
        }

        const remainingMinor = Math.max(
          0,
          Number(planned.amountMinor ?? 0) - Number(planned.actualSpentMinor ?? 0)
        );
        const amountMajor =
          typeof body?.amount === "number" && body.amount > 0
            ? body.amount
            : fromMinorUnits(
                remainingMinor > 0 ? remainingMinor : Number(planned.amountMinor),
                planned.currency ?? "INR"
              );

        if (amountMajor <= 0) {
          throw new Error("Enter a positive amount to record");
        }

        const txTitle =
          typeof body?.title === "string" && body.title.trim()
            ? body.title.trim()
            : planned.title;

        const createdTx = await createTransactionRecord(
          db,
          {
            userId,
            title: txTitle,
            amountMajor,
            type: planned.type === "income" ? "income" : "expense",
            categoryId: categoryIdStr,
            subcategory: planned.subcategory ?? "",
            accountId: fallbackAccountId,
            date: body?.date ? new Date(body.date) : new Date(),
            paymentMethod: body?.paymentMethod || "Cash",
            description:
              typeof body?.notes === "string" && body.notes.trim()
                ? body.notes.trim()
                : planned.notes
                ? `${planned.notes} (From Monthly Planner)`
                : "Recorded from Monthly Planner",
            tags: ["planned"],
            plannedExpenseId: planned._id as ObjectId,
            markPlanCompleted: Boolean(body?.markCompleted),
          },
          dbSession
        );

        return { transactionId: createdTx.id };
      });

      return NextResponse.json(result);
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_FOUND") {
        return NextResponse.json({ error: "Planned item not found" }, { status: 404 });
      }
      const msg = err instanceof Error ? err.message : "Failed to record transaction";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  // Toggle completed vs partial/planned without creating a transaction (e.g. finished spending under budget)
  if (body?.action === "toggle_complete") {
    const db = await getDb();
    const existing = await db.collection("planned_expenses").findOne({
      _id: new ObjectId(id),
      userId,
    });
    if (!existing) {
      return NextResponse.json({ error: "Planned item not found" }, { status: 404 });
    }
    const spent = Number(existing.actualSpentMinor ?? 0);
    const nextStatus =
      existing.status === "converted"
        ? spent > 0
          ? "partial"
          : "planned"
        : "converted";

    await db.collection("planned_expenses").updateOne(
      { _id: new ObjectId(id), userId },
      {
        $set: {
          status: nextStatus,
          manuallyCompleted: nextStatus === "converted",
          convertedAt: nextStatus === "converted" ? new Date() : null,
          updatedAt: new Date(),
        },
      }
    );
    return NextResponse.json({ status: nextStatus });
  }

  // Toggle status between planned/partial <-> skipped
  if (body?.action === "toggle_skip") {
    const db = await getDb();
    const existing = await db.collection("planned_expenses").findOne({
      _id: new ObjectId(id),
      userId,
    });
    if (!existing) {
      return NextResponse.json({ error: "Planned item not found" }, { status: 404 });
    }
    const spent = Number(existing.actualSpentMinor ?? 0);
    const nextStatus =
      existing.status === "skipped"
        ? spent > 0
          ? "partial"
          : "planned"
        : "skipped";

    await db.collection("planned_expenses").updateOne(
      { _id: new ObjectId(id), userId },
      { $set: { status: nextStatus, updatedAt: new Date() } }
    );
    return NextResponse.json({ status: nextStatus });
  }

  const parsed = plannedExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const existing = await db.collection("planned_expenses").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Planned item not found" }, { status: 404 });
  }

  const prefs = await db.collection("user_preferences").findOne({ userId });
  let currency = prefs?.defaultCurrency ?? "INR";

  let accountDoc = null;
  if (parsed.data.accountId && ObjectId.isValid(parsed.data.accountId)) {
    accountDoc = await db.collection("financial_accounts").findOne({
      _id: new ObjectId(parsed.data.accountId),
      userId,
    });
    if (accountDoc?.currency) currency = accountDoc.currency;
  }

  let categoryDoc = null;
  if (parsed.data.categoryId && ObjectId.isValid(parsed.data.categoryId)) {
    categoryDoc = await db.collection("categories").findOne({
      _id: new ObjectId(parsed.data.categoryId),
      userId,
    });
  }

  const amountMinor = toMinorUnits(parsed.data.amount, currency);
  const actualSpent = Number(existing.actualSpentMinor ?? 0);
  let nextStatus = existing.status;
  if (existing.status !== "skipped") {
    if (actualSpent >= amountMinor) {
      nextStatus = "converted";
    } else if (actualSpent > 0) {
      nextStatus = "partial";
    } else {
      nextStatus = "planned";
    }
  }

  await db.collection("planned_expenses").updateOne(
    { _id: new ObjectId(id), userId },
    {
      $set: {
        title: parsed.data.title,
        amountMinor,
        currency,
        type: parsed.data.type,
        categoryId: categoryDoc ? categoryDoc._id : null,
        categorySnapshot: categoryDoc
          ? {
              name: categoryDoc.name,
              color: categoryDoc.color,
              icon: categoryDoc.icon,
            }
          : existing.categorySnapshot,
        subcategory: parsed.data.subcategory ?? "",
        accountId: accountDoc ? accountDoc._id : null,
        accountNameSnapshot: accountDoc ? accountDoc.name : null,
        year: parsed.data.year,
        month: parsed.data.month,
        dueDay: parsed.data.dueDay ?? null,
        priority: parsed.data.priority,
        notes: parsed.data.notes ?? "",
        status: nextStatus,
        updatedAt: new Date(),
      },
    }
  );

  await recordAuditLog({
    userId,
    entityType: "planner",
    entityId: id,
    action: "updated",
    summary: `Updated planned item "${parsed.data.title}"`,
    before: { title: existing.title, amountMinor: existing.amountMinor },
    after: { title: parsed.data.title, amountMinor },
    db,
  });

  return NextResponse.json({ updated: true });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid planned item ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db.collection("planned_expenses").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Planned item not found" }, { status: 404 });
  }

  await db
    .collection("planned_expenses")
    .deleteOne({ _id: new ObjectId(id), userId });

  await recordAuditLog({
    userId,
    entityType: "planner",
    entityId: id,
    action: "deleted",
    summary: `Deleted planned item "${existing.title}"`,
    before: { title: existing.title, amountMinor: existing.amountMinor },
    db,
  });

  return NextResponse.json({ deleted: true });
}
