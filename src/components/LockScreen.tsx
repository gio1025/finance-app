import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import PinPad from "../lib/PinPad";
import { Palette, useBudget } from "../lib/budget";

type Props = {
  email: string;
  onVerify: (passcode: string) => Promise<void>;
  onBiometric: () => Promise<void>;
  biometricEnabled: boolean;
  biometricAvailable: boolean;
  error: string;
  lockedOutUntil: number;
};

export default function QuickLoginLockScreen({
  email,
  onVerify,
  onBiometric,
  biometricEnabled,
  biometricAvailable,
  error,
  lockedOutUntil,
}: Props) {
  const { colors: C } = useBudget();
  const s = useMemo(() => makeStyles(C), [C]);
  const [showPasscode, setShowPasscode] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const biometricInFlight = useRef(false);
  const [now, setNow] = useState(0);

  const disabled = lockedOutUntil > 0;
  const remaining = disabled ? Math.max(0, Math.ceil((lockedOutUntil - now) / 1000)) : 0;

  useEffect(() => {
    if (!disabled) return;
    const initial = setTimeout(() => setNow(Date.now()), 0);
    const id = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= lockedOutUntil) clearInterval(id);
    }, 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
    };
  }, [disabled, lockedOutUntil]);

  const handleBiometric = useCallback(async () => {
    if (biometricInFlight.current) return;
    biometricInFlight.current = true;
    setBiometricBusy(true);
    try {
      await onBiometric();
    } finally {
      biometricInFlight.current = false;
      setBiometricBusy(false);
    }
  }, [onBiometric]);

  const prompted = useRef(false);
  useEffect(() => {
    if (!biometricEnabled || !biometricAvailable || prompted.current) return;
    prompted.current = true;
    const id = setTimeout(() => {
      void handleBiometric();
    }, 350);
    return () => clearTimeout(id);
  }, [biometricEnabled, biometricAvailable, handleBiometric]);

  const handleComplete = async (passcode: string) => {
    try {
      await onVerify(passcode);
    } catch {
      // onVerify surfaces its own errors
    }
  };

  const shownError = remaining > 0 ? `Too many attempts. Try again in ${remaining}s.` : error;

  return (
    <SafeAreaView style={s.cover} edges={["top", "left", "right"]} accessibilityViewIsModal>
      <ScrollView
        contentContainerStyle={s.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.center}>
          <View style={s.iconCircle}>
            <Ionicons name="lock-closed" size={30} color={C.onAccent} />
          </View>
          <Text style={s.appName}>KuriPot</Text>
          <Text style={s.welcome}>
            Sign in as <Text style={s.welcomeEmail}>{email}</Text>
          </Text>
          {disabled && (
            <View style={s.lockoutBanner}>
              <Ionicons name="alert-circle-outline" size={18} color={C.negative} />
              <Text style={s.lockoutText}>
                Too many attempts. Try again in {remaining}s.
              </Text>
            </View>
          )}
          {!disabled && shownError && (
            <View style={s.errorBanner}>
              <Ionicons name="alert-circle-outline" size={18} color={C.expense} />
              <Text style={s.errorText}>{shownError}</Text>
            </View>
          )}
          {!showPasscode && biometricEnabled && biometricAvailable && !disabled && (
            <Pressable
              style={[s.biometricButton, biometricBusy && s.biometricButtonBusy]}
              onPress={handleBiometric}
              disabled={biometricBusy}
              accessibilityRole="button"
              accessibilityLabel={biometricBusy ? "Verifying biometrics…" : "Unlock with biometrics"}
            >
              <Ionicons
                name={biometricBusy ? "reload-circle" : "finger-print"}
                size={22}
                color={C.onAccent}
                style={biometricBusy ? s.biometricLoader : undefined}
              />
              <Text style={[s.biometricButtonText, biometricBusy && s.biometricButtonBusyText]}>
                {biometricBusy ? "Verifying…" : "Unlock with biometrics"}
              </Text>
            </Pressable>
          )}
          {!showPasscode && !disabled && (
            <Pressable
              style={s.passcodeButton}
              onPress={() => setShowPasscode(true)}
              accessibilityRole="button"
              accessibilityLabel="Enter passcode"
            >
              <Ionicons name="lock-closed" size={20} color={C.ink} />
              <Text style={s.passcodeButtonText}>Enter passcode</Text>
            </Pressable>
          )}
          {showPasscode && !disabled && (
            <>
              <PinPad
                title="Enter your passcode"
                subtitle="4 digits"
                error={shownError}
                disabled={disabled}
                biometricDisabled={biometricBusy}
                pinLength={4}
                onComplete={handleComplete}
                onBiometric={biometricEnabled && !disabled ? handleBiometric : undefined}
              />
              <Pressable
                style={[s.biometricButton, biometricBusy && s.biometricButtonBusy]}
                onPress={handleBiometric}
                disabled={biometricBusy}
                accessibilityRole="button"
                accessibilityLabel={biometricBusy ? "Verifying biometrics…" : "Use biometrics"}
              >
                <Ionicons
                  name={biometricBusy ? "reload-circle" : "finger-print"}
                  size={22}
                  color={C.onAccent}
                  style={biometricBusy ? s.biometricLoader : undefined}
                />
                <Text style={[s.biometricButtonText, biometricBusy && s.biometricButtonBusyText]}>
                  {biometricBusy ? "Verifying…" : "Use biometrics"}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    cover: { backgroundColor: C.bg, zIndex: 100, elevation: 100 },
    scrollContent: {
      paddingHorizontal: 24,
      paddingVertical: 20,
      alignItems: "center",
      minHeight: "100%",
      justifyContent: "center",
      gap: 14,
    },
    center: {
      alignItems: "center",
      width: "100%",
      maxWidth: 340,
      gap: 14,
    },
    iconCircle: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: C.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    appName: {
      fontSize: 24,
      fontWeight: "800",
      color: C.ink,
      letterSpacing: -0.5,
      textAlign: "center",
    },
    welcome: {
      fontSize: 16,
      color: C.textSecondary,
      textAlign: "center",
    },
    welcomeEmail: { fontWeight: "700", color: C.ink },
    lockoutBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: C.expenseSoft ?? C.expense,
      maxWidth: "100%",
    },
    lockoutText: {
      fontSize: 13,
      fontWeight: "600",
      color: C.negative,
      textAlign: "center",
    },
    errorBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: C.expenseSoft ?? C.expense,
      maxWidth: "100%",
    },
    errorText: {
      fontSize: 13,
      fontWeight: "600",
      color: C.expense,
      textAlign: "center",
    },
    biometricButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      minHeight: 52,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: C.accent,
      backgroundColor: C.accent,
      paddingHorizontal: 16,
      width: "100%",
    },
    biometricButtonBusy: {
      opacity: 0.7,
    },
    biometricButtonText: {
      fontSize: 16,
      fontWeight: "700",
      color: C.onAccent,
    },
    biometricButtonBusyText: { color: C.onAccent },
    biometricLoader: {},
    passcodeButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.card,
      width: "100%",
    },
    passcodeButtonText: { fontSize: 15, fontWeight: "700", color: C.ink },
    forgot: { padding: 6 },
    forgotText: {
      fontSize: 14,
      fontWeight: "600",
      color: C.muted,
      textDecorationLine: "underline",
    },
  });
