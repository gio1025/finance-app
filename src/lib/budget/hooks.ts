import { useMemo, useCallback, useState, useEffect, useRef } from "react";
import type { Entry, RecurringRule, Tag, SavedDescription, BudgetSnapshot } from "./types";
import { useBudget } from "./providers/BudgetProvider";
import { LIGHT, DARK } from "./colors";
import { calculateTotals, sortEntries, sortSavedDescriptionsByUsage, entryDate, toDateStr } from "./utils";
import { materializeDueEntries } from "./recurrence";
import { isSupabaseConfigured } from "../supabase";
import { loadBudgetData, syncBudgetData } from "../budgetData";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Appearance } from "react-native";

const THEME_KEY = "budget-theme-v1";
const LEGACY_DATA_CLEANUP_KEY = "budget-local-data-cleanup-v2";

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

export function useBudgetState(userId?: string) {
  const { colors: C, isDark, theme, setTheme, currency, symbol, money, ...rest } = useBudget();
  
  const palette = useMemo(() => (isDark ? DARK : LIGHT), [isDark]);
  
  return {
    ...rest,
    colors: palette,
    isDark,
    theme,
    setTheme,
    currency,
    symbol,
    money,
  };
}

export function useSpokenMoney() {
  const { currency } = useBudget();
  
  return useCallback(
    (n: number) => {
      try {
        const fmt = new Intl.NumberFormat(undefined, {
          style: "currency",
          currency,
          currencyDisplay: "name",
        });
        return fmt.format(n);
      } catch {
        return String(n);
      }
    },
    [currency]
  );
}

export function useSortedEntries(entries: Entry[]) {
  return useMemo(() => sortEntries(entries), [entries]);
}

export function useTagMap(tags: Tag[]) {
  return useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
}

export function useFilteredEntries(
  entries: Entry[],
  options: {
    datePreset?: string;
    fromDate?: string;
    toDate?: string;
    typeFilter?: "all" | "income" | "expense";
    description?: string;
    tagMap?: Map<string, Tag>;
  }
) {
  return useMemo(() => {
    let filtered = entries;
    
    if (options.datePreset && options.datePreset !== "all" && options.fromDate && options.toDate) {
      filtered = filtered.filter((entry) => {
        const date = entryDate(entry);
        return date >= options.fromDate! && date <= options.toDate!;
      });
    }
    
    if (options.typeFilter && options.typeFilter !== "all") {
      filtered = filtered.filter((entry) => entry.type === options.typeFilter);
    }
    
    if (options.description?.trim()) {
      const query = options.description.trim().toLocaleLowerCase();
      filtered = filtered.filter((entry) => 
        entry.title.toLocaleLowerCase().includes(query) ||
        (entry.tagId && options.tagMap?.get(entry.tagId)?.name.toLocaleLowerCase().includes(query))
      );
    }
    
    return filtered;
  }, [entries, options.datePreset, options.fromDate, options.toDate, options.typeFilter, options.description, options.tagMap]);
}

export function useRecurringRules(entries: Entry[], recurringRules: RecurringRule[]) {
  return useMemo(() => new Map(recurringRules.map((rule) => [rule.id, rule])), [recurringRules]);
}

export function usePeriodTotals(entries: Entry[]) {
  return useMemo(() => calculateTotals(entries), [entries]);
}

export function useSavedDescriptionsForType(
  savedDescriptions: SavedDescription[],
  entries: Entry[],
  type: Entry["type"]
) {
  return useMemo(
    () => sortSavedDescriptionsByUsage(savedDescriptions, entries, type),
    [savedDescriptions, entries, type]
  );
}

export function useBudgetInitialization(userId?: string) {
  const [loaded, setLoaded] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"notConnected" | "syncing" | "synced" | "error">("notConnected");
  const [remoteReady, setRemoteReady] = useState(false);
  
  useEffect(() => {
    let active = true;
    
    async function initialize() {
      setSyncStatus(userId && isSupabaseConfigured ? "syncing" : "notConnected");
      
      try {
        await removeLegacyLocalBudgetData();
        
        const rawTheme = await AsyncStorage.getItem(THEME_KEY);
        
        if (userId && isSupabaseConfigured) {
          try {
            await loadBudgetData(userId, getDefaultSnapshot());
            if (!active) return;
            // The provider will handle setting state
            setRemoteReady(true);
          } catch (error) {
            console.warn("Unable to load budget data from Supabase.", error);
            setSyncStatus("error");
          }
        }
        
        if (rawTheme === "system" || rawTheme === "light" || rawTheme === "dark") {
          // Theme will be set by provider
        }
        
        if (active) setLoaded(true);
      } catch (error) {
        console.warn("Unable to load budget.", error);
        if (active) setLoaded(true);
      }
    }
    
    void initialize();
    
    return () => {
      active = false;
    };
  }, [userId]);
  
  return { loaded, syncStatus, remoteReady, setSyncStatus, setRemoteReady };
}

function getDefaultSnapshot(): BudgetSnapshot {
  return {
    entries: [],
    recurringRules: [],
    tags: [],
    savedDescriptions: [],
    currency: "USD",
  };
}

export function useSyncQueue(userId?: string) {
  const syncQueue = useRef<Promise<void>>(Promise.resolve());
  const retryingSync = useRef(false);
  const snapshotRef = useRef<BudgetSnapshot>(getDefaultSnapshot());
  const cloudSnapshotRef = useRef<BudgetSnapshot>(getDefaultSnapshot());
  
  const queueSync = useCallback(
    (snapshot: BudgetSnapshot) => {
      if (!userId) return Promise.resolve();
      
      const operation = syncQueue.current.then(() => {
        return syncBudgetData(userId, cloudSnapshotRef.current, snapshot).then(() => {
          cloudSnapshotRef.current = snapshot;
        });
      });
      
      syncQueue.current = operation.catch(() => {});
      return operation;
    },
    [userId]
  );
  
  return { queueSync, snapshotRef, cloudSnapshotRef, retryingSync };
}

export function useRecurrenceProcessor(
  recurringRules: RecurringRule[],
  entries: Entry[],
  setEntries: React.Dispatch<React.SetStateAction<Entry[]>>,
  setRecurringRules: React.Dispatch<React.SetStateAction<RecurringRule[]>>
) {
  const processDueRecurrences = useCallback(() => {
    const result = materializeDueEntries(recurringRules, entries, toDateStr(new Date()));
    if (result.entriesChanged) setEntries(result.entries);
    if (result.rulesChanged) setRecurringRules(result.rules);
  }, [recurringRules, entries, setEntries, setRecurringRules]);
  
  return { processDueRecurrences };
}

export function useThemePersistence(theme: "system" | "light" | "dark", loaded: boolean) {
  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(THEME_KEY, theme).catch(() => {});
    (Appearance as any).setColorScheme?.(theme === "system" ? null : theme);
  }, [theme, loaded]);
}

export function useAppStateRecurrence(
  loaded: boolean,
  processDueRecurrences: () => void,
  retrySync: () => Promise<void>,
  syncStatus: string
) {
  useEffect(() => {
    if (!loaded) return;
    
    const subscription = (() => {
      // Using AppState from react-native would require importing it
      // This is a placeholder for the actual implementation
      return { remove: () => {} };
    })();
    
    return () => {
      subscription.remove();
    };
  }, [loaded, processDueRecurrences, retrySync, syncStatus]);
}