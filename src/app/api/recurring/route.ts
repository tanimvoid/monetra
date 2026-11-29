import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { recurringSchema } from "@/lib/validations";
import { toMinorUnits } from "@/lib/currency";
import { recordAuditLog } from "@/lib/audit";
import { processDueRecurringTransactions } from "@/lib/services/recurring";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  if (req.nextUrl.searchParams.get("processDue") === "true") {
    await processDueRecurringTransactions(userId, true);
  }

  const db = await getDb();
  const [rules, accounts, categories] = await Promise.all([
    db
      .collection("recurring_transactions")
      .find({ userId })
      .sort({ status: 1, nextDueDate: 1 })
      .toArray(),
    db.collection("financial_accounts").find({ userId }).toArray(),
    db.collection("categories").find({ userId }).toArray(),
  ]);

  const accMap = new Map(accounts.map((a) => [a._id.toString(), a]));
  const catMap = new Map(categories.map((c) => [c._id.toString(), c]));

  const recurring = rules.map((r) => {
    const acc = accMap.get(String(r.accountId));
    const toAcc = r.toAccountId ? accMap.get(String(r.toAccountId)) : null;
    const cat = r.categoryId ? catMap.get(String(r.categoryId)) : null;
    return {
      id: r._id.toString(),
      title: r.title,
      amountMinor: r.amountMinor,
      currency: r.currency ?? acc?.currency ?? "INR",
      type: r.type,
      categoryId: r.categoryId ? String(r.categoryId) : null,
      categoryName: cat?.name ?? (r.type === "transfer" ? "Transfer" : "Uncategorized"),
      categoryColor: cat?.color ?? "#475569",
      subcategory: r.subcategory ?? "",
      accountId: String(r.accountId),
      accountName: acc?.name ?? "Account",
      toAccountId: r.toAccountId ? String(r.toAccountId) : null,
      toAccountName: toAcc?.name ?? null,
      paymentMethod: r.paymentMethod ?? "Bank Transfer",
      description: r.description ?? "",
      tags: Array.isArray(r.tags) ? r.tags : [],
      frequency: r.frequency,
      customIntervalDays: r.customIntervalDays ?? null,
      startDate: r.startDate?.toISOString?.(),
      endDate: r.endDate ? r.endDate.toISOString() : null,
      nextDueDate: r.nextDueDate?.toISOString?.(),
      lastGeneratedAt: r.lastGeneratedAt ? r.lastGeneratedAt.toISOString() : null,
      status: r.status ?? "active",
      createdAt: r.createdAt?.toISOString?.(),
      updatedAt: r.updatedAt?.toISOString?.(),
    };
  });

  return NextResponse.json({ recurring });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  if (req.nextUrl.searchParams.get("action") === "process") {
    const generatedCount = await processDueRecurringTransactions(userId, true);
    return NextResponse.json({ generatedCount });
  }

  const body = await req.json().catch(() => null);
  const parsed = recurringSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  if (!ObjectId.isValid(parsed.data.accountId)) {
    return NextResponse.json({ error: "Invalid account ID" }, { status: 400 });
  }

  const db = await getDb();
  const account = await db.collection("financial_accounts").findOne({
    _id: new ObjectId(parsed.data.accountId),
    userId,
  });
  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const startDate = new Date(parsed.data.startDate);
  const endDate = parsed.data.endDate ? new Date(parsed.data.endDate) : null;
  if (isNaN(startDate.getTime())) {
    return NextResponse.json({ error: "Invalid start date" }, { status: 400 });
  }

  const currency = (account.currency ?? "INR").toUpperCase();
  const amountMinor = toMinorUnits(parsed.data.amount, currency);
  const now = new Date();

  const doc = {
    userId,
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
    nextDueDate: startDate,
    lastGeneratedAt: null,
    status: parsed.data.status,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db.collection("recurring_transactions").insertOne(doc);

  await recordAuditLog({
    userId,
    entityType: "recurring",
    entityId: res.insertedId.toString(),
    action: "created",
    summary: `Created ${doc.frequency} recurring ${doc.type} "${doc.title}"`,
    after: { title: doc.title, frequency: doc.frequency, amountMinor },
    db,
  });

  // Immediately generate if startDate <= today and active
  if (doc.status === "active" && startDate <= new Date()) {
    await processDueRecurringTransactions(userId, true);
  }

  return NextResponse.json({ id: res.insertedId.toString() }, { status: 201 });
}
