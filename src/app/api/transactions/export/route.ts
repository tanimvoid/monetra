import { NextRequest, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getDb } from "@/lib/db/mongodb";
import { buildTransactionFilter } from "@/app/api/transactions/route";
import { fromMinorUnits } from "@/lib/currency";
import { format } from "date-fns";

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  const userId = session.user.id;
  const db = await getDb();
  const filter = buildTransactionFilter(userId, req.nextUrl.searchParams);

  const [docs, accounts] = await Promise.all([
    db
      .collection("transactions")
      .find(filter)
      .sort({ date: -1, createdAt: -1 })
      .limit(10000)
      .toArray(),
    db
      .collection("financial_accounts")
      .find({ userId })
      .project({ name: 1 })
      .toArray(),
  ]);

  const accountMap = new Map(accounts.map((a) => [a._id.toString(), String(a.name)]));

  const headers = [
    "Date",
    "Title",
    "Type",
    "Amount",
    "Currency",
    "Category",
    "Subcategory",
    "Account",
    "Destination Account",
    "Payment Method",
    "Tags",
    "Notes",
  ];

  const rows = docs.map((d) => {
    const dateStr =
      d.date instanceof Date ? format(d.date, "yyyy-MM-dd") : String(d.date);
    const amountMajor = fromMinorUnits(Number(d.amountMinor ?? 0), d.currency);
    const accName = accountMap.get(String(d.accountId)) ?? d.accountNameSnapshot ?? "";
    const toAccName = d.toAccountId
      ? accountMap.get(String(d.toAccountId)) ?? d.toAccountNameSnapshot ?? ""
      : "";
    return [
      dateStr,
      String(d.title ?? ""),
      String(d.type ?? ""),
      amountMajor.toFixed(2),
      String(d.currency ?? "INR"),
      String(d.categorySnapshot?.name ?? "Transfer"),
      String(d.subcategory ?? ""),
      String(accName),
      String(toAccName),
      String(d.paymentMethod ?? ""),
      Array.isArray(d.tags) ? d.tags.join("; ") : "",
      String(d.description ?? ""),
    ]
      .map(csvEscape)
      .join(",");
  });

  const csv = [headers.join(","), ...rows].join("\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="monetra-transactions-${format(new Date(), "yyyy-MM-dd")}.csv"`,
    },
  });
}
