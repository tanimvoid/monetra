import { z } from "zod";
import { ACCOUNT_TYPES, PAYMENT_METHODS } from "@/lib/constants";

export const accountTypeValues = ACCOUNT_TYPES.map((a) => a.value) as [
  "cash",
  "bank",
  "savings",
  "wallet",
  "credit_card",
  "other",
];

export const accountSchema = z.object({
  name: z.string().trim().min(1, "Account name is required").max(80),
  type: z.enum(accountTypeValues),
  openingBalance: z.number().finite("Invalid opening balance"),
  currency: z.string().trim().min(3).max(3).default("INR"),
  description: z.string().trim().max(300).optional().default(""),
});

export const accountUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  type: z.enum(accountTypeValues).optional(),
  currency: z.string().trim().min(3).max(3).optional(),
  description: z.string().trim().max(300).optional(),
  status: z.enum(["active", "archived"]).optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Category name is required").max(60),
  type: z.enum(["expense", "income"]),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid hex color"),
  icon: z.string().trim().min(1).max(40),
  subcategories: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
});

export const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  icon: z.string().trim().min(1).max(40).optional(),
  subcategories: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
  isArchived: z.boolean().optional(),
});

export const receiptAttachmentSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    mimeType: z
      .string()
      .refine(
        (m) =>
          m.startsWith("image/") || m === "application/pdf",
        "Only image or PDF receipts are supported"
      ),
    size: z.number().max(2 * 1024 * 1024, "Receipt must be under 2MB"),
    dataUrl: z.string().max(3 * 1024 * 1024),
  })
  .nullable()
  .optional();

export const transactionSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(120),
    amount: z.number().positive("Amount must be greater than zero"),
    type: z.enum(["expense", "income", "transfer", "refund"]),
    categoryId: z.string().trim().nullable().optional(),
    subcategory: z.string().trim().max(60).optional().default(""),
    accountId: z.string().trim().min(1, "Account is required"),
    toAccountId: z.string().trim().nullable().optional(),
    date: z.string().min(1, "Date is required"),
    paymentMethod: z.string().trim().min(1).max(40).default(PAYMENT_METHODS[0]),
    description: z.string().trim().max(1000).optional().default(""),
    tags: z.array(z.string().trim().min(1).max(30)).max(12).default([]),
    receiptAttachment: receiptAttachmentSchema,
    exchangeRate: z.number().positive().optional(),
    plannedExpenseId: z.string().trim().nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.type === "transfer") {
        return Boolean(data.toAccountId && data.toAccountId !== data.accountId);
      }
      return true;
    },
    {
      message: "Transfers require a different destination account",
      path: ["toAccountId"],
    }
  )
  .refine(
    (data) => {
      if (data.type !== "transfer") {
        return Boolean(data.categoryId);
      }
      return true;
    },
    {
      message: "Category is required",
      path: ["categoryId"],
    }
  );

export const bulkTransactionActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("delete"),
    ids: z.array(z.string().min(1)).min(1).max(200),
  }),
  z.object({
    action: z.literal("update_category"),
    ids: z.array(z.string().min(1)).min(1).max(200),
    categoryId: z.string().min(1),
    subcategory: z.string().trim().max(60).optional().default(""),
  }),
]);

export const budgetSchema = z
  .object({
    name: z.string().trim().min(1, "Budget name is required").max(80),
    budgetType: z.enum(["overall_monthly", "category_monthly", "yearly"]),
    categoryId: z.string().trim().nullable().optional(),
    amount: z.number().positive("Budget amount must be positive"),
    year: z.number().int().min(2000).max(2100),
    month: z.number().int().min(1).max(12).nullable().optional(),
    alertThreshold: z.number().int().min(10).max(100).default(80),
    isActive: z.boolean().default(true),
  })
  .refine(
    (data) => {
      if (data.budgetType === "category_monthly") {
        return Boolean(data.categoryId) && Boolean(data.month);
      }
      if (data.budgetType === "overall_monthly") {
        return Boolean(data.month);
      }
      return true;
    },
    {
      message: "Monthly budgets require a month (and category for category budgets)",
      path: ["month"],
    }
  );

