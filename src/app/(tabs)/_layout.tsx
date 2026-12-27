import { Tabs } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ColorValue, Platform, Text, View, useWindowDimensions } from "react-native";
import { AppIcon } from "../../lib/AppIcon";
import type { AppIconName } from "../../lib/AppIcon";
import { useBudget } from "../../lib/budget";
import { haptics } from "../../lib/haptics";
import { NavigationPreferencesProvider, useNavigationPreferences } from "../../lib/navigationPreferences";
import { layout } from "../../lib/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const icon = (name: AppIconName) => {
  const TabIcon = ({ color }: { color: ColorValue }) => <AppIcon name={name} size={20} color={color} />;
  TabIcon.displayName = `TabIcon(${name})`;
  return TabIcon;
};

export default function TabsLayout() {
  return (
    <NavigationPreferencesProvider>
      <TabNavigator />
    </NavigationPreferencesProvider>
  );
}

function TabNavigator() {
  const { colors: C } = useBudget();
  const { order } = useNavigationPreferences();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= layout.desktopBreakpoint;
  const railWidth = 220;
  const bottom = Math.max(insets.bottom, 8);
  const [loadingTab, setLoadingTab] = useState(false);
  const pendingRoute = useRef<string | null>(null);
  const visitedRoutes = useRef(new Set<string>());
  const loadingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (loadingTimer.current) clearTimeout(loadingTimer.current);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Tabs
        screenListeners={({ navigation, route }) => ({
          tabPress: () => {
            haptics.selection();
            const state = navigation.getState();
            const activeRoute = state.routes[state.index]?.key;
            if (activeRoute === route.key) return;

            if (loadingTimer.current) clearTimeout(loadingTimer.current);
            loadingTimer.current = null;
            pendingRoute.current = visitedRoutes.current.has(route.key) ? null : route.key;
            setLoadingTab(pendingRoute.current !== null);
            if (pendingRoute.current) {
              loadingTimer.current = setTimeout(() => {
                pendingRoute.current = null;
                loadingTimer.current = null;
                setLoadingTab(false);
              }, 1500);
            }
          },
          focus: () => {
            visitedRoutes.current.add(route.key);
            if (pendingRoute.current !== route.key) return;
            pendingRoute.current = null;
            if (loadingTimer.current) clearTimeout(loadingTimer.current);
            // Leave the indicator up briefly so the destination has time to paint.
            loadingTimer.current = setTimeout(() => setLoadingTab(false), 180);
          },
        })}
        screenOptions={{
          headerShown: false,
          freezeOnBlur: true,
          tabBarPosition: desktop ? "left" : "bottom",
          tabBarVariant: desktop ? "material" : "uikit",
          tabBarLabelPosition: desktop ? "beside-icon" : "below-icon",
          tabBarActiveTintColor: C.accent,
          tabBarInactiveTintColor: C.textSecondary,
          tabBarAllowFontScaling: false,
          tabBarItemStyle: desktop
            ? undefined
            : {
                width: `${100 / order.length}%`,
                minWidth: 0,
                alignItems: "center",
                justifyContent: "center",
              },
          tabBarStyle: {
            backgroundColor: C.surface,
            ...(desktop
              ? {
                  width: railWidth,
                  borderRightColor: C.hairline,
                  borderRightWidth: 1,
                  borderTopWidth: 0,
                  paddingHorizontal: 12,
                }
              : {
                   borderTopColor: C.hairline,
                   borderTopWidth: 0,
                   height: 56 + bottom,
                   paddingTop: 2,
                   paddingBottom: bottom,
                }),
          },
          tabBarLabelStyle: desktop
            ? { fontSize: 12, lineHeight: 16, fontWeight: "500" }
             : { fontSize: 9, lineHeight: 12, fontWeight: "600" },
        }}
      >
        {order.map((name) => {
          const options = {
            index: { title: "Home", tabBarIcon: icon("home") },
            transactions: { title: "Transactions", tabBarIcon: icon("transactions") },
            summary: { title: desktop ? "Spending Summary" : "Summary", tabBarIcon: icon("summary") },
            add: { title: "Add", tabBarIcon: icon("add") },
            savings: { title: "Savings", tabBarIcon: icon("savings") },
          }[name];
          return <Tabs.Screen key={name} name={name} options={options} />;
        })}
        <Tabs.Screen name="settings" options={{ title: "Settings", href: null }} />
      </Tabs>
      {loadingTab && (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Loading screen"
          style={{
            position: "absolute",
            top: 0,
             bottom: desktop ? 0 : 56 + bottom,
            left: desktop ? railWidth : 0,
            right: 0,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: C.bg,
            zIndex: 1,
          }}
        >
          <ActivityIndicator size="large" color={C.accent} />
          <Text style={{ marginTop: 12, color: C.textSecondary, fontSize: 15 }}>Loading…</Text>
        </View>
      )}
    </View>
  );
}
