import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, Appearance, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
  Entry,
  RecurringRule,
  Tag,
  SavedDescription,
  TagInput,
  BudgetSnapshot,
  ThemeChoice,
  BudgetSyncStatus,
  Palette,
  RecurringFrequency,
  EntryInput,
} from "../types";
import { LIGHT, DARK } from "../colors";
import { SUGGESTED_TAGS, DEFAULT_TAG_NAMES, makeTag, newId, THEME_KEY, LEGACY_DATA_CLEANUP_KEY } from "../constants";
import {
  calculateTotals,
  sortEntries,
  entryDate,
  toTimeStr,
  getCurrencySymbol,
  notify,
  numberFmt,
} from "../utils";
import { firstRecurringDate, materializeDueEntries } from "../../recurrence";
import { loadBudgetData, syncBudgetData } from "../../budgetData";
import { isSupabaseConfigured } from "../../supabase";

type BudgetExport = {
  version: 1;
  exportedAt: number;
  currency: string;
  entries: Entry[];
  recurringRules: RecurringRule[];
  tags: Tag[];
  savedDescriptions: SavedDescription[];
};

type BudgetContextValue = {
  loaded: boolean;
  syncStatus: BudgetSyncStatus;
  retrySync: () => Promise<void>;
  entries: Entry[];
  recurringRules: RecurringRule[];
  sorted: Entry[];
  totals: { income: number; expense: number; balance: number };
  tags: Tag[];
  savedDescriptions: SavedDescription[];
  tagMap: Map<string, Tag>;
  addTag: (input: TagInput) => void;
  updateTag: (id: string, input: TagInput) => void;
  deleteTag: (id: string) => void;
  addSavedDescription: (name: string, type: "income" | "expense" | "both") => void;
  updateSavedDescription: (id: string, name: string, type: "income" | "expense" | "both") => void;
  deleteSavedDescription: (id: string) => void;
  currency: string;
  setCurrency: (code: string) => void;
  symbol: string;
  theme: ThemeChoice;
  setTheme: (t: ThemeChoice) => void;
  isDark: boolean;
  colors: Palette;
  money: (n: number) => string;
  addEntry: (input: EntryInput) => Entry;
  updateEntry: (id: string, input: EntryInput) => void;
  deleteEntry: (entry: Entry) => void;
  addRecurringRule: (entry: Entry, frequency: RecurringFrequency, endDate?: string) => void;
  updateRecurringRule: (id: string, frequency: RecurringFrequency, endDate?: string) => void;
  stopRecurringRule: (id: string) => void;
  clearAll: () => void;
  exportBudget: () => string;
  importBudget: (json: string) => void;
  undo: Entry | null;
  undoDelete: () => void;
  dismissUndo: () => void;
};

const BudgetContext = createContext<BudgetContextValue | null>(null);

export function useBudget() {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error("useBudget must be used inside BudgetProvider");
  return ctx;
}

async function removeLegacyLocalBudgetData() {
  if ((await AsyncStorage.getItem(LEGACY_DATA_CLEANUP_KEY)) === "done") return;
  const keys = await AsyncStorage.getAllKeys();
  const budgetKeys = keys.filter(
    (key) =>
      /^budget-(?:entries|currency|tags|recurring|descriptions)-v1(?::.*)?$/.test(key) ||
      /^budget-pending-sync-v1(?::.*)?$/.test(key) ||
      key === "budget-mock-accounts-v1" ||
      key === "budget-guest-mode-v1"
  );
  if (budgetKeys.length) await AsyncStorage.multiRemove(budgetKeys);
  await AsyncStorage.setItem(LEGACY_DATA_CLEANUP_KEY, "done");
}

function getDefaultSnapshot(): BudgetSnapshot {
  return {
    entries: [],
    recurringRules: [],
    tags: SUGGESTED_TAGS.filter((tag) => DEFAULT_TAG_NAMES.includes(tag.name as any)).map(makeTag),
    savedDescriptions: [],
    currency: "PHP",
  };
}

