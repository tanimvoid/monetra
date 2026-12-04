import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { recordAuditLog } from "@/lib/audit";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid share ID" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const isActive = Boolean(body?.isActive);

  const db = await getDb();
  const res = await db.collection("debt_shares").findOneAndUpdate(
    { _id: new ObjectId(id), userId: session.user.id },
    { $set: { isActive, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!res) {
    return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  }

  await recordAuditLog({
    userId: session.user.id,
    entityType: "share",
    entityId: id,
    action: "updated",
    summary: `${isActive ? "Activated" : "Paused"} debt share link for ${res.personName}`,
    db,
  });

  return NextResponse.json({ isActive: Boolean(res.isActive) });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid share ID" }, { status: 400 });
  }

  const db = await getDb();
  const existing = await db.collection("debt_shares").findOne({
    _id: new ObjectId(id),
    userId: session.user.id,
  });

  if (!existing) {
    return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  }

  await db.collection("debt_shares").deleteOne({
    _id: new ObjectId(id),
    userId: session.user.id,
  });

  await recordAuditLog({
    userId: session.user.id,
    entityType: "share",
    entityId: id,
    action: "deleted",
    summary: `Revoked debt share link for ${existing.personName}`,
    db,
  });

  return NextResponse.json({ deleted: true });
}
