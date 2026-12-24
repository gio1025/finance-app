import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Href } from "expo-router";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

export const NAV_ITEMS = ["index", "transactions", "add", "savings", "settings"] as const;
export type NavItem = (typeof NAV_ITEMS)[number];
const NAV_ORDER_KEY = "kuripot-navigation-order-v1";

export function getNavigationHref(item: NavItem): Href {
  return item === "index" ? "/(tabs)" : `/(tabs)/${item}`;
}

function parseNavigationOrder(value: unknown): NavItem[] | null {
  if (!Array.isArray(value)) return null;
  const previousItems = ["index", "transactions", "add", "settings"] as const;
  if (
    value.length === previousItems.length &&
    previousItems.every((item) => value.includes(item)) &&
    value.every(
      (item: unknown) =>
        typeof item === "string" && previousItems.some((previous) => previous === item)
    )
  ) {
    const oldOrder = value as (typeof previousItems)[number][];
    const settingsIndex = oldOrder.indexOf("settings");
    const next: NavItem[] = [...oldOrder];
    next.splice(settingsIndex < 0 ? next.length : settingsIndex, 0, "savings");
    return next;
  }
  if (
    value.length === NAV_ITEMS.length &&
    NAV_ITEMS.every((item) => value.includes(item)) &&
    value.every(
      (item: unknown) => typeof item === "string" && NAV_ITEMS.some((navItem) => navItem === item)
    )
  ) {
    return value as NavItem[];
  }
  return null;
}

export async function getFirstNavigationItem(): Promise<NavItem> {
  try {
    const saved = await AsyncStorage.getItem(NAV_ORDER_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      const order = parseNavigationOrder(parsed);
      if (order) return order[0];
    }
  } catch (error) {
    console.warn("Unable to load navigation order for the landing screen.", error);
  }
  return NAV_ITEMS[0];
}

type Value = {
  order: NavItem[];
  move: (item: NavItem, direction: -1 | 1) => void;
};

const NavigationPreferencesContext = createContext<Value | null>(null);

export function NavigationPreferencesProvider({ children }: { children: ReactNode }) {
  const [order, setOrder] = useState<NavItem[]>([...NAV_ITEMS]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(NAV_ORDER_KEY)
      .then((saved) => {
        if (!active || !saved) return;
        const parsed: unknown = JSON.parse(saved);
        const nextOrder = parseNavigationOrder(parsed);
        if (nextOrder) setOrder(nextOrder);
        else console.warn("Ignoring invalid saved navigation order.");
      })
      .catch((error: unknown) => console.warn("Unable to load navigation order.", error));
    return () => {
      active = false;
    };
  }, []);

  const move = useCallback((item: NavItem, direction: -1 | 1) => {
    const index = order.indexOf(item);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    setOrder(next);
    AsyncStorage.setItem(NAV_ORDER_KEY, JSON.stringify(next)).catch((error: unknown) => {
      console.warn("Unable to save navigation order.", error);
    });
  }, [order]);

  const value = useMemo(() => ({ order, move }), [order, move]);
  return (
    <NavigationPreferencesContext.Provider value={value}>
      {children}
    </NavigationPreferencesContext.Provider>
  );
}

export function useNavigationPreferences() {
  const context = useContext(NavigationPreferencesContext);
  if (!context) throw new Error("useNavigationPreferences must be used inside its provider");
  return context;
}
