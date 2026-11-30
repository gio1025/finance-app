export type RecurringFrequency = "daily" | "weekly" | "monthly" | "yearly";

export type Entry = {
  id: string;
  type: "income" | "expense";
  title: string;
  amount: number;
  createdAt: number;
  date?: string;
  time?: string;
  tagId?: string;
  recurringId?: string;
};

export type EntryInput = {
  type: "income" | "expense";
  title: string;
  amount: number;
  date: string;
  time: string;
  tagId?: string;
};

export type RecurringRule = {
  id: string;
  sourceEntryId: string;
  type: Entry["type"];
  title: string;
  amount: number;
  tagId?: string;
  time: string;
  frequency: RecurringFrequency;
  startDate: string;
  nextDate: string;
  endDate?: string;
};

export type Tag = {
  id: string;
  name: string;
  color: string;
  kind: "income" | "expense";
};
export type TagInput = Omit<Tag, "id">;

export type SavedDescriptionType = Entry["type"] | "both";
export type SavedDescription = { id: string; name: string; type: SavedDescriptionType };

export type ThemeChoice = "system" | "light" | "dark";
export type BudgetSyncStatus = "notConnected" | "syncing" | "synced" | "error";

export type BudgetSnapshot = {
  entries: Entry[];
  recurringRules: RecurringRule[];
  tags: Tag[];
  savedDescriptions: SavedDescription[];
  currency: string;
};

export type Currency = {
  code: string;
  symbol: string;
  name: string;
  country: string;
  flag: string;
};

export type Palette = {
  canvas: string;
  surface: string;
  surfaceElevated: string;
  hairline: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  accent: string;
  accentSoft: string;
  onAccent: string;
  positive: string;
  negative: string;
  warning: string;
  fillSubtle: string;
  bg: string;
  ink: string;
  onInk: string;
  muted: string;
  card: string;
  line: string;
  income: string;
  expense: string;
  onFill: string;
  incomeSoft: string;
  expenseSoft: string;
  heroBg: string;
  heroText: string;
  heroMuted: string;
  heroIncome: string;
  heroExpense: string;
  highlight: string;
};