import { NextRequest, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit") ?? "30", 10) || 30));
  const entityType = sp.get("entityType");

  const filter: Record<string, unknown> = { userId };
  if (entityType && entityType !== "all") {
    filter.entityType = entityType;
  }

  const db = await getDb();
  const [total, docs] = await Promise.all([
    db.collection("audit_logs").countDocuments(filter),
    db
      .collection("audit_logs")
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
  ]);

  return NextResponse.json({
    logs: docs.map((d) => ({
      id: d._id.toString(),
      entityType: d.entityType,
      entityId: d.entityId,
      action: d.action,
      summary: d.summary,
      before: d.before ?? null,
      after: d.after ?? null,
      createdAt: d.createdAt?.toISOString?.(),
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
}
