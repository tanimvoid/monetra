import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb, withDbTransaction } from "@/lib/db/mongodb";
import { recurringSchema } from "@/lib/validations";
import { fromMinorUnits, toMinorUnits } from "@/lib/currency";
import { recordAuditLog } from "@/lib/audit";
import { createTransactionRecord, serializeTransaction } from "@/lib/services/transactions";
import { computeNextDueDate } from "@/lib/services/recurring";
import type { RecurrenceFrequency } from "@/types/finance";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid recurring ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();
  const rule = await db.collection("recurring_transactions").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!rule) {
    return NextResponse.json({ error: "Recurring rule not found" }, { status: 404 });
  }

  const history = await db
    .collection("transactions")
    .find({
      userId,
      recurringId: new ObjectId(id),
      isDeleted: { $ne: true },
    })
    .sort({ date: -1 })
    .limit(50)
    .toArray();

  return NextResponse.json({
    history: history.map((d) => serializeTransaction(d as Record<string, unknown>)),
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
    return NextResponse.json({ error: "Invalid recurring ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const body = await req.json().catch(() => null);

  // Quick status toggle or manual trigger
  if (body?.action === "toggle_status") {
    const db = await getDb();
    const existing = await db.collection("recurring_transactions").findOne({
      _id: new ObjectId(id),
      userId,
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const nextStatus = existing.status === "active" ? "paused" : "active";
    await db.collection("recurring_transactions").updateOne(
      { _id: new ObjectId(id), userId },
      { $set: { status: nextStatus, updatedAt: new Date() } }
    );
    await recordAuditLog({
      userId,
      entityType: "recurring",
      entityId: id,
      action: "updated",
      summary: `${nextStatus === "paused" ? "Paused" : "Resumed"} recurring rule "${existing.title}"`,
      before: { status: existing.status },
      after: { status: nextStatus },
      db,
    });
    return NextResponse.json({ status: nextStatus });
  }

  if (body?.action === "generate_now") {
    try {
      await withDbTransaction(async (dbSession, db) => {
        const rule = await db
          .collection("recurring_transactions")
          .findOne({ _id: new ObjectId(id), userId }, { session: dbSession });
        if (!rule) throw new Error("NOT_FOUND");

        const txDate = new Date();
        await createTransactionRecord(
          db,
          {
            userId,
            title: rule.title,
            amountMajor: fromMinorUnits(Number(rule.amountMinor), rule.currency ?? "INR"),
            type: rule.type,
            categoryId: rule.categoryId ? String(rule.categoryId) : null,
            subcategory: rule.subcategory ?? "",
            accountId: String(rule.accountId),
            toAccountId: rule.toAccountId ? String(rule.toAccountId) : null,
            date: txDate,
            paymentMethod: rule.paymentMethod ?? "Bank Transfer",
            description: rule.description ?? "",
            tags: Array.isArray(rule.tags) ? rule.tags : [],
            recurringId: rule._id as ObjectId,
            auditAction: "generated",
          },
          dbSession
        );

        const nextDate = computeNextDueDate(
          new Date(rule.nextDueDate),
          rule.frequency as RecurrenceFrequency,
          rule.customIntervalDays
        );

        await db.collection("recurring_transactions").updateOne(
          { _id: rule._id, userId },
          {
            $set: {
              nextDueDate: nextDate,
              lastGeneratedAt: txDate,
              updatedAt: new Date(),
            },
          },
          { session: dbSession }
        );
      });
      return NextResponse.json({ generated: true });
    } catch {
      return NextResponse.json({ error: "Failed to generate transaction" }, { status: 400 });
    }
  }

  const parsed = recurringSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const existing = await db.collection("recurring_transactions").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const account = await db.collection("financial_accounts").findOne({
    _id: new ObjectId(parsed.data.accountId),
    userId,
  });
  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const currency = (account.currency ?? "INR").toUpperCase();
  const amountMinor = toMinorUnits(parsed.data.amount, currency);
  const startDate = new Date(parsed.data.startDate);
  const endDate = parsed.data.endDate ? new Date(parsed.data.endDate) : null;

  await db.collection("recurring_transactions").updateOne(
    { _id: new ObjectId(id), userId },
    {
      $set: {
        title: parsed.data.title,
        amountMinor,
        currency,
        type: parsed.data.type,
        categoryId:
          parsed.data.categoryId && ObjectId.isValid(parsed.data.categoryId)
            ? new ObjectId(parsed.data.categoryId)
            : null,
        subcategory: parsed.data.subcategory ?? "",
        accountId: account._id,
        toAccountId:
          parsed.data.toAccountId && ObjectId.isValid(parsed.data.toAccountId)
            ? new ObjectId(parsed.data.toAccountId)
            : null,
        paymentMethod: parsed.data.paymentMethod,
        description: parsed.data.description ?? "",
        tags: parsed.data.tags ?? [],
        frequency: parsed.data.frequency,
        customIntervalDays:
          parsed.data.frequency === "custom" ? parsed.data.customIntervalDays ?? 30 : null,
        startDate,
        endDate,
        status: parsed.data.status,
        updatedAt: new Date(),
      },
    }
  );

  await recordAuditLog({
    userId,
    entityType: "recurring",
    entityId: id,
    action: "updated",
    summary: `Updated recurring rule "${parsed.data.title}"`,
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
    return NextResponse.json({ error: "Invalid recurring ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db.collection("recurring_transactions").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await db.collection("recurring_transactions").deleteOne({
    _id: new ObjectId(id),
    userId,
  });

  await recordAuditLog({
    userId,
    entityType: "recurring",
    entityId: id,
    action: "deleted",
    summary: `Deleted recurring rule "${existing.title}"`,
    before: { title: existing.title, frequency: existing.frequency },
    db,
  });

  return NextResponse.json({ deleted: true });
}
