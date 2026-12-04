export type TransactionType = "expense" | "income" | "transfer" | "refund";

export type AccountType =
  | "cash"
  | "bank"
  | "savings"
  | "wallet"
  | "credit_card"
  | "other";

export type AccountStatus = "active" | "archived";

export type RecurrenceFrequency =
  | "daily"
  | "weekly"
  | "monthly"
  | "quarterly"
  | "yearly"
  | "custom";

export type RecurrenceStatus = "active" | "paused" | "completed";

export interface FinancialAccountDTO {
  id: string;
  name: string;
  type: AccountType;
  openingBalanceMinor: number;
  currentBalanceMinor: number;
  currency: string;
  description: string;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryDTO {
  id: string;
  name: string;
  type: "expense" | "income";
  color: string;
  icon: string;
  subcategories: string[];
  isArchived: boolean;
  isDefault: boolean;
  totalSpentMinor?: number;
  transactionCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptAttachmentDTO {
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

export interface TransactionDTO {
  id: string;
  title: string;
  amountMinor: number;
  currency: string;
  baseAmountMinor: number;
  baseCurrency: string;
  exchangeRate: number;
  type: TransactionType;
  categoryId: string | null;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  subcategory: string;
  accountId: string;
  accountName: string;
  toAccountId: string | null;
  toAccountName: string | null;
  date: string;
  paymentMethod: string;
  description: string;
  tags: string[];
  receiptAttachment: ReceiptAttachmentDTO | null;
  recurringId: string | null;
  plannedExpenseId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetDTO {
  id: string;
  name: string;
  budgetType: "overall_monthly" | "category_monthly" | "yearly";
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  amountMinor: number;
  spentMinor: number;
  remainingMinor: number;
  percentUsed: number;
  currency: string;
  year: number;
  month: number | null;
  alertThreshold: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringTransactionDTO {
  id: string;
  title: string;
  amountMinor: number;
  currency: string;
  type: "expense" | "income" | "transfer";
  categoryId: string | null;
  categoryName: string;
  categoryColor: string;
  subcategory: string;
  accountId: string;
  accountName: string;
  toAccountId: string | null;
  toAccountName: string | null;
  paymentMethod: string;
  description: string;
  tags: string[];
  frequency: RecurrenceFrequency;
  customIntervalDays: number | null;
  startDate: string;
  endDate: string | null;
  nextDueDate: string;
  lastGeneratedAt: string | null;
  status: RecurrenceStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDTO {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  summary: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
}

export interface DashboardWidgetPreference {
  id: string;
  label: string;
  visible: boolean;
}

export type PlannedPriority = "essential" | "planned" | "optional";
export type PlannedStatus = "planned" | "partial" | "converted" | "skipped";

export interface PlannedExpenseDTO {
  id: string;
  title: string;
  amountMinor: number;
  actualSpentMinor: number;
  remainingMinor: number;
  overageMinor: number;
  percentSpent: number;
  currency: string;
  type: "expense" | "income";
  categoryId: string | null;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  subcategory: string;
  accountId: string | null;
  accountName: string | null;
  year: number;
  month: number;
  dueDay: number | null;
  priority: PlannedPriority;
  notes: string;
  status: PlannedStatus;
  linkedTransactionIds: string[];
  convertedTransactionId: string | null;
  convertedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetShareOptions {
  showSpent: boolean;
  showTotals: boolean;
  showNotes: boolean;
}

export interface BudgetShareDTO {
  id: string;
  token: string;
  title: string;
  note: string;
  year: number;
  month: number;
  selectedBudgetIds: string[];
  selectedPlanIds: string[];
  options: BudgetShareOptions;
  expiresAt: string | null;
  isActive: boolean;
  viewCount: number;
  createdAt: string;
}

export interface UserPreferencesDTO {
  defaultCurrency: string;
  dateFormat: string;
  firstDayOfWeek: number;
  monthlyBudgetResetDay: number;
  budgetAlertThreshold: number;
  dashboardWidgets: DashboardWidgetPreference[];
}

export type DebtDirection = "receivable" | "payable";
export type DebtStatus = "open" | "partial" | "settled" | "forgiven";

export interface DebtSettlementDTO {
  id: string;
  amountMinor: number;
  accountId: string | null;
  accountName: string | null;
  transactionId: string | null;
  date: string;
  note: string;
}

export interface DebtDTO {
  id: string;
  direction: DebtDirection;
  personName: string;
  contact: string;
  title: string;
  amountMinor: number;
  settledMinor: number;
  remainingMinor: number;
  percentSettled: number;
  currency: string;
  dueDate: string | null;
  status: DebtStatus;
  accountId: string | null;
  accountName: string | null;
  initialTransactionId: string | null;
  notes: string;
  settlements: DebtSettlementDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface DebtShareOptions {
  showNotes: boolean;
  showTransactions: boolean;
  showSettled: boolean;
}

export interface DebtShareDTO {
  id: string;
  token: string;
  personName: string;
  personKey: string;
  title: string;
  note: string;
  options: DebtShareOptions;
  expiresAt: string | null;
  isActive: boolean;
  viewCount: number;
  createdAt: string;
}
