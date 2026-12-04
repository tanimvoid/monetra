import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { addDays } from "date-fns";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { createDebtShareSchema } from "@/lib/validations";
import { recordAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  const personKey = req.nextUrl.searchParams.get("personKey")?.trim().toLowerCase();

  const filter: Record<string, unknown> = { userId };
  if (personKey) {
    filter.personKey = personKey;
  }

  const db = await getDb();
  const docs = await db
    .collection("debt_shares")
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();

  return NextResponse.json({
    shares: docs.map((d) => ({
      id: d._id.toString(),
      token: String(d.token),
      personName: String(d.personName),
      personKey: String(d.personKey),
      title: String(d.title),
      note: String(d.note ?? ""),
      options: {
        showNotes: Boolean(d.options?.showNotes ?? true),
        showTransactions: Boolean(d.options?.showTransactions ?? true),
        showSettled: Boolean(d.options?.showSettled ?? true),
      },
      expiresAt: d.expiresAt ? new Date(d.expiresAt).toISOString() : null,
      isActive: Boolean(d.isActive ?? true),
      viewCount: Number(d.viewCount ?? 0),
      createdAt: d.createdAt?.toISOString?.() ?? new Date().toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const body = await req.json().catch(() => null);
  const parsed = createDebtShareSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const userId = session.user.id;
  const personName = parsed.data.personName.trim();
  const personKey = personName.toLowerCase();

  const db = await getDb();
  const token = crypto.randomBytes(18).toString("base64url");
  const now = new Date();
  const expiresAt = parsed.data.expiresInDays
    ? addDays(now, parsed.data.expiresInDays)
    : null;

  const doc = {
    userId,
    token,
    personName,
    personKey,
    title: parsed.data.title,
    note: parsed.data.note ?? "",
    options: parsed.data.options,
    expiresAt,
    isActive: true,
    viewCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db.collection("debt_shares").insertOne(doc);

  await recordAuditLog({
    userId,
    entityType: "share",
    entityId: res.insertedId.toString(),
    action: "created",
    summary: `Created debt share link for ${personName}: "${parsed.data.title}"`,
    after: {
      personName,
      title: parsed.data.title,
      expiresAt: expiresAt?.toISOString() ?? null,
    },
    db,
  });

  return NextResponse.json(
    {
      id: res.insertedId.toString(),
      token,
      personName,
      personKey,
      title: doc.title,
      note: doc.note,
      options: doc.options,
      expiresAt: expiresAt?.toISOString() ?? null,
      isActive: true,
      viewCount: 0,
      createdAt: now.toISOString(),
    },
    { status: 201 }
  );
}
