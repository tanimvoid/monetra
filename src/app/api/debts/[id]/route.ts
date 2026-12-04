import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb, withDbTransaction } from "@/lib/db/mongodb";
import {
  debtSettlementSchema,
  debtSettlementUpdateSchema,
  debtUpdateSchema,
} from "@/lib/validations";
import { toMinorUnits } from "@/lib/currency";
import { recordAuditLog } from "@/lib/audit";
import type { DebtStatus } from "@/types/finance";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid debt ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const body = await req.json().catch(() => null);

  if (body?.action === "record_settlement") {
    const parsed = debtSettlementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const sData = parsed.data;
    const txDate = new Date(sData.date);
    if (isNaN(txDate.getTime())) {
      return NextResponse.json({ error: "Invalid payment date" }, { status: 400 });
    }

    try {
      const result = await withDbTransaction(async (dbSession, db) => {
        const debt = await db
          .collection("debts")
          .findOne({ _id: new ObjectId(id), userId }, { session: dbSession });
        if (!debt) {
          throw new Error("NOT_FOUND");
        }

        const currency = String(debt.currency ?? "INR").toUpperCase();
        const paymentMinor = toMinorUnits(sData.amount, currency);
        if (paymentMinor <= 0) {
          throw new Error("Payment amount must be greater than zero");
        }

        const settlementEntry = {
          id: new ObjectId().toString(),
          amountMinor: paymentMinor,
          accountId: null,
          transactionId: null,
          date: txDate,
          note: sData.note ?? "",
        };

        const nextSettledMinor = Number(debt.settledMinor ?? 0) + paymentMinor;
        const amountMinor = Number(debt.amountMinor ?? 0);
        const nextStatus: DebtStatus =
          nextSettledMinor >= amountMinor ? "settled" : "partial";
        const now = new Date();

        const existingSettlements = Array.isArray(debt.settlements)
          ? debt.settlements
          : [];

        await db.collection("debts").updateOne(
          { _id: debt._id, userId },
          {
            $set: {
              settledMinor: nextSettledMinor,
              status: nextStatus,
              settlements: [...existingSettlements, settlementEntry],
              updatedAt: now,
            },
          },
          { session: dbSession }
        );

        await recordAuditLog({
          userId,
          entityType: "debt",
          entityId: id,
          action: "updated",
          summary: `Recorded ${debt.direction === "receivable" ? "receipt" : "payment"} of ${currency} ${(paymentMinor / 100).toFixed(2)} for "${debt.title}" (${debt.personName})`,
          before: { settledMinor: debt.settledMinor, status: debt.status },
          after: { settledMinor: nextSettledMinor, status: nextStatus },
          db,
          session: dbSession,
        });

        return { settledMinor: nextSettledMinor, status: nextStatus };
      });

      return NextResponse.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to record settlement";
      if (msg === "NOT_FOUND") {
        return NextResponse.json({ error: "Debt not found" }, { status: 404 });
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  if (body?.action === "update_settlement") {
    const parsed = debtSettlementUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const sData = parsed.data;
    const txDate = new Date(sData.date);
    if (isNaN(txDate.getTime())) {
      return NextResponse.json({ error: "Invalid payment date" }, { status: 400 });
    }

    try {
      const result = await withDbTransaction(async (dbSession, db) => {
        const debt = await db
          .collection("debts")
          .findOne({ _id: new ObjectId(id), userId }, { session: dbSession });
        if (!debt) throw new Error("NOT_FOUND");

        const existingSettlements = Array.isArray(debt.settlements)
          ? (debt.settlements as Record<string, unknown>[])
          : [];
        const idx = existingSettlements.findIndex(
          (s) => String(s.id ?? "") === sData.settlementId
        );
        if (idx === -1) throw new Error("SETTLEMENT_NOT_FOUND");

        const currency = String(debt.currency ?? "INR").toUpperCase();
        const nextAmountMinor = toMinorUnits(sData.amount, currency);
        const updatedSettlements = existingSettlements.map((s, i) =>
          i === idx
            ? {
                ...s,
                amountMinor: nextAmountMinor,
                date: txDate,
                note: sData.note ?? "",
              }
            : s
        );

        const nextSettledMinor = updatedSettlements.reduce(
          (sum, s) => sum + Number(s.amountMinor ?? 0),
          0
        );
        const amountMinor = Number(debt.amountMinor ?? 0);
        const nextStatus: DebtStatus =
          debt.status === "forgiven"
            ? "forgiven"
            : nextSettledMinor >= amountMinor
              ? "settled"
              : nextSettledMinor > 0
                ? "partial"
                : "open";

        await db.collection("debts").updateOne(
          { _id: debt._id, userId },
          {
            $set: {
              settlements: updatedSettlements,
              settledMinor: nextSettledMinor,
              status: nextStatus,
              updatedAt: new Date(),
            },
          },
          { session: dbSession }
        );

        await recordAuditLog({
          userId,
          entityType: "debt",
          entityId: id,
          action: "updated",
          summary: `Updated payment on "${debt.title}" (${debt.personName}) to ${currency} ${(nextAmountMinor / 100).toFixed(2)}`,
          db,
          session: dbSession,
        });

        return { settledMinor: nextSettledMinor, status: nextStatus };
      });

      return NextResponse.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update payment";
      if (msg === "NOT_FOUND" || msg === "SETTLEMENT_NOT_FOUND") {
        return NextResponse.json({ error: "Payment record not found" }, { status: 404 });
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  if (body?.action === "delete_settlement") {
    const settlementId = typeof body?.settlementId === "string" ? body.settlementId : "";
    if (!settlementId) {
      return NextResponse.json({ error: "Settlement ID is required" }, { status: 400 });
    }

    try {
      const result = await withDbTransaction(async (dbSession, db) => {
        const debt = await db
          .collection("debts")
          .findOne({ _id: new ObjectId(id), userId }, { session: dbSession });
        if (!debt) throw new Error("NOT_FOUND");

        const existingSettlements = Array.isArray(debt.settlements)
          ? (debt.settlements as Record<string, unknown>[])
          : [];
        const updatedSettlements = existingSettlements.filter(
          (s) => String(s.id ?? "") !== settlementId
        );
        if (updatedSettlements.length === existingSettlements.length) {
          throw new Error("SETTLEMENT_NOT_FOUND");
        }

        const nextSettledMinor = updatedSettlements.reduce(
          (sum, s) => sum + Number(s.amountMinor ?? 0),
          0
        );
        const amountMinor = Number(debt.amountMinor ?? 0);
        const nextStatus: DebtStatus =
          debt.status === "forgiven"
            ? "forgiven"
            : nextSettledMinor >= amountMinor
              ? "settled"
              : nextSettledMinor > 0
                ? "partial"
                : "open";

        await db.collection("debts").updateOne(
          { _id: debt._id, userId },
          {
            $set: {
              settlements: updatedSettlements,
              settledMinor: nextSettledMinor,
              status: nextStatus,
              updatedAt: new Date(),
            },
          },
          { session: dbSession }
        );

        await recordAuditLog({
          userId,
          entityType: "debt",
          entityId: id,
          action: "deleted",
          summary: `Deleted a payment from "${debt.title}" (${debt.personName})`,
          db,
          session: dbSession,
        });

        return { settledMinor: nextSettledMinor, status: nextStatus };
      });

      return NextResponse.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete payment";
      if (msg === "NOT_FOUND" || msg === "SETTLEMENT_NOT_FOUND") {
        return NextResponse.json({ error: "Payment record not found" }, { status: 404 });
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  if (
    body?.action === "mark_settled" ||
    body?.action === "mark_forgiven" ||
    body?.action === "reopen"
  ) {
    const db = await getDb();
    const existing = await db.collection("debts").findOne({
      _id: new ObjectId(id),
      userId,
    });
    if (!existing) {
      return NextResponse.json({ error: "Debt not found" }, { status: 404 });
    }

    let nextStatus: DebtStatus = "open";
    const currentSettled = Number(existing.settledMinor ?? 0);
    const amountMinor = Number(existing.amountMinor ?? 0);
    let nextSettled = currentSettled;
    const existingSettlements = Array.isArray(existing.settlements)
      ? (existing.settlements as Record<string, unknown>[])
      : [];
    let nextSettlements = existingSettlements;

    if (body.action === "mark_settled") {
      nextStatus = "settled";
      const remainingMinor = Math.max(0, amountMinor - currentSettled);
      if (remainingMinor > 0) {
        nextSettlements = [
          ...existingSettlements,
          {
            id: new ObjectId().toString(),
            amountMinor: remainingMinor,
            accountId: null,
            transactionId: null,
            date: new Date(),
            note: "Marked as settled",
          },
        ];
      }
      nextSettled = Math.max(currentSettled, amountMinor);
    } else if (body.action === "mark_forgiven") {
      nextStatus = "forgiven";
    } else {
      nextStatus = nextSettled > 0 ? "partial" : "open";
    }

    await db.collection("debts").updateOne(
      { _id: new ObjectId(id), userId },
      {
        $set: {
          status: nextStatus,
          settledMinor: nextSettled,
          settlements: nextSettlements,
          updatedAt: new Date(),
        },
      }
    );

    await recordAuditLog({
      userId,
      entityType: "debt",
      entityId: id,
      action: "updated",
      summary: `Marked "${existing.title}" (${existing.personName}) as ${nextStatus}`,
      before: { status: existing.status },
      after: { status: nextStatus },
      db,
    });

    return NextResponse.json({ status: nextStatus });
  }

  // Standard field update
  const parsed = debtUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const existing = await db.collection("debts").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Debt not found" }, { status: 404 });
  }

  const data = parsed.data;
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (data.direction !== undefined) updates.direction = data.direction;
  if (data.personName !== undefined) updates.personName = data.personName;
  if (data.contact !== undefined) updates.contact = data.contact;
  if (data.title !== undefined) updates.title = data.title;
  if (data.notes !== undefined) updates.notes = data.notes;
  if (data.dueDate !== undefined) {
    updates.dueDate = data.dueDate ? new Date(data.dueDate) : null;
  }
  if (data.amount !== undefined) {
    const currency = String(existing.currency ?? "INR");
    const newAmountMinor = toMinorUnits(data.amount, currency);
    updates.amountMinor = newAmountMinor;
    const settled = Number(existing.settledMinor ?? 0);
    if (existing.status !== "forgiven") {
      updates.status =
        settled >= newAmountMinor ? "settled" : settled > 0 ? "partial" : "open";
    }
  }

  await db
    .collection("debts")
    .updateOne({ _id: new ObjectId(id), userId }, { $set: updates });

  await recordAuditLog({
    userId,
    entityType: "debt",
    entityId: id,
    action: "updated",
    summary: `Updated debt "${String(updates.title ?? existing.title)}"`,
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
    return NextResponse.json({ error: "Invalid debt ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db.collection("debts").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Debt not found" }, { status: 404 });
  }

  await db.collection("debts").deleteOne({ _id: new ObjectId(id), userId });

  await recordAuditLog({
    userId,
    entityType: "debt",
    entityId: id,
    action: "deleted",
    summary: `Deleted debt "${existing.title}" (${existing.personName})`,
    before: {
      direction: existing.direction,
      personName: existing.personName,
      amountMinor: existing.amountMinor,
    },
    db,
  });

  return NextResponse.json({ deleted: true });
}
