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

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db.collection("budget_shares").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const nextActive =
    typeof body?.isActive === "boolean" ? body.isActive : !existing.isActive;

  await db.collection("budget_shares").updateOne(
    { _id: new ObjectId(id), userId },
    { $set: { isActive: nextActive, updatedAt: new Date() } }
  );

  await recordAuditLog({
    userId,
    entityType: "share",
    entityId: id,
    action: "updated",
    summary: `${nextActive ? "Enabled" : "Revoked"} share link "${existing.title}"`,
    db,
  });

  return NextResponse.json({ isActive: nextActive });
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

  const userId = session.user.id;
  const db = await getDb();
  const existing = await db.collection("budget_shares").findOne({
    _id: new ObjectId(id),
    userId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  }

  await db.collection("budget_shares").deleteOne({
    _id: new ObjectId(id),
    userId,
  });

  await recordAuditLog({
    userId,
    entityType: "share",
    entityId: id,
    action: "deleted",
    summary: `Deleted share link "${existing.title}"`,
    db,
  });

  return NextResponse.json({ deleted: true });
}
