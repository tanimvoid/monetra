import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { accountUpdateSchema } from "@/lib/validations";
import { recordAuditLog } from "@/lib/audit";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid account ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();
  const account = await db
    .collection("financial_accounts")
    .findOne({ _id: new ObjectId(id), userId });

  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const recentTxns = await db
    .collection("transactions")
    .find({
      userId,
      isDeleted: { $ne: true },
      $or: [
        { accountId: new ObjectId(id) },
        { toAccountId: new ObjectId(id) },
      ],
    })
    .sort({ date: -1, createdAt: -1 })
    .limit(25)
    .toArray();

  return NextResponse.json({
    account: {
      id: account._id.toString(),
      name: account.name,
      type: account.type,
      openingBalanceMinor: account.openingBalanceMinor ?? 0,
      currentBalanceMinor: account.currentBalanceMinor ?? 0,
      currency: account.currency ?? "INR",
      description: account.description ?? "",
      status: account.status ?? "active",
      createdAt: account.createdAt?.toISOString?.(),
      updatedAt: account.updatedAt?.toISOString?.(),
    },
    transactions: recentTxns.map((t) => ({
      id: t._id.toString(),
      title: t.title,
      amountMinor: t.amountMinor,
      currency: t.currency,
      type: t.type,
      date: t.date?.toISOString?.(),
      categoryName: t.categorySnapshot?.name ?? "Transfer",
      paymentMethod: t.paymentMethod,
    })),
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
    return NextResponse.json({ error: "Invalid account ID" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = accountUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db
    .collection("financial_accounts")
    .findOne({ _id: new ObjectId(id), userId });

  if (!existing) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const updates: Record<string, unknown> = {
    ...parsed.data,
    updatedAt: new Date(),
  };
  if (parsed.data.currency) {
    updates.currency = parsed.data.currency.toUpperCase();
  }

  await db
    .collection("financial_accounts")
    .updateOne({ _id: new ObjectId(id), userId }, { $set: updates });

  await recordAuditLog({
    userId,
    entityType: "account",
    entityId: id,
    action: parsed.data.status === "archived" ? "archived" : "updated",
    summary: `Updated account "${parsed.data.name ?? existing.name}"`,
    before: { name: existing.name, type: existing.type, status: existing.status },
    after: updates,
    db,
  });

  const updated = await db
    .collection("financial_accounts")
    .findOne({ _id: new ObjectId(id), userId });

  return NextResponse.json({
    account: {
      id: updated!._id.toString(),
      name: updated!.name,
      type: updated!.type,
      openingBalanceMinor: updated!.openingBalanceMinor ?? 0,
      currentBalanceMinor: updated!.currentBalanceMinor ?? 0,
      currency: updated!.currency ?? "INR",
      description: updated!.description ?? "",
      status: updated!.status ?? "active",
      createdAt: updated!.createdAt?.toISOString?.(),
      updatedAt: updated!.updatedAt?.toISOString?.(),
    },
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid account ID" }, { status: 400 });
  }

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db
    .collection("financial_accounts")
    .findOne({ _id: new ObjectId(id), userId });

  if (!existing) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const txnCount = await db.collection("transactions").countDocuments({
    userId,
    isDeleted: { $ne: true },
    $or: [{ accountId: new ObjectId(id) }, { toAccountId: new ObjectId(id) }],
  });

  if (txnCount > 0) {
    await db
      .collection("financial_accounts")
      .updateOne(
        { _id: new ObjectId(id), userId },
        { $set: { status: "archived", updatedAt: new Date() } }
      );
    await recordAuditLog({
      userId,
      entityType: "account",
      entityId: id,
      action: "archived",
      summary: `Archived account "${existing.name}" (preserved ${txnCount} linked transactions)`,
      before: { status: existing.status },
      after: { status: "archived" },
      db,
    });
    return NextResponse.json({ archived: true, id });
  }

  await db
    .collection("financial_accounts")
    .deleteOne({ _id: new ObjectId(id), userId });

  await recordAuditLog({
    userId,
    entityType: "account",
    entityId: id,
    action: "deleted",
    summary: `Deleted unused account "${existing.name}"`,
    before: { name: existing.name, type: existing.type },
    db,
  });

  return NextResponse.json({ deleted: true, id });
}
