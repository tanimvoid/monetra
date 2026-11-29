# Monetra — Personal Expense Tracker & Finance Management

**Live Demo:** [monetra-indol.vercel.app](https://monetra-indol.vercel.app/)

Monetra is a full-stack personal finance management web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **shadcn/ui**, **Better Auth**, **MongoDB**, and **Recharts**.

Designed with an information-dense, restrained product interface inspired by Linear, Raycast, Wise, and Stripe Dashboard, Monetra stores all financial records persistently in MongoDB using integer minor units (paise/cents) to eliminate floating-point rounding drift.

---

## Key Features

### 1. Dashboard Overview (`/`)
- **Financial Summary Strip**: Total Income, Total Expenses, Remaining Balance, Total Savings, Monthly Budget & Usage Percentage, and Transaction Count — each with period-over-period comparisons.
- **Interactive Recharts Visualizations**:
  - **Monthly Cash Flow Chart** (Income, Expenses, and Net Balance)
  - **Income vs. Expense Line Chart** (Daily, Weekly, and Monthly views)
  - **Expense Breakdown Donut Chart** (category shares, percentages, and custom colors)
  - **Category-wise Expense Bar Chart** (sorted by highest spending)
- **Additional Insights**: Recent Transactions, Budget Progress bars, Upcoming Recurring Payments, Highest Spending Days, and data-driven Financial Insights.
- **Customizable Layout**: Show, hide, and reorder dashboard sections, persisted per user in MongoDB.
- **Timeframe Controls**: Month stepper (`Previous ← Current → Next`), Quarter, Year, and Custom Date Range filters.

### 2. Transaction Management (`/transactions`)
- Supports **Expense**, **Income**, **Transfer**, and **Refund** transaction types.
- Atomic MongoDB transactions update source and destination account balances cleanly (transfers do not inflate income or expense totals).
- Fields: Title, Amount, Type, Category & Subcategory, Account / Destination Account, Date, Payment Method, Tags, Notes/Description, Receipt Attachment (image or PDF up to 2 MB), and optional Monthly Plan link.
- Full search across titles, categories, notes, tags, accounts, and payment methods.
- Multi-filter support (type, category, account, payment method, month/all-history/date range), sorting by date or amount, pagination, **Duplicate**, **Bulk Delete**, **Bulk Category Update**, and **CSV Export**.

### 3. Monthly Planner — Future Expenses (`/planner`)
- Plan upcoming expenses and expected income for **Next Month** or any future month without affecting live account balances until paid.
- **Quick Inline Add** and **Detailed Add** with priority levels (`Essential`, `Planned`, `Optional`), expected day, account, and category.
- **Planned vs. Actual Spent vs. Remaining**: Log partial or full spending directly from a planned item (`Log Spend`) to atomically create a real transaction in MongoDB and track remaining unspent amounts.
- **Bidirectional Sync**: Editing or deleting a linked transaction automatically recalculates the planned item's spent and remaining amounts.
- **Copy Previous Month**: Duplicate the prior month's planned list into a target month in one click.

### 4. Budgets & Selective Link Sharing (`/budgets`, `/share/[token]`)
- Create **Overall Monthly**, **Category-wise Monthly**, and **Yearly** budgets.
- Real-time spent calculation via MongoDB aggregation, remaining balance, and configurable alert thresholds (default 80% warning, 100% exceeded).
- View current month budgets or browse full budget history across months and years.
- **Selective Shareable Links**: Generate read-only `/share/[token]` links from Budgets or Monthly Planner, picking exact budgets and/or planned items to share, controlling visibility of spent progress, summary totals, and notes, with optional link expiration and instant revocation.

### 5. Categories (`/categories`)
- Pre-seeded with **16 default Expense categories** (`Food & Dining`, `Transportation`, `Housing`, `Shopping`, `Health & Medical`, `Education`, `Entertainment`, `Personal Care`, `Family & Personal`, `Travel`, `Finance`, `Business & Work`, `Other`, `WiFi & Internet`, `Mobile Recharge`, `Subscriptions`) with subcategories, plus **9 default Income categories**.
- Create custom categories with custom hex colors, Lucide icons (including `Truck`, `Package`, `Wifi`, etc.), and subcategories.
- View total spending and transaction history per category.
- **Archive-Safe Deletion**: Archiving a category hides it from new forms while preserving category snapshots on historical transactions and reports.

### 6. Multi-Account Management (`/accounts`)
- Manage **Cash**, **Bank Account**, **Savings Account**, **Digital Wallet**, **Credit Card**, and **Other** accounts.
- Track opening and live balances per currency, archive used accounts safely, and inspect per-account transaction ledgers.

### 7. Recurring Transactions (`/recurring`)
- Automate **Daily**, **Weekly**, **Monthly**, **Quarterly**, **Yearly**, and **Custom interval** income, expenses, and transfers.
- Supports start/end dates, pause/resume, manual trigger (`Generate now`), due batch processing, generated history view, and idempotent duplicate prevention.

### 8. Analytics & Financial Reports (`/analytics`, `/reports`)
- **Analytics**: Average daily spend, average monthly expense, savings rate, top expense category, peak spending month, month-over-month and year-over-year comparisons, 12-month trajectories, and multi-year bar charts.
- **Reports**: Generate Monthly, Yearly, Category-wise, Income, Expense, Account, and Budget statements with **CSV** and **PDF** (`jsPDF` + `jspdf-autotable`) export.

### 9. Complete Financial History, Audit Logs & Settings (`/settings`)
- **Audit Log System**: Tracks creation, updates, deletions, archiving, and recurring generation with entity filters and pagination.
- **Multi-Currency Support**: Configurable default currency (default `INR ₹`, plus `USD`, `EUR`, `GBP`, `AED`, `SGD`, `CAD`, `AUD`, `JPY`) with integer minor-unit arithmetic and explicit cross-currency conversion.
- **Preferences & Appearance**: Date format, first day of week, monthly budget reset day, alert thresholds, and **Light / Dark / System** themes.
- **Security & Data Management**: Password change, active session listing & revocation, full **JSON Data Backup**, **Clear Financial Data**, and **Delete Account** with cascade cleanup.
- **Global Search & Shortcuts**: `⌘K` / `Ctrl+K` global search across transactions, accounts, and pages; `Alt+N` Quick Add Transaction modal from any page.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack, React 19)
- **Language**: TypeScript
- **Styling & UI**: Tailwind CSS v4, shadcn/ui (`@base-ui/react`), Lucide React
- **Authentication**: Better Auth (Email & Password, Cookie Cache, Rate Limiting, Password Reset hooks, Session Management)
- **Database**: MongoDB (Official `mongodb` Node.js Driver with transactions & compound indexes)
- **Charts**: Recharts
- **Forms & Validation**: React Hook Form + Zod
- **Utilities**: `date-fns`, `sonner`, `next-themes`, `jspdf`, `jspdf-autotable`

