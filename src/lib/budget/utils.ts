import type { Entry, Tag, SavedDescription } from "./types";
import { CURRENCIES } from "./constants";

const numberFmt = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export { numberFmt };

const dateFmt = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const dateCache = new Map<string, string>();

const pad = (n: number) => String(n).padStart(2, "0");

export { pad };

export const toDateStr = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const toTimeStr = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const isValidDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && toDateStr(new Date(s + "T00:00:00")) === s;

export const isValidTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export const entryDate = (e: Entry) => e.date ?? toDateStr(new Date(e.createdAt));

export const showDate = (s: string) => {
  let v = dateCache.get(s);
  if (!v) {
    v = dateFmt.format(new Date(s + "T00:00:00"));
    dateCache.set(s, v);
  }
  return v;
};

export const showDateTime = (date: string, time?: string) => {
  if (!time) return showDate(date);
  const key = `${date} ${time}`;
  let v = dateCache.get(key);
  if (!v) {
    v = dateTimeFmt.format(new Date(`${date}T${time}:00`));
    dateCache.set(key, v);
  }
  return v;
};

export const showCreatedAt = (createdAt: number) => {
  const d = new Date(createdAt);
  return `${showDate(toDateStr(d))}, ${showTime(toTimeStr(d))}`;
};

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const timeCache = new Map<string, string>();

export const showTime = (time: string) => {
  let v = timeCache.get(time);
  if (!v) {
    v = timeFmt.format(new Date(2000, 0, 1, +time.slice(0, 2), +time.slice(3, 5)));
    timeCache.set(time, v);
  }
  return v;
};

export const parseAmount = (s: string) => {
  let t = s.trim();
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");
  else t = t.replace(/,/g, "");
  const v = parseFloat(t);
  return isFinite(v) ? v : NaN;
};

