import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession();
  if (session?.user) {
    redirect("/");
  }

  return (
    <div className="min-h-screen bg-background flex flex-col justify-between px-4 py-8 sm:px-6">
      <div className="mx-auto w-full max-w-sm flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="size-7 rounded-md bg-foreground text-background flex items-center justify-center font-mono text-xs font-semibold tracking-tight">
            M
          </div>
          <span className="text-sm font-semibold tracking-tight">Monetra</span>
        </div>
        <span className="text-xs text-muted-foreground">Personal Finance</span>
      </div>

      <main className="mx-auto w-full max-w-sm my-auto py-8">{children}</main>

      <footer className="mx-auto w-full max-w-sm text-center text-xs text-muted-foreground">
        Encrypted sessions · MongoDB persistence
      </footer>
    </div>
  );
}
