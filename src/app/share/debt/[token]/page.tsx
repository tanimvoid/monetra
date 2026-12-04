import Link from "next/link";
import { format } from "date-fns";
import { getPublicDebtShareByToken } from "@/lib/services/debt-shares";
import { formatCurrency } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "cn";

export const dynamic = "force-dynamic";

export default async function PublicDebtSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const share = await getPublicDebtShareByToken(token);

  if (!share) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-sm w-full rounded-lg border bg-card p-6 text-center space-y-3">
          <div className="size-8 mx-auto rounded-md bg-foreground text-background flex items-center justify-center font-mono text-xs font-semibold">
            M
          </div>
          <h1 className="text-base font-semibold">Shared link unavailable</h1>
          <p className="text-xs text-muted-foreground">
            This shared debt &amp; loan statement link has expired, been revoked, or does not exist.
          </p>
          <Link
            href="/login"
            className="inline-block text-xs font-medium underline underline-offset-4"
          >
            Go to Monetra
          </Link>
        </div>
      </div>
    );
  }

  const { summary, options } = share;

  const getEventBadge = (
    type: "lent" | "borrowed" | "received" | "paid_back"
  ) => {
    switch (type) {
      case "lent":
        return {
          label: "Lent",
          cls: "bg-amber-600/15 text-amber-700 dark:text-amber-400",
          isInflow: false,
        };
      case "borrowed":
        return {
          label: "Borrowed",
          cls: "bg-rose-600/15 text-rose-700 dark:text-rose-400",
          isInflow: true,
        };
      case "received":
        return {
          label: "Received",
          cls: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400",
          isInflow: true,
        };
      case "paid_back":
        return {
          label: "Paid Back",
          cls: "bg-blue-600/15 text-blue-700 dark:text-blue-400",
          isInflow: false,
        };
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card/60">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="size-7 rounded-md bg-foreground text-background flex items-center justify-center font-mono text-xs font-semibold">
              M
            </div>
            <div>
              <span className="text-sm font-semibold tracking-tight">Monetra</span>
              <span className="text-xs text-muted-foreground ml-2">
                Shared Debt &amp; Loan Statement
              </span>
            </div>
          </div>
          <Badge variant="outline" className="text-xs">
            {share.personName}
          </Badge>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-lg font-semibold tracking-tight">{share.title}</h1>
            {share.expiresAt && (
              <span className="text-[11px] text-muted-foreground">
                Expires {format(new Date(share.expiresAt), "dd MMM yyyy")}
              </span>
            )}
          </div>
          {share.note && (
            <p className="text-xs text-muted-foreground">{share.note}</p>
          )}
        </div>

        {/* Summary Strip */}
        <section className="rounded-lg border bg-card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x">
          <div className="p-4 space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
              Receivable Remaining
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(summary.receivableRemainingMinor, share.currency)}
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
              Payable Remaining
            </p>
            <p className="text-lg font-semibold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {formatCurrency(summary.payableRemainingMinor, share.currency)}
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
              {summary.netMinor > 0
                ? "Net Receivable"
                : summary.netMinor < 0
                  ? "Net Payable"
                  : "Net Balance"}
            </p>
            <p
              className={cn(
                "text-lg font-semibold font-mono tabular-nums",
                summary.netMinor > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : summary.netMinor < 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-muted-foreground"
              )}
            >
              {summary.netMinor === 0
                ? "Settled"
                : formatCurrency(Math.abs(summary.netMinor), share.currency)}
            </p>
          </div>
        </section>

        {/* Debts & Loans Entries */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Debts &amp; Loans ({share.debts.length})</h2>
          {share.debts.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-card p-6 text-center text-xs text-muted-foreground">
              No entries to display.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {share.debts.map((d) => {
                const isReceivable = d.direction === "receivable";
                return (
                  <div key={d.id} className="rounded-lg border bg-card p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={isReceivable ? "default" : "secondary"}
                            className={cn(
                              "text-[10px]",
                              isReceivable
                                ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400"
                                : "bg-rose-600/15 text-rose-700 dark:text-rose-400"
                            )}
                          >
                            {isReceivable ? "Receivable" : "Payable"}
                          </Badge>
                          {d.status !== "open" && (
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {d.status}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm font-semibold truncate">{d.title}</p>
                        {d.dueDate && (
                          <p className="text-[11px] text-muted-foreground">
                            Due {format(new Date(d.dueDate), "dd MMM yyyy")}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-sm font-semibold">
                          {formatCurrency(d.remainingMinor, d.currency)}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          of {formatCurrency(d.amountMinor, d.currency)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Progress value={d.percentSettled} className="h-1.5" />
                      <div className="flex justify-between text-[11px] text-muted-foreground">
                        <span>
                          {isReceivable ? "Received" : "Paid"}:{" "}
                          {formatCurrency(d.settledMinor, d.currency)}
                        </span>
                        <span>{d.percentSettled}%</span>
                      </div>
                    </div>

                    {d.notes && (
                      <p className="text-xs text-muted-foreground">{d.notes}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Debt Transactions Table */}
        {options.showTransactions && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold">
              Transactions ({share.transactions.length})
            </h2>
            <div className="rounded-lg border bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="text-xs">Date</TableHead>
                      <TableHead className="text-xs">Title</TableHead>
                      <TableHead className="text-xs">Type</TableHead>
                      {options.showNotes && (
                        <TableHead className="text-xs">Notes</TableHead>
                      )}
                      <TableHead className="text-right text-xs">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {share.transactions.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={options.showNotes ? 5 : 4}
                          className="py-8 text-center text-xs text-muted-foreground"
                        >
                          No transactions recorded yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      share.transactions.map((ev) => {
                        const badge = getEventBadge(ev.eventType);
                        return (
                          <TableRow key={ev.id} className="text-xs">
                            <TableCell className="whitespace-nowrap font-mono tabular-nums text-muted-foreground">
                              {format(new Date(ev.date), "dd MMM yyyy")}
                            </TableCell>
                            <TableCell className="max-w-[200px]">
                              <span className="font-medium truncate block">
                                {ev.title}
                              </span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge className={cn("text-[10px]", badge.cls)}>
                                {badge.label}
                              </Badge>
                            </TableCell>
                            {options.showNotes && (
                              <TableCell className="max-w-[260px] text-muted-foreground">
                                {ev.note ? (
                                  <span className="line-clamp-2">{ev.note}</span>
                                ) : (
                                  <span className="text-muted-foreground/50">—</span>
                                )}
                              </TableCell>
                            )}
                            <TableCell
                              className={cn(
                                "text-right font-mono tabular-nums font-medium whitespace-nowrap",
                                badge.isInflow
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : ""
                              )}
                            >
                              {badge.isInflow ? "+" : "-"}
                              {formatCurrency(ev.amountMinor, ev.currency)}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </section>
        )}

        <footer className="pt-4 border-t text-center text-[11px] text-muted-foreground">
          Read-only live statement generated via Monetra
        </footer>
      </main>
    </div>
  );
}