export function BudgetProvider({
  children,
  userId,
}: {
  children: ReactNode;
  userId?: string;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [savedDescriptions, setSavedDescriptions] = useState<SavedDescription[]>([]);
  const [currency, setCurrency] = useState("PHP");
  const [theme, setTheme] = useState<ThemeChoice>("system");
  const [loaded, setLoaded] = useState(false);
  const [remoteReady, setRemoteReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<BudgetSyncStatus>("notConnected");
  const [undo, setUndo] = useState<Entry | null>(null);
  const [undoRecurringRule, setUndoRecurringRule] = useState<RecurringRule | null>(null);
  const [undoRecurringEntries, setUndoRecurringEntries] = useState<Entry[]>([]);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncQueue = useRef<Promise<void>>(Promise.resolve());
  const retryingSync = useRef(false);
  const snapshotRef = useRef<BudgetSnapshot>({ entries, recurringRules, tags, savedDescriptions, currency });
  const cloudSnapshotRef = useRef<BudgetSnapshot>({ entries, recurringRules, tags, savedDescriptions, currency });
  const system = useColorScheme();

  const isDark = theme === "dark" || (theme === "system" && system === "dark");
  const colors = isDark ? DARK : LIGHT;

  useEffect(() => {
    let active = true;
    async function initialize() {
      let shouldSyncRemote = false;
      setSyncStatus(userId && isSupabaseConfigured ? "syncing" : "notConnected");
      try {
        const [rawTheme] = await Promise.all([
          AsyncStorage.getItem(THEME_KEY),
          removeLegacyLocalBudgetData(),
        ]);
        const defaultSnapshot = getDefaultSnapshot();
        let snapshot = defaultSnapshot;

        if (userId) {
          if (isSupabaseConfigured) {
            try {
              snapshot = await loadBudgetData(userId, defaultSnapshot);
              cloudSnapshotRef.current = snapshot;
              shouldSyncRemote = true;
            } catch (error) {
              console.warn("Unable to load KuriPot data from Supabase.", error);
              setSyncStatus("error");
            }
          }
        }

        if (!active) return;
        const caughtUp = materializeDueEntries(
          snapshot.recurringRules ?? [],
          snapshot.entries,
          new Date()
        );
        setEntries(
          caughtUp.entries.map((entry) => ({
            ...entry,
            title: entry.title ?? "",
            date: entry.date ?? entryDate({ createdAt: entry.createdAt } as Entry),
          }))
        );
        setRecurringRules(caughtUp.rules);
        setTags(snapshot.tags);
        setSavedDescriptions(snapshot.savedDescriptions ?? []);
        setCurrency(snapshot.currency);
        if (rawTheme === "system" || rawTheme === "light" || rawTheme === "dark") {
          setTheme(rawTheme);
        }
        if (shouldSyncRemote) setRemoteReady(true);
      } catch (error) {
        console.warn("Unable to load KuriPot's saved budget.", error);
        notify("Budget couldn't be loaded", "Restart the app and try again.");
      } finally {
        if (active) setLoaded(true);
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, [userId]);

  const queueSync = useCallback(
    (snapshot: BudgetSnapshot) => {
      if (!userId) return Promise.resolve();
      const operation = syncQueue.current.then(() => {
        setSyncStatus("syncing");
        return syncBudgetData(userId, cloudSnapshotRef.current, snapshot).then(() => {
          cloudSnapshotRef.current = snapshot;
        });
      });
      syncQueue.current = operation.catch(() => {});
      return operation;
    },
    [userId]
  );

  const retrySync = useCallback(async () => {
    if (!loaded || !userId || !isSupabaseConfigured || retryingSync.current) return;
    retryingSync.current = true;
    setSyncStatus("syncing");
    try {
      if (remoteReady) {
        await queueSync(snapshotRef.current);
      } else {
        const remote = await loadBudgetData(userId, snapshotRef.current);
        cloudSnapshotRef.current = remote;
        setEntries(remote.entries);
        setRecurringRules(remote.recurringRules);
        setTags(remote.tags);
        setSavedDescriptions(remote.savedDescriptions);
        setCurrency(remote.currency);
        setRemoteReady(true);
      }
      setSyncStatus("synced");
    } catch (error) {
      console.warn("Unable to retry KuriPot cloud sync.", error);
      setSyncStatus("error");
    } finally {
      retryingSync.current = false;
    }
  }, [loaded, remoteReady, userId, queueSync]);

  useEffect(() => {
    const snapshot = { entries, recurringRules, tags, savedDescriptions, currency };
    snapshotRef.current = snapshot;
    if (!loaded || !remoteReady || !userId) return;
    void queueSync(snapshot)
      .then(() => setSyncStatus("synced"))
      .catch((error: unknown) => {
        console.warn("Unable to sync KuriPot data to Supabase.", error);
        setSyncStatus("error");
      });
  }, [entries, recurringRules, tags, savedDescriptions, currency, loaded, remoteReady, userId, queueSync]);

  const processDueRecurrences = useCallback(() => {
    const result = materializeDueEntries(recurringRules, entries, new Date());
    if (result.entriesChanged) setEntries(result.entries);
    if (result.rulesChanged) setRecurringRules(result.rules);
  }, [recurringRules, entries]);

  useEffect(() => {
    if (!loaded) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        processDueRecurrences();
        if (syncStatus === "error") void retrySync();
      }
    });
    const activeRules = recurringRules.filter(
      (rule) => !rule.endDate || rule.nextDate <= rule.endDate
    );
    const nextDue = activeRules.reduce(
      (earliest, rule) =>
        Math.min(
          earliest,
          new Date(`${rule.nextDate}T${rule.time || "00:00"}:00`).getTime()
        ),
      Number.POSITIVE_INFINITY
    );
    let timeout: ReturnType<typeof setTimeout> | null = null;
    const scheduleNextCheck = () => {
      const delay = Math.max(1000, Math.min(nextDue - Date.now(), 24 * 60 * 60 * 1000));
      timeout = setTimeout(() => {
        if (nextDue <= Date.now()) processDueRecurrences();
        else scheduleNextCheck();
      }, delay);
    };
    if (activeRules.length > 0) scheduleNextCheck();
    return () => {
      subscription.remove();
      if (timeout) clearTimeout(timeout);
    };
  }, [loaded, processDueRecurrences, recurringRules, retrySync, syncStatus]);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(THEME_KEY, theme).catch(() => {});
    (Appearance as any).setColorScheme?.(theme === "system" ? null : theme);
  }, [theme, loaded]);

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    []
  );

  const totals = useMemo(() => calculateTotals(entries), [entries]);

  const sorted = useMemo(() => sortEntries(entries), [entries]);

  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);

  const fullSymbol = getCurrencySymbol(currency);
  const symbol = fullSymbol.trim();
  const money = useCallback(
    (n: number) =>
      n < 0
        ? `−${fullSymbol}${numberFmt.format(Math.abs(n))}`
        : `${fullSymbol}${numberFmt.format(n === 0 ? 0 : n)}`,
    [fullSymbol]
  );

  const addEntry = useCallback((input: EntryInput) => {
    const entry: Entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
      ...input,
    };
    setEntries((list) => [entry, ...list]);
    return entry;
  }, []);

  const updateEntry = useCallback((id: string, input: EntryInput) => {
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...input } : e)));
    setRecurringRules((list) =>
      list.map((rule) =>
        rule.sourceEntryId === id
          ? {
              ...rule,
              type: input.type,
              title: input.title,
              amount: input.amount,
              tagId: input.tagId,
              time: input.time,
              startDate: input.date,
              nextDate: firstRecurringDate(input.date, rule.frequency, entryDate({ createdAt: Date.now() } as Entry)),
            }
          : rule
      )
    );
  }, []);

  const dismissUndo = useCallback(() => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo(null);
    setUndoRecurringRule(null);
    setUndoRecurringEntries([]);
  }, []);

  const deleteEntry = useCallback(
    (entry: Entry) => {
      const sourceRule = recurringRules.find((rule) => rule.sourceEntryId === entry.id) ?? null;
      const linkedEntries = sourceRule
        ? entries.filter((item) => item.recurringId === sourceRule.id && item.id !== entry.id)
        : [];
      setEntries((list) =>
        list
          .filter((item) => item.id !== entry.id)
          .map((item) =>
            sourceRule && item.recurringId === sourceRule.id
              ? { ...item, recurringId: undefined }
              : item
          )
      );
      if (sourceRule) {
        setRecurringRules((list) => list.filter((rule) => rule.id !== sourceRule.id));
      }
      setUndo(entry);
      setUndoRecurringRule(sourceRule);
      setUndoRecurringEntries(linkedEntries);
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => {
        setUndo(null);
        setUndoRecurringRule(null);
        setUndoRecurringEntries([]);
      }, 5000);
    },
    [entries, recurringRules]
  );

  const addRecurringRule = useCallback(
    (entry: Entry, frequency: RecurringFrequency, endDate?: string) => {
      const startDate = entryDate(entry);
      const today = entryDate({ createdAt: Date.now() } as Entry);
      const nextDate = firstRecurringDate(startDate, frequency, today);
      if (endDate && endDate < nextDate) {
        notify("End date is too soon", "Choose an end date on or after the next occurrence.");
        return;
      }
      const id = `r${newId()}`;
      const rule: RecurringRule = {
        id,
        sourceEntryId: entry.id,
        type: entry.type,
        title: entry.title,
        amount: entry.amount,
        tagId: entry.tagId,
        time: entry.time ?? toTimeStr(new Date(entry.createdAt)),
        frequency,
        startDate,
        nextDate,
        endDate,
      };
      setRecurringRules((list) => [...list, rule]);
      setEntries((list) =>
        list.map((item) => (item.id === entry.id ? { ...item, recurringId: id } : item))
      );
    },
    []
  );

  const stopRecurringRule = useCallback((id: string) => {
    setRecurringRules((list) => list.filter((rule) => rule.id !== id));
    setEntries((list) =>
      list.map((entry) =>
        entry.recurringId === id ? { ...entry, recurringId: undefined } : entry
      )
    );
  }, []);

  const updateRecurringRule = useCallback(
    (id: string, frequency: RecurringFrequency, endDate?: string) => {
      const rule = recurringRules.find((item) => item.id === id);
      if (!rule) return;
      const nextDate = firstRecurringDate(rule.startDate, frequency, entryDate({ createdAt: Date.now() } as Entry));
      if (endDate && endDate < nextDate) {
        notify("End date is too soon", "Choose an end date on or after the next occurrence.");
        return;
      }
      setRecurringRules((list) =>
        list.map((item) =>
          item.id === id ? { ...item, frequency, nextDate, endDate } : item
        )
      );
    },
    [recurringRules]
  );

  const undoDelete = useCallback(() => {
    if (!undo) return;
    const restoredEntries = new Map(undoRecurringEntries.map((entry) => [entry.id, entry]));
    setEntries((list) =>
      [
        { ...undo, recurringId: undoRecurringRule?.id ?? undo.recurringId },
        ...list,
      ].map((entry) => restoredEntries.get(entry.id) ?? entry)
    );
    if (undoRecurringRule) {
      setRecurringRules((list) => [...list, undoRecurringRule]);
    }
    dismissUndo();
  }, [undo, undoRecurringRule, undoRecurringEntries, dismissUndo]);

  const clearAll = useCallback(() => {
    setEntries([]);
    setRecurringRules([]);
    dismissUndo();
  }, [dismissUndo]);

  const exportBudget = useCallback((): string => {
    const data: BudgetExport = {
      version: 1,
      exportedAt: Date.now(),
      currency,
      entries,
      recurringRules,
      tags,
      savedDescriptions,
    };
    return JSON.stringify(data, null, 2);
  }, [currency, entries, recurringRules, tags, savedDescriptions]);

  const importBudget = useCallback(
    (json: string) => {
      let data: BudgetExport;
      try {
        data = JSON.parse(json);
      } catch {
        throw new Error("Invalid JSON.");
      }
      if (!data || typeof data !== "object" || !Array.isArray(data.entries)) {
        throw new Error("Invalid budget file.");
      }
      setEntries(data.entries ?? []);
      setRecurringRules(data.recurringRules ?? []);
      setTags(data.tags ?? []);
      setSavedDescriptions(data.savedDescriptions ?? []);
      if (typeof data.currency === "string" && data.currency) setCurrency(data.currency);
      dismissUndo();
    },
    [dismissUndo, setCurrency]
  );

  const addTag = useCallback((input: TagInput) => {
    setTags((list) => [...list, makeTag(input)]);
  }, []);

  const updateTag = useCallback((id: string, input: TagInput) => {
    setTags((list) => list.map((t) => (t.id === id ? { ...t, ...input } : t)));
    setEntries((list) =>
      list.map((e) => (e.tagId === id && e.type !== input.kind ? { ...e, tagId: undefined } : e))
    );
    setRecurringRules((list) =>
      list.map((rule) =>
        rule.tagId === id && rule.type !== input.kind ? { ...rule, tagId: undefined } : rule
      )
    );
  }, []);

  const deleteTag = useCallback((id: string) => {
    setTags((list) => list.filter((t) => t.id !== id));
    setEntries((list) => list.map((e) => (e.tagId === id ? { ...e, tagId: undefined } : e)));
    setRecurringRules((list) =>
      list.map((rule) => (rule.tagId === id ? { ...rule, tagId: undefined } : rule))
    );
  }, []);

  const addSavedDescription = useCallback((name: string, type: "income" | "expense" | "both") => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSavedDescriptions((list) =>
      list.some(
        (item) =>
          item.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase() &&
          (item.type === type || item.type === "both" || type === "both")
      )
        ? list
        : [...list, { id: `d${newId()}`, name: trimmed, type }]
    );
  }, []);

  const updateSavedDescription = useCallback((id: string, name: string, type: "income" | "expense" | "both") => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSavedDescriptions((list) =>
      list.map((item) =>
        item.id === id &&
        !list.some(
          (other) =>
            other.id !== id &&
            other.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase() &&
            (other.type === type || other.type === "both" || type === "both")
        )
          ? { ...item, name: trimmed, type }
          : item
      )
    );
  }, []);

  const deleteSavedDescription = useCallback((id: string) => {
    setSavedDescriptions((list) => list.filter((item) => item.id !== id));
  }, []);

  const value = useMemo<BudgetContextValue>(
    () => ({
      loaded,
      syncStatus,
      retrySync,
      entries,
      recurringRules,
      sorted,
      totals,
      tags,
      savedDescriptions,
      tagMap,
      addTag,
      updateTag,
      deleteTag,
      addSavedDescription,
      updateSavedDescription,
      deleteSavedDescription,
      currency,
      setCurrency,
      symbol,
      theme,
      setTheme,
      isDark,
      colors,
      money,
      addEntry,
      updateEntry,
      deleteEntry,
      addRecurringRule,
      updateRecurringRule,
      stopRecurringRule,
      clearAll,
      exportBudget,
      importBudget,
      undo,
      undoDelete,
      dismissUndo,
    }),
    [
      loaded,
      syncStatus,
      retrySync,
      entries,
      recurringRules,
      sorted,
      totals,
      tags,
      savedDescriptions,
      tagMap,
      addTag,
      updateTag,
      deleteTag,
      addSavedDescription,
      updateSavedDescription,
      deleteSavedDescription,
      currency,
      symbol,
      theme,
      setTheme,
      isDark,
      colors,
      money,
      addEntry,
      updateEntry,
      deleteEntry,
      addRecurringRule,
      updateRecurringRule,
      stopRecurringRule,
      clearAll,
      exportBudget,
      importBudget,
      undo,
      undoDelete,
      dismissUndo,
    ]
  );

  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
}