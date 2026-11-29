import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb, withDbTransaction } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { transactionSchema } from "@/lib/validations";
import {
  createTransactionRecord,
  serializeTransaction,
} from "@/lib/services/transactions";

export function buildTransactionFilter(userId: string, sp: URLSearchParams) {
  const filter: Record<string, unknown> = {
    userId,
    isDeleted: { $ne: true },
  };

  const search = sp.get("search")?.trim();
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [
      { title: regex },
      { "categorySnapshot.name": regex },
      { subcategory: regex },
      { description: regex },
      { tags: regex },
      { accountNameSnapshot: regex },
      { paymentMethod: regex },
    ];
  }

  const type = sp.get("type");
  if (type && type !== "all") {
    filter.type = type;
  }

  const categoryId = sp.get("categoryId");
  if (categoryId && categoryId !== "all" && ObjectId.isValid(categoryId)) {
    filter.categoryId = new ObjectId(categoryId);
  }

  const accountId = sp.get("accountId");
  if (accountId && accountId !== "all" && ObjectId.isValid(accountId)) {
    const accObjId = new ObjectId(accountId);
    const existingOr = filter.$or;
    if (existingOr) {
      filter.$and = [
        { $or: existingOr },
        { $or: [{ accountId: accObjId }, { toAccountId: accObjId }] },
      ];
      delete filter.$or;
    } else {
      filter.$or = [{ accountId: accObjId }, { toAccountId: accObjId }];
    }
  }

  const paymentMethod = sp.get("paymentMethod");
  if (paymentMethod && paymentMethod !== "all") {
    filter.paymentMethod = paymentMethod;
  }

  const startDate = sp.get("startDate");
  const endDate = sp.get("endDate");
  const year = sp.get("year");
  const month = sp.get("month");

  if (startDate || endDate) {
    const dateRange: Record<string, Date> = {};
    if (startDate) {
      const d = new Date(startDate);
      if (!isNaN(d.getTime())) dateRange.$gte = d;
    }
    if (endDate) {
      const d = new Date(endDate);
      if (!isNaN(d.getTime())) {
        d.setHours(23, 59, 59, 999);
        dateRange.$lte = d;
      }
    }
    if (Object.keys(dateRange).length > 0) {
      filter.date = dateRange;
    }
  } else if (year) {
    const y = parseInt(year, 10);
    if (!isNaN(y)) {
      if (month && month !== "all") {
        const m = parseInt(month, 10);
        if (!isNaN(m) && m >= 1 && m <= 12) {
          const from = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
          const to = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
          filter.date = { $gte: from, $lte: to };
        }
      } else {
        const from = new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0));
        const to = new Date(Date.UTC(y, 11, 31, 23, 59, 59, 999));
        filter.date = { $gte: from, $lte: to };
      }
    }
  }

  return filter;
}

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);
  const db = await getDb();
  const sp = req.nextUrl.searchParams;

  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit") ?? "25", 10) || 25));
  const sortBy = sp.get("sortBy") === "amount" ? "baseAmountMinor" : "date";
  const sortOrder = sp.get("sortOrder") === "asc" ? 1 : -1;

  const filter = buildTransactionFilter(userId, sp);

  const [total, docs, accounts] = await Promise.all([
    db.collection("transactions").countDocuments(filter),
    db
      .collection("transactions")
      .find(filter)
      .sort({ [sortBy]: sortOrder, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    db
      .collection("financial_accounts")
      .find({ userId })
      .project({ name: 1 })
      .toArray(),
  ]);

  const accountMap = new Map<string, string>(
    accounts.map((a) => [a._id.toString(), String(a.name)])
  );

  return NextResponse.json({
    transactions: docs.map((d) =>
      serializeTransaction(d as Record<string, unknown>, accountMap)
    ),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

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
    return NextResponse.json({ error: "Invalid transaction date" }, { status: 400 });
  }

  const userId = session.user.id;
  try {
    const created = await withDbTransaction(async (dbSession, db) => {
      return createTransactionRecord(
        db,
        {
          userId,
          title: parsed.data.title,
          amountMajor: parsed.data.amount,
          type: parsed.data.type,
          categoryId: parsed.data.categoryId,
          subcategory: parsed.data.subcategory,
          accountId: parsed.data.accountId,
          toAccountId: parsed.data.toAccountId,
          date: parsedDate,
          paymentMethod: parsed.data.paymentMethod,
          description: parsed.data.description,
          tags: parsed.data.tags,
          receiptAttachment: parsed.data.receiptAttachment ?? null,
          exchangeRate: parsed.data.exchangeRate,
          plannedExpenseId:
            parsed.data.plannedExpenseId && ObjectId.isValid(parsed.data.plannedExpenseId)
              ? new ObjectId(parsed.data.plannedExpenseId)
              : null,
        },
        dbSession
      );
    });

    return NextResponse.json(
      {
        transaction: serializeTransaction(created as unknown as Record<string, unknown>),
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create transaction";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
