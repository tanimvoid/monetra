import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { getInitialUserMeta } from "@/lib/services/meta";
import { FinanceProvider } from "@/components/providers/finance-context";
import { AppShell } from "@/components/layout/app-shell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session?.user) {
    redirect("/login");
  }

  const meta = await getInitialUserMeta(session.user.id);

  return (
    <FinanceProvider
      initialAccounts={meta.accounts}
      initialCategories={meta.categories}
      initialPreferences={meta.preferences}
    >
      <AppShell
        user={{
          id: session.user.id,
          name: session.user.name,
          email: session.user.email,
          image: session.user.image,
        }}
      >
        {children}
      </AppShell>
    </FinanceProvider>
  );
}
