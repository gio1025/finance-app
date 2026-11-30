import type { TagInput, Currency, RecurringFrequency, Tag } from "./types";

export const TAG_COLORS = [
  "#3B82F6",
  "#8B5CF6",
  "#EC4899",
  "#F59E0B",
  "#10B981",
  "#06B6D4",
  "#EF4444",
  "#64748B",
] as const;

export const DEFAULT_TAG_NAMES = ["Food", "Transport", "Bills", "Shopping", "Salary"] as const;

export const SUGGESTED_TAGS: TagInput[] = [
  { name: "Food", kind: "expense", color: TAG_COLORS[3] },
  { name: "Groceries", kind: "expense", color: TAG_COLORS[4] },
  { name: "Transport", kind: "expense", color: TAG_COLORS[0] },
  { name: "Bills", kind: "expense", color: TAG_COLORS[6] },
  { name: "Rent", kind: "expense", color: TAG_COLORS[1] },
  { name: "Health", kind: "expense", color: TAG_COLORS[2] },
  { name: "Shopping", kind: "expense", color: TAG_COLORS[2] },
  { name: "Entertainment", kind: "expense", color: TAG_COLORS[1] },
  { name: "Education", kind: "expense", color: TAG_COLORS[5] },
  { name: "Travel", kind: "expense", color: TAG_COLORS[5] },
  { name: "Subscriptions", kind: "expense", color: TAG_COLORS[7] },
  { name: "Salary", kind: "income", color: TAG_COLORS[4] },
  { name: "Freelance", kind: "income", color: TAG_COLORS[0] },
  { name: "Bonus", kind: "income", color: TAG_COLORS[3] },
  { name: "Gift", kind: "income", color: TAG_COLORS[2] },
  { name: "Interest", kind: "income", color: TAG_COLORS[5] },
];

export const CURRENCIES: Currency[] = [
  { code: "USD", symbol: "$", name: "US Dollar", country: "United States", flag: "🇺🇸" },
  { code: "EUR", symbol: "€", name: "Euro", country: "Eurozone", flag: "🇪🇺" },
  { code: "GBP", symbol: "£", name: "British Pound", country: "United Kingdom", flag: "🇬🇧" },
  { code: "JPY", symbol: "¥", name: "Japanese Yen", country: "Japan", flag: "🇯🇵" },
  { code: "CNY", symbol: "CN¥", name: "Chinese Yuan", country: "China", flag: "🇨🇳" },
  { code: "KRW", symbol: "₩", name: "South Korean Won", country: "South Korea", flag: "🇰🇷" },
  { code: "INR", symbol: "₹", name: "Indian Rupee", country: "India", flag: "🇮🇳" },
  { code: "PHP", symbol: "₱", name: "Philippine Peso", country: "Philippines", flag: "🇵🇭" },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar", country: "Singapore", flag: "🇸🇬" },
  { code: "AUD", symbol: "A$", name: "Australian Dollar", country: "Australia", flag: "🇦🇺" },
  { code: "CAD", symbol: "C$", name: "Canadian Dollar", country: "Canada", flag: "🇨🇦" },
  { code: "CHF", symbol: "CHF ", name: "Swiss Franc", country: "Switzerland", flag: "🇨🇭" },
  { code: "MXN", symbol: "MX$", name: "Mexican Peso", country: "Mexico", flag: "🇲🇽" },
  { code: "BRL", symbol: "R$", name: "Brazilian Real", country: "Brazil", flag: "🇧🇷" },
  { code: "HKD", symbol: "HK$", name: "Hong Kong Dollar", country: "Hong Kong", flag: "🇭🇰" },
  { code: "TWD", symbol: "NT$", name: "New Taiwan Dollar", country: "Taiwan", flag: "🇹🇼" },
  { code: "THB", symbol: "฿", name: "Thai Baht", country: "Thailand", flag: "🇹🇭" },
  { code: "MYR", symbol: "RM", name: "Malaysian Ringgit", country: "Malaysia", flag: "🇲🇾" },
  { code: "IDR", symbol: "Rp", name: "Indonesian Rupiah", country: "Indonesia", flag: "🇮🇩" },
  { code: "VND", symbol: "₫", name: "Vietnamese Dong", country: "Vietnam", flag: "🇻🇳" },
  { code: "NZD", symbol: "NZ$", name: "New Zealand Dollar", country: "New Zealand", flag: "🇳🇿" },
  { code: "AED", symbol: "AED ", name: "UAE Dirham", country: "United Arab Emirates", flag: "🇦🇪" },
  { code: "SAR", symbol: "SAR ", name: "Saudi Riyal", country: "Saudi Arabia", flag: "🇸🇦" },
  { code: "ZAR", symbol: "R", name: "South African Rand", country: "South Africa", flag: "🇿🇦" },
  { code: "TRY", symbol: "₺", name: "Turkish Lira", country: "Turkey", flag: "🇹🇷" },
  { code: "SEK", symbol: "kr ", name: "Swedish Krona", country: "Sweden", flag: "🇸🇪" },
  { code: "NOK", symbol: "kr ", name: "Norwegian Krone", country: "Norway", flag: "🇳🇴" },
  { code: "DKK", symbol: "kr ", name: "Danish Krone", country: "Denmark", flag: "🇩🇰" },
  { code: "PLN", symbol: "zł", name: "Polish Zloty", country: "Poland", flag: "🇵🇱" },
];

export const RECURRING_FREQUENCIES: { value: RecurringFrequency; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

export const THEME_KEY = "budget-theme-v1";
export const LEGACY_DATA_CLEANUP_KEY = "budget-local-data-cleanup-v2";

export function makeTag(input: TagInput): Tag {
  return { id: `t${newId()}`, ...input };
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;