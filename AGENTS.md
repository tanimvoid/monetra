<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Monetra — Agent Guide

Monetra is a full-stack personal finance & expense management web application built with **Next.js 16 (App Router, Turbopack, React 19 + React Compiler)**, **TypeScript**, **Tailwind CSS v4**, **shadcn/ui (`base-nova` / `@base-ui/react`)**, **Better Auth**, **MongoDB (official driver)**, **Recharts**, and **Zod v4**.

## Commands

- `npm run dev` — Start Next.js dev server (`next dev`)
- `npm run build` — Production build (`next build`)
- `npm run start` — Start production server (`next start`)
- `npm run lint` — Run ESLint (`eslint`)

Path alias: `@/*` resolves to `./src/*` (see `tsconfig.json`).

## Environment Variables

Required in `.env` (see `.env.example`):
- `MONGODB_URI` — MongoDB connection string (replica set required for `withDbTransaction`)
- `MONGODB_DB` — Database name (defaults to `monetra`)
- `BETTER_AUTH_SECRET` — Better Auth secret
- `BETTER_AUTH_URL` — Base URL (e.g. `http://localhost:3000`; falls back to `VERCEL_URL` on Vercel)

## Architecture & Directory Map

- `src/proxy.ts` — Next.js 16 request proxy (replaces `middleware.ts`). Optimistically redirects unauthenticated requests without a Better Auth session cookie to `/login` for non-public routes (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/share`). Never redirect away from auth pages based solely on cookie presence.
- `src/app/(auth)/` — Auth pages (`login`, `register`, `forgot-password`, `reset-password`).
- `src/app/(dashboard)/` — Authenticated app shell (`layout.tsx` validates session via `getServerSession()`, loads initial user metadata via `getInitialUserMeta()`, and wraps children in `FinanceProvider` + `AppShell`). Pages: `/` (Dashboard), `/transactions`, `/planner`, `/budgets`, `/categories`, `/accounts`, `/recurring`, `/debts`, `/debts/transactions`, `/analytics`, `/reports`, `/settings`.
- `src/app/share/[token]/page.tsx` — Public read-only shared budget/planner view (and `src/app/share/debt/[token]/page.tsx` for per-person debt & loan statements).
- `src/app/api/` — Route Handlers:
  - `auth/[...all]` — Better Auth catch-all handler
  - `accounts`, `accounts/[id]`, `account-data` (JSON backup export & `CLEAR ALL DATA` reset)
  - `categories`, `categories/[id]`
  - `transactions`, `transactions/[id]`, `transactions/[id]/duplicate`, `transactions/bulk`, `transactions/export`
  - `budgets`, `budgets/[id]`
  - `planner`, `planner/[id]`
  - `recurring`, `recurring/[id]`
  - `debts`, `debts/[id]`
  - `shares`, `shares/[id]`, `debt-shares`, `debt-shares/[id]`
  - `analytics`, `reports`, `dashboard`, `preferences`, `audit-logs`
- `src/lib/db/mongodb.ts` — Singleton `MongoClient` pool, `getDb()` (auto-runs `ensureIndexes()` once), and `withDbTransaction()`.
- `src/lib/auth.ts` & `src/lib/auth-client.ts` — Better Auth server config (MongoDB adapter, cookie cache, rate limiting, cascade `beforeDelete` user cleanup) and client hooks.
- `src/lib/services/` — Core server-side domain logic:
  - `transactions.ts` — `createTransactionRecord`, `computeBalanceDeltas`, `applyBalanceDeltas`, `recalculatePlannedExpenseActual`, `serializeTransaction`
  - `analytics.ts` — Period range resolution and MongoDB aggregation pipelines
  - `recurring.ts` — `processDueRecurringTransactions` (60s per-user cooldown + idempotent day-window checks inside transactions)
  - `shares.ts` — `getPublicShareByToken`
  - `meta.ts` — `getInitialUserMeta`
- `src/lib/` — Shared utilities:
  - `currency.ts` — Supported currencies (`INR`, `USD`, `EUR`, `GBP`, `AED`, `SGD`, `CAD`, `AUD`, `JPY`), `toMinorUnits`, `fromMinorUnits`, `convertMinorUnits`, `formatCurrency`
  - `validations.ts` — Zod v4 schemas for all API payloads
  - `constants.ts` — Default expense/income categories, payment methods, account types, date formats, colors, `CATEGORY_ICON_NAMES`, `DEFAULT_DASHBOARD_WIDGETS`
  - `seed.ts` — `ensureUserSeeded` (in-memory `globalThis._monetraSeededUsers` cache) and `invalidateUserSeeded`
  - `audit.ts` — `recordAuditLog`
  - `rate-limit.ts` — In-memory fixed-window `checkRateLimit`
  - `client-cache.ts` — Client-side response cache (`getCachedData`, `setCachedData`, `clearClientCache`)
- `src/types/finance.ts` — Shared DTOs and domain union types.
- `src/components/` — `providers/finance-context.tsx`, `layout/` (`app-shell.tsx`, `global-search-dialog.tsx`), `dashboard/`, `transactions/`, `shared/`, and `ui/`.

## Critical Conventions & Rules

1. **Integer Minor Units Only**: Store and compute all monetary values as integer minor units (`amountMinor`, `baseAmountMinor`, `openingBalanceMinor`, `currentBalanceMinor`, `actualSpentMinor`). Never use floating-point arithmetic for persisted balances or totals. Always use helpers in `src/lib/currency.ts`.
2. **Atomic DB Mutations**: Any operation that creates, edits, duplicates, or deletes transactions, updates account balances, or syncs `planned_expenses` must run inside `withDbTransaction()` from `src/lib/db/mongodb.ts`. Always pass `session` to MongoDB operations and `recordAuditLog()`.
3. **Auth & Tenant Isolation**: Every `/api/*` route (except `/api/auth/*`) must call `requireApiSession()` from `src/lib/auth.ts` and scope all queries/mutations by `session.user.id`. Never trust a client-supplied `userId`.
4. **Next.js 16 Dynamic Route Params**: Dynamic route handlers (`[id]`, `[token]`) receive `context: { params: Promise<{ ... }> }`. Always `await context.params` before accessing route params.
5. **Snapshots & Soft Deletes**:
   - Transactions store `categorySnapshot` and `accountNameSnapshot` so archiving categories/accounts preserves historical accuracy.
   - Transactions use soft deletion (`isDeleted: true`, `deletedAt`); all queries/aggregations must filter `isDeleted: { $ne: true }`.
   - Editing or deleting a transaction with `plannedExpenseId` must call `recalculatePlannedExpenseActual()`.
6. **UI & Component Library**:
   - `src/components/ui/` uses **shadcn `base-nova` style backed by `@base-ui/react`** (see `components.json`), not Radix UI. Check component props (e.g., `render` prop vs `asChild`) before writing UI code.
   - When adding or modifying category icons, keep `CATEGORY_ICON_NAMES` in `src/lib/constants.ts` and `ICON_MAP` in `src/components/shared/category-icon.tsx` in sync.
   - After client-side mutations, call `refreshMeta()` and/or `triggerRefresh()` from `useFinance()` (which invalidates `src/lib/client-cache.ts`).
   - Preserve global keyboard shortcuts (`Cmd/Ctrl+K` for search, `Alt+N` for Quick Add).
7. **Database Indexes**: Add any new collection indexes to `ensureIndexes()` in `src/lib/db/mongodb.ts`, and include new user-owned collections in `user.deleteUser.beforeDelete` in `src/lib/auth.ts` and in `src/app/api/account-data/route.ts` (backup & clear).