export const recurringSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(120),
    amount: z.number().positive("Amount must be positive"),
    type: z.enum(["expense", "income", "transfer"]),
    categoryId: z.string().trim().nullable().optional(),
    subcategory: z.string().trim().max(60).optional().default(""),
    accountId: z.string().trim().min(1, "Account is required"),
    toAccountId: z.string().trim().nullable().optional(),
    paymentMethod: z.string().trim().min(1).max(40).default("Bank Transfer"),
    description: z.string().trim().max(500).optional().default(""),
    tags: z.array(z.string().trim().min(1).max(30)).max(12).default([]),
    frequency: z.enum(["daily", "weekly", "monthly", "quarterly", "yearly", "custom"]),
    customIntervalDays: z.number().int().min(1).max(365).nullable().optional(),
    startDate: z.string().min(1, "Start date is required"),
    endDate: z.string().nullable().optional(),
    status: z.enum(["active", "paused", "completed"]).default("active"),
  })
  .refine(
    (data) => {
      if (data.frequency === "custom") {
        return Boolean(data.customIntervalDays && data.customIntervalDays >= 1);
      }
      return true;
    },
    {
      message: "Custom recurrence requires interval in days",
      path: ["customIntervalDays"],
    }
  )
  .refine(
    (data) => {
      if (data.type === "transfer") {
        return Boolean(data.toAccountId && data.toAccountId !== data.accountId);
      }
      return Boolean(data.categoryId);
    },
    {
      message: "Category (or different destination account for transfer) is required",
      path: ["categoryId"],
    }
  );

export const preferencesSchema = z.object({
  defaultCurrency: z.string().trim().length(3).optional(),
  dateFormat: z.string().trim().min(4).max(20).optional(),
  firstDayOfWeek: z.number().int().min(0).max(6).optional(),
  monthlyBudgetResetDay: z.number().int().min(1).max(28).optional(),
  budgetAlertThreshold: z.number().int().min(10).max(100).optional(),
  dashboardWidgets: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        visible: z.boolean(),
      })
    )
    .optional(),
});

export const plannedExpenseSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  amount: z.number().positive("Amount must be greater than zero"),
  type: z.enum(["expense", "income"]).default("expense"),
  categoryId: z.string().trim().nullable().optional(),
  subcategory: z.string().trim().max(60).optional().default(""),
  accountId: z.string().trim().nullable().optional(),
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  priority: z.enum(["essential", "planned", "optional"]).default("planned"),
  notes: z.string().trim().max(500).optional().default(""),
});

export const createShareSchema = z
  .object({
    title: z.string().trim().min(1, "Share title is required").max(100),
    note: z.string().trim().max(400).optional().default(""),
    year: z.number().int().min(2000).max(2100),
    month: z.number().int().min(1).max(12),
    selectedBudgetIds: z.array(z.string()).default([]),
    selectedPlanIds: z.array(z.string()).default([]),
    options: z
      .object({
        showSpent: z.boolean().default(true),
        showTotals: z.boolean().default(true),
        showNotes: z.boolean().default(false),
      })
      .default({ showSpent: true, showTotals: true, showNotes: false }),
    expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
  })
  .refine(
    (d) => d.selectedBudgetIds.length > 0 || d.selectedPlanIds.length > 0,
    {
      message: "Select at least one budget or planned item to share",
      path: ["selectedBudgetIds"],
    }
  );

export const debtSchema = z.object({
  direction: z.enum(["receivable", "payable"]),
  personName: z.string().trim().min(1, "Person name is required").max(100),
  contact: z.string().trim().max(120).optional().default(""),
  title: z.string().trim().min(1, "Title or reason is required").max(140),
  amount: z.number().positive("Amount must be greater than zero"),
  dueDate: z.string().nullable().optional(),
  notes: z.string().trim().max(500).optional().default(""),
});

export const debtUpdateSchema = z.object({
  direction: z.enum(["receivable", "payable"]).optional(),
  personName: z.string().trim().min(1).max(100).optional(),
  contact: z.string().trim().max(120).optional(),
  title: z.string().trim().min(1).max(140).optional(),
  amount: z.number().positive().optional(),
  dueDate: z.string().nullable().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const debtSettlementSchema = z.object({
  amount: z.number().positive("Payment amount must be greater than zero"),
  date: z.string().min(1, "Date is required"),
  note: z.string().trim().max(300).optional().default(""),
});

export const debtSettlementUpdateSchema = z.object({
  settlementId: z.string().trim().min(1, "Settlement ID is required"),
  amount: z.number().positive("Payment amount must be greater than zero"),
  date: z.string().min(1, "Date is required"),
  note: z.string().trim().max(300).optional().default(""),
});

export const createDebtShareSchema = z.object({
  personName: z.string().trim().min(1, "Person name is required").max(100),
  title: z.string().trim().min(1, "Share title is required").max(120),
  note: z.string().trim().max(400).optional().default(""),
  options: z
    .object({
      showNotes: z.boolean().default(true),
      showTransactions: z.boolean().default(true),
      showSettled: z.boolean().default(true),
    })
    .default({ showNotes: true, showTransactions: true, showSettled: true }),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
});