---

## MongoDB Collections & Indexes

- `user`, `session`, `account`, `verification` — Better Auth managed collections
- `user_preferences` — Unique index on `userId`
- `financial_accounts` — Indexed on `{ userId, status }` and `{ userId, createdAt }`
- `categories` — Indexed on `{ userId, type, isArchived }` and `{ userId, name, type }`
- `transactions` — Indexed on `{ userId, date }`, `{ userId, categoryId, date }`, `{ userId, accountId, date }`, `{ userId, type, date }`, `{ userId, isDeleted, date }`, `{ userId, recurringId, date }`
- `budgets` — Indexed on `{ userId, year, month }` and `{ userId, categoryId, year, month }`
- `recurring_transactions` — Indexed on `{ userId, status, nextDueDate }`
- `planned_expenses` — Indexed on `{ userId, year, month, status }`
- `audit_logs` — Indexed on `{ userId, createdAt }` and `{ userId, entityType, createdAt }`

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your MongoDB connection string and Better Auth secret:

```env
BETTER_AUTH_SECRET=your-32-char-random-secret
BETTER_AUTH_URL=http://localhost:3000
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=monetra
```

### 3. Run the Application

For development:
```bash
npm run dev
```

For optimal production performance:
```bash
npm run build
npm run start
```

Open [http://localhost:3000](http://localhost:3000), register an account at `/register` (default categories, preferences, and a starter `Cash Wallet` are seeded automatically), and start tracking your finances.
