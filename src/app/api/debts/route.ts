import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb, withDbTransaction } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { debtSchema } from "@/lib/validations";
import { toMinorUnits } from "@/lib/currency";
import { recordAuditLog } from "@/lib/audit";
import { createTransactionRecord } from "@/lib/services/transactions";
import type { DebtDirection, DebtDTO, DebtStatus } from "@/types/finance";

function serializeDebt(
  doc: Record<string, unknown>,
  accountMap: Map<string, string>
): DebtDTO {
  const amountMinor = Number(doc.amountMinor ?? 0);
  const settledMinor = Number(doc.settledMinor ?? 0);
  const status = (doc.status as DebtStatus) ?? "open";
  const isClosed = status === "settled" || status === "forgiven";
  const remainingMinor = isClosed ? 0 : Math.max(0, amountMinor - settledMinor);
  const percentSettled =
    amountMinor > 0
      ? Math.min(100, Math.round((settledMinor / amountMinor) * 1000) / 10)
      : 0;

  const accountIdStr = doc.accountId ? String(doc.accountId) : null;
  const rawSettlements = Array.isArray(doc.settlements)
    ? (doc.settlements as Record<string, unknown>[])
    : [];

  return {
    id: String(doc._id),
    direction: doc.direction as DebtDirection,
    personName: String(doc.personName ?? ""),
    contact: String(doc.contact ?? ""),
    title: String(doc.title ?? ""),
    amountMinor,
    settledMinor,
    remainingMinor,
    percentSettled,
    currency: String(doc.currency ?? "INR"),
    dueDate:
      doc.dueDate instanceof Date
        ? doc.dueDate.toISOString()
        : doc.dueDate
          ? String(doc.dueDate)
          : null,
    status,
    accountId: accountIdStr,
    accountName: accountIdStr ? accountMap.get(accountIdStr) ?? null : null,
    initialTransactionId: doc.initialTransactionId
      ? String(doc.initialTransactionId)
      : null,
    notes: String(doc.notes ?? ""),
    settlements: rawSettlements.map((s) => {
      const sAccId = s.accountId ? String(s.accountId) : null;
      return {
        id: String(s.id ?? ""),
        amountMinor: Number(s.amountMinor ?? 0),
        accountId: sAccId,
        accountName: sAccId ? accountMap.get(sAccId) ?? null : null,
        transactionId: s.transactionId ? String(s.transactionId) : null,
        date:
          s.date instanceof Date
            ? s.date.toISOString()
            : String(s.date ?? new Date().toISOString()),
        note: String(s.note ?? ""),
      };
    }),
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

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);
  const db = await getDb();

  const sp = req.nextUrl.searchParams;
  const direction = sp.get("direction");
  const status = sp.get("status");

  const filter: Record<string, unknown> = { userId };
  if (direction === "receivable" || direction === "payable") {
    filter.direction = direction;
  }
  if (status && status !== "all") {
    filter.status = status;
  }

  const [prefs, docs, accounts] = await Promise.all([
    db.collection("user_preferences").findOne({ userId }),
    db.collection("debts").find(filter).sort({ status: 1, dueDate: 1, createdAt: -1 }).toArray(),
    db.collection("financial_accounts").find({ userId }).toArray(),
  ]);

  const accountMap = new Map(accounts.map((a) => [a._id.toString(), String(a.name)]));
  const debts = docs.map((d) => serializeDebt(d as Record<string, unknown>, accountMap));

  // Compute summary across all user debts (unfiltered)
  const allDocs =
    direction || (status && status !== "all")
      ? await db.collection("debts").find({ userId }).toArray()
      : docs;

  let totalReceivableMinor = 0;
  let totalPayableMinor = 0;
  let openCount = 0;
  let overdueCount = 0;
  const now = new Date();

  for (const d of allDocs) {
    const st = (d.status as DebtStatus) ?? "open";
    if (st === "settled" || st === "forgiven") continue;
    const rem = Math.max(0, Number(d.amountMinor ?? 0) - Number(d.settledMinor ?? 0));
    if (d.direction === "receivable") {
      totalReceivableMinor += rem;
    } else {
      totalPayableMinor += rem;
    }
    openCount += 1;
    if (d.dueDate && new Date(d.dueDate as string | Date) < now) {
      overdueCount += 1;
    }
  }

  return NextResponse.json({
    debts,
    summary: {
      currency: prefs?.defaultCurrency ?? "INR",
      totalReceivableMinor,
      totalPayableMinor,
      netBalanceMinor: totalReceivableMinor - totalPayableMinor,
      openCount,
      overdueCount,
    },
  });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);

  const body = await req.json().catch(() => null);
  const parsed = debtSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const dueDate = data.dueDate ? new Date(data.dueDate) : null;
  if (dueDate && isNaN(dueDate.getTime())) {
    return NextResponse.json({ error: "Invalid due date" }, { status: 400 });
  }

  try {
    const created = await withDbTransaction(async (dbSession, db) => {
      const prefs = await db
        .collection("user_preferences")
        .findOne({ userId }, { session: dbSession });
      let currency = String(prefs?.defaultCurrency ?? "INR").toUpperCase();
      let accountObjId: ObjectId | null = null;

      if (data.accountId && ObjectId.isValid(data.accountId)) {
        const acc = await db
          .collection("financial_accounts")
          .findOne({ _id: new ObjectId(data.accountId), userId }, { session: dbSession });
        if (!acc) {
          throw new Error("Account not found");
        }
        accountObjId = acc._id;
        currency = String(acc.currency ?? currency).toUpperCase();
      }

      const amountMinor = toMinorUnits(data.amount, currency);
      let initialTransactionId: ObjectId | null = null;

      if (data.recordInitialTransaction && accountObjId) {
        const txType = data.direction === "receivable" ? "expense" : "income";
        let catId = data.categoryId;
        if (!catId || !ObjectId.isValid(catId)) {
          const fallbackCat = await db.collection("categories").findOne(
            { userId, type: txType, isArchived: { $ne: true } },
            { session: dbSession, sort: { name: 1 } }
          );
          if (!fallbackCat) {
            throw new Error("No active category found for initial transaction");
          }
          catId = fallbackCat._id.toString();
        }

        const tx = await createTransactionRecord(
          db,
          {
            userId,
            title:
              data.direction === "receivable"
                ? `Lent to ${data.personName}: ${data.title}`
                : `Borrowed from ${data.personName}: ${data.title}`,
            amountMajor: data.amount,
            type: txType,
            categoryId: catId,
            accountId: accountObjId.toString(),
            date: new Date(),
            paymentMethod: "Bank Transfer",
            description: data.notes ?? "",
            tags: ["debt", data.direction],
          },
          dbSession
        );
        initialTransactionId = new ObjectId(tx.id);
      }

      const now = new Date();
      const doc = {
        userId,
        direction: data.direction,
        personName: data.personName,
        contact: data.contact ?? "",
        title: data.title,
        amountMinor,
        settledMinor: 0,
        currency,
        dueDate,
        status: "open" as DebtStatus,
        accountId: accountObjId,
        initialTransactionId,
        notes: data.notes ?? "",
        settlements: [],
        createdAt: now,
        updatedAt: now,
      };

      const res = await db.collection("debts").insertOne(doc, { session: dbSession });

      await recordAuditLog({
        userId,
        entityType: "debt",
        entityId: res.insertedId.toString(),
        action: "created",
        summary: `Added ${data.direction === "receivable" ? "receivable from" : "payable to"} ${data.personName}: "${data.title}" (${currency} ${(amountMinor / 100).toFixed(2)})`,
        after: {
          direction: doc.direction,
          personName: doc.personName,
          title: doc.title,
          amountMinor: doc.amountMinor,
          currency: doc.currency,
        },
        db,
        session: dbSession,
      });

      return { id: res.insertedId.toString() };
    });

    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create debt";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
