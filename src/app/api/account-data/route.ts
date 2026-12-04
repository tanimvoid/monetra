import { NextRequest, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { checkRateLimit } from "@/lib/rate-limit";
import { recordAuditLog } from "@/lib/audit";
import { ensureUserSeeded, invalidateUserSeeded } from "@/lib/seed";

export async function GET() {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  const rl = checkRateLimit(`backup:${userId}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many export requests. Try again shortly." },
      { status: 429 }
    );
  }

  const db = await getDb();
  const [accounts, categories, transactions, budgets, recurring, plannedExpenses, debts, debtShares, preferences, auditLogs] =
    await Promise.all([
      db.collection("financial_accounts").find({ userId }).toArray(),
      db.collection("categories").find({ userId }).toArray(),
      db.collection("transactions").find({ userId }).toArray(),
      db.collection("budgets").find({ userId }).toArray(),
      db.collection("recurring_transactions").find({ userId }).toArray(),
      db.collection("planned_expenses").find({ userId }).toArray(),
      db.collection("debts").find({ userId }).toArray(),
      db.collection("debt_shares").find({ userId }).toArray(),
      db.collection("user_preferences").findOne({ userId }),
      db.collection("audit_logs").find({ userId }).sort({ createdAt: -1 }).limit(1000).toArray(),
    ]);

  const backup = {
    exportedAt: new Date().toISOString(),
    app: "Monetra",
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
    },
    preferences,
    accounts,
    categories,
    transactions,
    budgets,
    recurringTransactions: recurring,
    plannedExpenses,
    debts,
    debtShares,
    auditLogs,
  };

  return new NextResponse(JSON.stringify(backup, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="monetra-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  const rl = checkRateLimit(`clear:${userId}`, 3, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  if (body?.confirmation !== "CLEAR ALL DATA") {
    return NextResponse.json(
      { error: "Explicit confirmation phrase required" },
      { status: 400 }
    );
  }

  const db = await getDb();
  await Promise.all([
    db.collection("transactions").deleteMany({ userId }),
    db.collection("budgets").deleteMany({ userId }),
    db.collection("recurring_transactions").deleteMany({ userId }),
    db.collection("planned_expenses").deleteMany({ userId }),
    db.collection("budget_shares").deleteMany({ userId }),
    db.collection("debt_shares").deleteMany({ userId }),
    db.collection("debts").deleteMany({ userId }),
    db.collection("financial_accounts").deleteMany({ userId }),
    db.collection("categories").deleteMany({ userId }),
    db.collection("audit_logs").deleteMany({ userId }),
  ]);

  invalidateUserSeeded(userId);
  await ensureUserSeeded(userId);
  await recordAuditLog({
    userId,
    entityType: "user",
    entityId: userId,
    action: "deleted",
    summary: "Cleared all financial data and re-initialized default categories and wallet",
    db,
  });

  return NextResponse.json({ cleared: true });
}
