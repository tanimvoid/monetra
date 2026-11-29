import Link from "next/link";
import { format } from "date-fns";
import { getPublicShareByToken } from "@/lib/services/shares";
import { formatCurrency } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";

export const dynamic = "force-dynamic";

export default async function PublicSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const share = await getPublicShareByToken(token);

  if (!share) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-sm w-full rounded-lg border bg-card p-6 text-center space-y-3">
          <div className="size-8 mx-auto rounded-md bg-foreground text-background flex items-center justify-center font-mono text-xs font-semibold">
            M
          </div>
          <h1 className="text-base font-semibold">Shared link unavailable</h1>
          <p className="text-xs text-muted-foreground">
            This shared budget link has expired, been revoked, or does not exist.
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

  const periodLabel = format(new Date(share.year, share.month - 1, 1), "MMMM yyyy");
  const { options, totals } = share;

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
                Shared Budget View
              </span>
            </div>
          </div>
          <Badge variant="outline" className="text-xs">
            {periodLabel}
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

        {/* Optional Summary Totals */}
        {totals && (
          <section className="rounded-lg border bg-card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x">
            {share.plannedItems.length > 0 ? (
              <>
                <div className="p-4 space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                    Total Planned
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums">
                    {formatCurrency(totals.plannedExpenseMinor, share.currency)}
                  </p>
                </div>
                <div className="p-4 space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                    Actual Spent
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {totals.plannedSpentMinor !== null
                      ? formatCurrency(totals.plannedSpentMinor, share.currency)
                      : "Hidden"}
                  </p>
                </div>
                <div className="p-4 space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                    Remaining
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                    {totals.plannedRemainingMinor !== null
                      ? formatCurrency(totals.plannedRemainingMinor, share.currency)
                      : "Hidden"}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="p-4 space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                    Total Budgeted
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums">
                    {formatCurrency(totals.budgetTotalMinor, share.currency)}
                  </p>
                </div>
                <div className="p-4 space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                    Spent So Far
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums">
                    {totals.budgetSpentMinor !== null
                      ? formatCurrency(totals.budgetSpentMinor, share.currency)
                      : "Hidden"}
                  </p>
                </div>
                <div className="p-4 space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                    Remaining
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums">
                    {totals.budgetSpentMinor !== null
                      ? formatCurrency(
                          totals.budgetTotalMinor - totals.budgetSpentMinor,
                          share.currency
                        )
                      : "Hidden"}
                  </p>
                </div>
              </>
            )}
          </section>
        )}

        {/* Selected Budgets */}
        {share.budgets.length > 0 && (
          <section className="rounded-lg border bg-card overflow-hidden">
            <div className="px-4 py-3 border-b">
              <h2 className="text-sm font-semibold">Shared Budgets</h2>
            </div>
            <div className="divide-y">
              {share.budgets.map((b) => (
                <div key={b.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-sm">{b.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {b.categoryName ? `Category: ${b.categoryName}` : "Overall Budget"}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-sm">
                      {formatCurrency(b.amountMinor, b.currency)}
                    </span>
                  </div>
                  {options.showSpent && b.percentUsed !== null && b.spentMinor !== null && (
                    <>
                      <Progress value={Math.min(100, b.percentUsed)} className="h-1.5" />
                      <div className="flex justify-between text-[11px] font-mono tabular-nums text-muted-foreground">
                        <span>Spent: {formatCurrency(b.spentMinor, b.currency)}</span>
                        <span>
                          {(b.remainingMinor ?? 0) >= 0
                            ? `${formatCurrency(b.remainingMinor ?? 0, b.currency)} left`
                            : `${formatCurrency(Math.abs(b.remainingMinor ?? 0), b.currency)} over`}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Selected Planned Items */}
        {share.plannedItems.length > 0 && (
          <section className="rounded-lg border bg-card overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <h2 className="text-sm font-semibold">Shared Planned Items</h2>
              <span className="text-xs text-muted-foreground">
                {share.plannedItems.length} item(s)
              </span>
            </div>
            <div className="divide-y">
              {share.plannedItems.map((item) => (
                <div key={item.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="size-2 rounded-full shrink-0"
                          style={{ backgroundColor: item.categoryColor }}
                        />
                        <span className="font-medium text-sm">{item.title}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {item.priority}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {item.categoryName}
                        {item.dueDay ? ` · Due day ${item.dueDay}` : ""}
                      </p>
                      {item.notes && (
                        <p className="text-[11px] text-muted-foreground italic">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    <span className="font-mono tabular-nums font-semibold text-sm shrink-0">
                      {item.type === "income" ? "+" : ""}
                      {formatCurrency(item.amountMinor, item.currency)}
                    </span>
                  </div>

                  {options.showSpent &&
                    item.percentSpent !== null &&
                    item.actualSpentMinor !== null && (
                      <div className="space-y-1">
                        <Progress
                          value={Math.min(100, item.percentSpent)}
                          className="h-1.5"
                        />
                        <div className="flex justify-between text-[11px] font-mono tabular-nums text-muted-foreground">
                          <span>
                            Spent: {formatCurrency(item.actualSpentMinor, item.currency)}
                          </span>
                          <span>
                            {item.status === "converted"
                              ? "Completed"
                              : `${formatCurrency(item.remainingMinor ?? 0, item.currency)} left`}
                          </span>
                        </div>
                      </div>
                    )}
                </div>
              ))}
            </div>
          </section>
        )}

        <footer className="pt-2 text-center text-[11px] text-muted-foreground">
          Read-only snapshot shared via Monetra · Only selected items are visible.
        </footer>
      </main>
    </div>
  );
}