export const evaluateAmountExpression = (input: string) => {
  const expression = input.replace(/[×xX]/g, "*").replace(/[÷]/g, "/");
  let index = 0;

  const skipSpaces = () => {
    while (/\s/.test(expression[index] ?? "")) index += 1;
  };
  const invalid = (): never => {
    throw new Error("Invalid amount expression.");
  };

  const parsePrimary = (): number => {
    skipSpaces();
    if (expression[index] === "(") {
      index += 1;
      const value = parseExpression();
      skipSpaces();
      if (expression[index] !== ")") return invalid();
      index += 1;
      return value;
    }

    const start = index;
    while (/[0-9.,]/.test(expression[index] ?? "")) index += 1;
    if (start === index) return invalid();

    const raw = expression.slice(start, index);
    let normalized = raw;
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw)) {
      normalized = raw.replace(/,/g, "");
    } else if (raw.includes(",") && !raw.includes(".")) {
      if (raw.indexOf(",") !== raw.lastIndexOf(",")) return invalid();
      normalized = raw.replace(",", ".");
    } else if (raw.includes(",")) {
      return invalid();
    }

    const value = Number(normalized);
    return Number.isFinite(value) ? value : invalid();
  };

  const parseUnary = (): number => {
    skipSpaces();
    if (expression[index] === "+") {
      index += 1;
      return parseUnary();
    }
    if (expression[index] === "-") {
      index += 1;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parseTerm = (): number => {
    let value = parseUnary();
    while (true) {
      skipSpaces();
      const operator = expression[index];
      if (operator !== "*" && operator !== "/") return value;
      index += 1;
      const right = parseUnary();
      if (operator === "/" && right === 0) return invalid();
      value = operator === "*" ? value * right : value / right;
    }
  };

  const parseExpression = (): number => {
    let value = parseTerm();
    while (true) {
      skipSpaces();
      const operator = expression[index];
      if (operator !== "+" && operator !== "-") return value;
      index += 1;
      const right = parseTerm();
      value = operator === "+" ? value + right : value - right;
    }
  };

  if (!expression.trim()) return NaN;
  try {
    const value = parseExpression();
    skipSpaces();
    return index === expression.length && Number.isFinite(value) ? value : NaN;
  } catch {
    return NaN;
  }
};

export const formatAmountInput = (input: string) => {
  const raw = input.replace(/[^\d.,]/g, "");
  const dot = raw.indexOf(".");
  const lastComma = raw.lastIndexOf(",");
  const commaDecimal =
    dot < 0 &&
    lastComma >= 0 &&
    raw.length - lastComma - 1 <= 2 &&
    raw.length - lastComma - 1 > 0 &&
    !/^(\d{1,3})(,\d{3})+$/.test(raw);
  const decimalIndex = dot >= 0 ? dot : commaDecimal ? lastComma : -1;
  const integer = raw
    .slice(0, decimalIndex < 0 ? raw.length : decimalIndex)
    .replace(/[,.]/g, "");
  const fraction = decimalIndex < 0 ? "" : raw.slice(decimalIndex + 1).replace(/[,.]/g, "");
  const hasDecimal = decimalIndex >= 0;
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped || (hasDecimal ? "0" : "")}${hasDecimal ? `.${fraction}` : ""}`;
};

export const sortSavedDescriptionsByUsage = (
  descriptions: SavedDescription[],
  entries: Entry[],
  type: Entry["type"]
) => {
  const usage = new Map<string, number>();
  for (const entry of entries) {
    if (entry.type !== type || !entry.title.trim()) continue;
    const key = entry.title.trim().toLocaleLowerCase();
    usage.set(key, (usage.get(key) ?? 0) + 1);
  }

  return [...descriptions].sort((a, b) => {
    const aCount = usage.get(a.name.trim().toLocaleLowerCase()) ?? 0;
    const bCount = usage.get(b.name.trim().toLocaleLowerCase()) ?? 0;
    return bCount - aCount || a.name.localeCompare(b.name);
  });
};

export const entryLabel = (e: Entry, tags: Map<string, Tag>) =>
  e.title.trim() ||
  (e.tagId ? tags.get(e.tagId)?.name : undefined) ||
  (e.type === "income" ? "Income" : "Expense");

export const getCurrencySymbol = (currency: string) => {
  const fullSymbol = CURRENCIES.find((c) => c.code === currency)?.symbol ?? "$";
  return fullSymbol.trim();
};

export const createMoneyFormatter = (currency: string) => {
  const symbol = getCurrencySymbol(currency);
  return (n: number) => symbol + numberFmt.format(n);
};

export const dayLabel = (date: string) => {
  const today = toDateStr(new Date());
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (date === today) return "Today";
  if (date === toDateStr(y)) return "Yesterday";
  const d = new Date(date + "T00:00:00");
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(
    undefined,
    sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" }
  );
};

export const groupByDay = (entries: Entry[]) => {
  const out: { key: string; title: string; data: Entry[] }[] = [];
  for (const e of entries) {
    const d = entryDate(e);
    const last = out[out.length - 1];
    if (last && last.key === d) last.data.push(e);
    else out.push({ key: d, title: dayLabel(d), data: [e] });
  }
  return out;
};

export function notify(title: string, message: string) {
  if (typeof window !== "undefined") {
    window.alert(`${title}\n${message}`);
  }
}

export function confirmAction(
  title: string,
  message: string,
  confirmText: string,
  onConfirm: () => void
) {
  if (typeof window !== "undefined") {
    if (window.confirm(`${title}\n${message}`)) onConfirm();
    return;
  }
}

export function confirmChange(
  title: string,
  message: string,
  confirmText: string,
  onConfirm: () => void
) {
  if (typeof window !== "undefined") {
    if (window.confirm(`${title}\n${message}`)) onConfirm();
    return;
  }
}

export const calculateTotals = (entries: Entry[]) => {
  let income = 0;
  let expense = 0;
  for (const e of entries) {
    if (e.type === "income") income += e.amount;
    else expense += e.amount;
  }
  return { income, expense, balance: income - expense };
};

export const sortEntries = (entries: Entry[]) =>
  [...entries].sort(
    (a, b) =>
      entryDate(b).localeCompare(entryDate(a)) ||
      (b.time ?? "").localeCompare(a.time ?? "") ||
      b.createdAt - a.createdAt
  );