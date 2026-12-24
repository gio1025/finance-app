import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import LockScreen from "../lib/LockScreen";
import UndoBar from "../lib/UndoBar";
import { AuthProvider, useAuth } from "../lib/auth/AuthContext";
import { BudgetProvider, Palette, useBudget } from "../lib/budget";
import { LockProvider, useLock } from "../lib/lock";
import { SavingsProvider } from "../lib/savings";

// Keep the splash screen up until everything needed for the first screen is ready
SplashScreen.preventAutoHideAsync().catch(() => {});

// Each account gets a fresh in-memory budget snapshot before cloud data loads.
function ScopedBudget({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();
  if (status === "loading") return null; // splash stays up while the session is restored
  const scope = user?.id ?? "guest";
  return (
    <BudgetProvider key={scope} userId={user?.id}>
      <SavingsProvider userId={user?.id}>{children}</SavingsProvider>
    </BudgetProvider>
  );
}

function Root() {
  const { isDark, colors, loaded } = useBudget();
  const { ready } = useLock();
  const { status } = useAuth();
  const authenticated = status === "signedIn";
  const canUseApp = authenticated || status === "guest";
  const all = loaded && ready;
  const [rotation, setRotation] = useState(0);
  const s = useMemo(() => makeStyles(colors), [colors]);

  useEffect(() => {
    if (all) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [all]);

  // Spin the icon while loading
  useEffect(() => {
    if (!all) {
      const id = setInterval(() => {
        setRotation((r) => (r + 10) % 360);
      }, 50);
      return () => clearInterval(id);
    }
  }, [all]);

  // First launch: splash covers this. Later (log in / out): loading spinner, no white flash.
  if (!all) return (
    <View style={s.loading}>
      <Animated.View
        style={[
          s.icon,
          { transform: [{ rotate: `${rotation}deg` }] },
        ]}
      >
        <Ionicons name="refresh" size={40} color={colors.accent} />
      </Animated.View>
      <Text style={s.loadingText}>Loading</Text>
    </View>
  );

  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
      >
        {/* PROTECTED: only reachable while logged in */}
        <Stack.Protected guard={canUseApp}>
          <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
          <Stack.Screen name="about" options={{ presentation: "modal" }} />
          <Stack.Screen name="category-management" options={{ presentation: "modal" }} />
          <Stack.Screen name="categories" options={{ presentation: "modal" }} />
          <Stack.Screen name="descriptions" options={{ presentation: "modal" }} />
          <Stack.Screen name="pin" options={{ presentation: "modal" }} />
          <Stack.Screen name="lock-settings" options={{ presentation: "modal" }} />
        </Stack.Protected>

        {/* PUBLIC: only reachable while logged out */}
        <Stack.Protected guard={!authenticated}>
          <Stack.Screen name="login" options={{ animation: "fade" }} />
          <Stack.Screen name="sign-up" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="forgot-password" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="auth/callback" options={{ animation: "fade" }} />
        </Stack.Protected>
        <Stack.Screen name="update-password" options={{ presentation: "modal" }} />
      </Stack>
      <UndoBar />
      <LockScreen />
    </>
  );
}

export default function RootLayout() {
  // Preload the icon font in the background. Rendering is NOT blocked on font
  // load — the @font-face is already in the HTML (injected by Expo SSR) and the
  // browser loads it in parallel. Icons may show as blank boxes for a frame
  // until the font is ready, but the app is never stuck blank if the font load
  // stalls or errors on web.
  void useFonts(Ionicons.font);

  return (
    <AuthProvider>
      <ScopedBudget>
        <LockProvider>
          <Root />
        </LockProvider>
      </ScopedBudget>
    </AuthProvider>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    loading: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: C.bg,
    },
    icon: {
      marginBottom: 12,
    },
    loadingText: {
      fontSize: 16,
      fontWeight: "600",
      color: C.textSecondary,
    },
  });
