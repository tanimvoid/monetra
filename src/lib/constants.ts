export interface DefaultCategorySeed {
  name: string;
  type: "expense" | "income";
  color: string;
  icon: string;
  subcategories: string[];
}

export const DEFAULT_EXPENSE_CATEGORIES: DefaultCategorySeed[] = [
  {
    name: "Food & Dining",
    type: "expense",
    color: "#EA580C",
    icon: "Utensils",
    subcategories: ["Groceries", "Restaurants", "Fast Food", "Coffee & Snacks", "Food Delivery"],
  },
  {
    name: "Transportation",
    type: "expense",
    color: "#2563EB",
    icon: "Car",
    subcategories: ["Fuel", "Public Transport", "Taxi / Ride Sharing", "Vehicle Maintenance", "Parking"],
  },
  {
    name: "Housing",
    type: "expense",
    color: "#0F766E",
    icon: "Home",
    subcategories: ["Rent", "Electricity", "Water", "Internet", "Maintenance"],
  },
  {
    name: "Shopping",
    type: "expense",
    color: "#7C3AED",
    icon: "ShoppingBag",
    subcategories: ["Clothing", "Electronics", "Accessories", "Household Items", "Personal Shopping"],
  },
  {
    name: "Health & Medical",
    type: "expense",
    color: "#DC2626",
    icon: "HeartPulse",
    subcategories: ["Medicine", "Doctor", "Hospital", "Health Insurance"],
  },
  {
    name: "Education",
    type: "expense",
    color: "#4F46E5",
    icon: "GraduationCap",
    subcategories: ["Tuition", "Books", "Online Courses", "Software / Learning Tools"],
  },
  {
    name: "Entertainment",
    type: "expense",
    color: "#DB2777",
    icon: "Film",
    subcategories: ["Movies", "Games", "Subscriptions", "Events"],
  },
  {
    name: "Personal Care",
    type: "expense",
    color: "#0891B2",
    icon: "Sparkles",
    subcategories: ["Grooming", "Skincare", "Salon", "Fitness"],
  },
  {
    name: "Family & Personal",
    type: "expense",
    color: "#CA8A04",
    icon: "Users",
    subcategories: ["Family Support", "Gifts", "Donations", "Personal Expenses"],
  },
  {
    name: "Travel",
    type: "expense",
    color: "#0284C7",
    icon: "Plane",
    subcategories: ["Flights", "Hotels", "Local Transport", "Travel Activities"],
  },
  {
    name: "Finance",
    type: "expense",
    color: "#475569",
    icon: "Landmark",
    subcategories: ["Bank Fees", "Loan Payments", "Credit Card Payments", "Taxes"],
  },
  {
    name: "Business & Work",
    type: "expense",
    color: "#334155",
    icon: "Briefcase",
    subcategories: ["Office Expenses", "Marketing", "Hosting & Domains", "Tools & Software", "Freelance Expenses"],
  },
  {
    name: "Other",
    type: "expense",
    color: "#64748B",
    icon: "CircleDot",
    subcategories: ["Miscellaneous"],
  },
  {
    name: "WiFi & Internet",
    type: "expense",
    color: "#0284C7",
    icon: "Wifi",
    subcategories: ["Home WiFi", "Broadband", "Fiber Plan", "Router / Setup"],
  },
  {
    name: "Mobile Recharge",
    type: "expense",
    color: "#0891B2",
    icon: "Smartphone",
    subcategories: ["Prepaid Recharge", "Postpaid Bill", "Data Pack", "Roaming"],
  },
  {
    name: "Subscriptions",
    type: "expense",
    color: "#7C3AED",
    icon: "Zap",
    subcategories: ["Streaming & OTT", "Software & AI", "Cloud Storage", "Music", "Memberships"],
  },
];

export const DEFAULT_INCOME_CATEGORIES: DefaultCategorySeed[] = [
  { name: "Salary", type: "income", color: "#059669", icon: "Wallet", subcategories: ["Monthly Salary", "Bonus"] },
  { name: "Freelancing", type: "income", color: "#0D9488", icon: "Laptop", subcategories: ["Consulting", "Project Fee"] },
  { name: "Business Income", type: "income", color: "#16A34A", icon: "Building2", subcategories: ["Sales", "Retainer"] },
  { name: "Client Payments", type: "income", color: "#0284C7", icon: "FileCheck2", subcategories: ["Invoice Settlement"] },
  { name: "Investments", type: "income", color: "#2563EB", icon: "TrendingUp", subcategories: ["Dividends", "Capital Gains"] },
  { name: "Interest", type: "income", color: "#4F46E5", icon: "Percent", subcategories: ["Savings Interest", "FD Interest"] },
  { name: "Gifts Received", type: "income", color: "#D97706", icon: "Gift", subcategories: ["Personal Gift"] },
  { name: "Refunds", type: "income", color: "#65A30D", icon: "RotateCcw", subcategories: ["Merchant Refund", "Tax Refund"] },
  { name: "Other Income", type: "income", color: "#52525B", icon: "PlusCircle", subcategories: ["Miscellaneous"] },
];

export const PAYMENT_METHODS = [
  "Cash",
  "UPI",
  "Debit Card",
  "Credit Card",
  "Bank Transfer",
  "Net Banking",
  "Digital Wallet",
  "Cheque",
  "Other",
] as const;

export const ACCOUNT_TYPES = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank Account" },
  { value: "savings", label: "Savings Account" },
  { value: "wallet", label: "Digital Wallet" },
  { value: "credit_card", label: "Credit Card" },
  { value: "other", label: "Other" },
] as const;

export const DATE_FORMATS = [
  { value: "dd MMM yyyy", label: "28 Nov 2026" },
  { value: "dd/MM/yyyy", label: "28/11/2026" },
  { value: "MM/dd/yyyy", label: "11/28/2026" },
  { value: "yyyy-MM-dd", label: "2026-11-28" },
] as const;

export const CATEGORY_COLORS = [
  "#EA580C",
  "#2563EB",
  "#0F766E",
  "#7C3AED",
  "#DC2626",
  "#4F46E5",
  "#DB2777",
  "#0891B2",
  "#CA8A04",
  "#0284C7",
  "#059669",
  "#475569",
  "#64748B",
] as const;

export const CATEGORY_ICON_NAMES = [
  "Utensils",
  "Car",
  "Home",
  "ShoppingBag",
  "HeartPulse",
  "GraduationCap",
  "Film",
  "Sparkles",
  "Users",
  "Plane",
  "Landmark",
  "Briefcase",
  "CircleDot",
  "Wallet",
  "Laptop",
  "Building2",
  "FileCheck2",
  "TrendingUp",
  "Percent",
  "Gift",
  "RotateCcw",
  "PlusCircle",
  "Coffee",
  "Smartphone",
  "Zap",
  "Shield",
  "Truck",
  "Package",
  "Wifi",
] as const;

export const DEFAULT_DASHBOARD_WIDGETS = [
  { id: "cashflow", label: "Monthly Cash Flow & Trends", visible: true },
  { id: "expense_breakdown", label: "Expense Breakdown", visible: true },
  { id: "category_comparison", label: "Category-wise Comparison", visible: true },
  { id: "budget_progress", label: "Budget Progress", visible: true },
  { id: "recent_transactions", label: "Recent Transactions", visible: true },
  { id: "upcoming_recurring", label: "Upcoming Recurring Payments", visible: true },
  { id: "insights_highlights", label: "Financial Insights & Top Spending Days", visible: true },
] as const;
