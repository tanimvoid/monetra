import { getDb } from "@/lib/db/mongodb";
import type { DebtDirection, DebtStatus } from "@/types/finance";

export interface PublicSharedDebtItem {
  id: string;
  title: string;
  direction: DebtDirection;
  amountMinor: number;
  settledMinor: number;
  remainingMinor: number;
  percentSettled: number;
  currency: string;
  dueDate: string | null;
  status: DebtStatus;
  notes: string | null;
  createdAt: string;
}

export interface PublicSharedDebtTx {
  id: string;
  title: string;
  eventType: "lent" | "borrowed" | "received" | "paid_back";
  amountMinor: number;
  currency: string;
  date: string;
  note: string | null;
}

export interface PublicDebtSharePayload {
  title: string;
  note: string;
  personName: string;
  currency: string;
  expiresAt: string | null;
  options: {
    showNotes: boolean;
    showTransactions: boolean;
    showSettled: boolean;
  };
  summary: {
    receivableRemainingMinor: number;
    payableRemainingMinor: number;
    netMinor: number;
    lentMinor: number;
    receivedMinor: number;
    borrowedMinor: number;
    paidBackMinor: number;
  };
  debts: PublicSharedDebtItem[];
  transactions: PublicSharedDebtTx[];
}

export async function getPublicDebtShareByToken(
  token: string
): Promise<PublicDebtSharePayload | null> {
  if (!token || token.length < 10) return null;

  const db = await getDb();
  const share = await db.collection("debt_shares").findOne({
    token,
    isActive: true,
  });

  if (!share) return null;
  if (share.expiresAt && new Date(share.expiresAt) < new Date()) {
    return null;
  }

  void db
    .collection("debt_shares")
    .updateOne({ _id: share._id }, { $inc: { viewCount: 1 } });

  const userId = String(share.userId);
  const personKey = String(share.personKey ?? "").trim().toLowerCase();
  const options = {
    showNotes: Boolean(share.options?.showNotes ?? true),
    showTransactions: Boolean(share.options?.showTransactions ?? true),
    showSettled: Boolean(share.options?.showSettled ?? true),
  };

  const [prefs, allUserDebts] = await Promise.all([
    db.collection("user_preferences").findOne({ userId }),
    db
      .collection("debts")
      .find({ userId })
      .sort({ status: 1, dueDate: 1, createdAt: -1 })
      .toArray(),
  ]);

  const currency = String(prefs?.defaultCurrency ?? "INR");
  const matchingDebts = allUserDebts.filter(
    (d) => String(d.personName ?? "").trim().toLowerCase() === personKey
  );

  let receivableRemainingMinor = 0;
  let payableRemainingMinor = 0;
  let lentMinor = 0;
  let receivedMinor = 0;
  let borrowedMinor = 0;
  let paidBackMinor = 0;

  const debts: PublicSharedDebtItem[] = [];
  const transactions: PublicSharedDebtTx[] = [];

  for (const d of matchingDebts) {
    const direction = d.direction as DebtDirection;
    const status = (d.status as DebtStatus) ?? "open";
    const isClosed = status === "settled" || status === "forgiven";
    const amountMinor = Number(d.amountMinor ?? 0);
    const settledMinor = Number(d.settledMinor ?? 0);
    const remainingMinor = isClosed ? 0 : Math.max(0, amountMinor - settledMinor);
    const itemCurrency = String(d.currency ?? currency);
    const percentSettled =
      amountMinor > 0
        ? Math.min(100, Math.round((settledMinor / amountMinor) * 1000) / 10)
        : 0;

    if (!isClosed) {
      if (direction === "receivable") receivableRemainingMinor += remainingMinor;
      else payableRemainingMinor += remainingMinor;
    }

    if (direction === "receivable") lentMinor += amountMinor;
    else borrowedMinor += amountMinor;

    const rawSettlements = Array.isArray(d.settlements)
      ? (d.settlements as Record<string, unknown>[])
      : [];

    for (const s of rawSettlements) {
      const sAmt = Number(s.amountMinor ?? 0);
      if (direction === "receivable") receivedMinor += sAmt;
      else paidBackMinor += sAmt;
    }

    if (!options.showSettled && isClosed) {
      continue;
    }

    const createdIso =
      d.createdAt instanceof Date
        ? d.createdAt.toISOString()
        : String(d.createdAt ?? new Date().toISOString());

    debts.push({
      id: d._id.toString(),
      title: String(d.title ?? ""),
      direction,
      amountMinor,
      settledMinor,
      remainingMinor,
      percentSettled,
      currency: itemCurrency,
      dueDate:
        d.dueDate instanceof Date
          ? d.dueDate.toISOString()
          : d.dueDate
            ? String(d.dueDate)
            : null,
      status,
      notes: options.showNotes ? String(d.notes ?? "") || null : null,
      createdAt: createdIso,
    });

    if (options.showTransactions) {
      transactions.push({
        id: `init-${d._id.toString()}`,
        title: String(d.title ?? ""),
        eventType: direction === "receivable" ? "lent" : "borrowed",
        amountMinor,
        currency: itemCurrency,
        date: createdIso,
        note: options.showNotes ? String(d.notes ?? "") || null : null,
      });

      for (const s of rawSettlements) {
        transactions.push({
          id: `settle-${d._id.toString()}-${String(s.id ?? "")}`,
          title: String(d.title ?? ""),
          eventType: direction === "receivable" ? "received" : "paid_back",
          amountMinor: Number(s.amountMinor ?? 0),
          currency: itemCurrency,
          date:
            s.date instanceof Date
              ? s.date.toISOString()
              : String(s.date ?? new Date().toISOString()),
          note: options.showNotes ? String(s.note ?? "") || null : null,
        });
      }
    }
  }

  transactions.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return {
    title: String(share.title ?? `${share.personName} — Debt Statement`),
    note: String(share.note ?? ""),
    personName: String(share.personName ?? ""),
    currency,
    expiresAt: share.expiresAt ? new Date(share.expiresAt).toISOString() : null,
    options,
    summary: {
      receivableRemainingMinor,
      payableRemainingMinor,
      netMinor: receivableRemainingMinor - payableRemainingMinor,
      lentMinor,
      receivedMinor,
      borrowedMinor,
      paidBackMinor,
    },
    debts,
    transactions,
  };
}
