import { NextRequest, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { ensureUserSeeded } from "@/lib/seed";
import { accountSchema } from "@/lib/validations";
import { toMinorUnits } from "@/lib/currency";
import { recordAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  await ensureUserSeeded(userId);
  const db = await getDb();

  const includeArchived =
    req.nextUrl.searchParams.get("includeArchived") !== "false";

  const filter: Record<string, unknown> = { userId };
  if (!includeArchived) {
    filter.status = "active";
  }

  const docs = await db
    .collection("financial_accounts")
    .find(filter)
    .sort({ status: 1, createdAt: 1 })
    .toArray();

  const accounts = docs.map((doc) => ({
    id: doc._id.toString(),
    name: doc.name,
    type: doc.type,
    openingBalanceMinor: doc.openingBalanceMinor ?? 0,
    currentBalanceMinor: doc.currentBalanceMinor ?? 0,
    currency: doc.currency ?? "INR",
    description: doc.description ?? "",
    status: doc.status ?? "active",
    createdAt: doc.createdAt?.toISOString?.() ?? new Date().toISOString(),
    updatedAt: doc.updatedAt?.toISOString?.() ?? new Date().toISOString(),
  }));

  return NextResponse.json({ accounts });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const body = await req.json().catch(() => null);
  const parsed = accountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const userId = session.user.id;
  const db = await getDb();
  const now = new Date();
  const currency = parsed.data.currency.toUpperCase();
  const openingBalanceMinor = toMinorUnits(parsed.data.openingBalance, currency);

  const doc = {
    userId,
    name: parsed.data.name,
    type: parsed.data.type,
    openingBalanceMinor,
    currentBalanceMinor: openingBalanceMinor,
    currency,
    description: parsed.data.description ?? "",
    status: "active",
    createdAt: now,
    updatedAt: now,
  };

  const res = await db.collection("financial_accounts").insertOne(doc);

  await recordAuditLog({
    userId,
    entityType: "account",
    entityId: res.insertedId.toString(),
    action: "created",
    summary: `Created ${parsed.data.type} account "${parsed.data.name}"`,
    after: {
      name: doc.name,
      type: doc.type,
      currency: doc.currency,
      openingBalanceMinor: doc.openingBalanceMinor,
    },
    db,
  });

  return NextResponse.json(
    {
      account: {
        id: res.insertedId.toString(),
        ...doc,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    },
    { status: 201 }
  );
}
