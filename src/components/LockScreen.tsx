import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  ScrollView,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PinPad from "../lib/PinPad";
import { Palette, useBudget } from "../lib/budget";

type Props = {
  onVerify: (passcode: string) => Promise<void>;
  onBiometric: () => Promise<void>;
  biometricEnabled: boolean;
  biometricAvailable: boolean;
  error: string;
  lockedOutUntil: number;
  verifying: boolean;
};

export default function QuickLoginLockScreen({
  onVerify,
  onBiometric,
  biometricEnabled,
  biometricAvailable,
  error,
  lockedOutUntil,
  verifying,
}: Props) {
  const { colors: C } = useBudget();
  const s = useMemo(() => makeStyles(C), [C]);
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
    <View style={s.cover}>
      <ScrollView
        contentContainerStyle={s.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.center}>
          {disabled && (
            <View style={s.lockoutBanner}>
              <Ionicons name="alert-circle-outline" size={18} color={C.negative} />
              <Text style={s.lockoutText}>
                Too many attempts. Try again in {remaining}s.
              </Text>
            </View>
          )}
          {!disabled && shownError ? (
            <View style={s.errorBanner}>
              <Ionicons name="alert-circle-outline" size={18} color={C.expense} />
              <Text style={s.errorText}>{shownError}</Text>
            </View>
          ) : null}
          {biometricEnabled && biometricAvailable && !disabled && !verifying && (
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
          {!disabled && (verifying || biometricBusy) && (
            <View
              style={s.verifyingWrap}
              accessibilityRole="progressbar"
              accessibilityLabel={verifying ? "Signing in" : "Verifying biometrics"}
            >
              <ActivityIndicator size="large" color={C.accent} />
              <Text style={s.verifyingText}>
                {verifying ? "Signing in…" : "Verifying biometrics…"}
              </Text>
            </View>
          )}
          {!disabled && !verifying && !biometricBusy && (
            <PinPad
              title="Enter your passcode"
              subtitle="4 digits"
              error={shownError}
              disabled={disabled}
              biometricDisabled={biometricBusy}
              pinLength={4}
              onComplete={handleComplete}
            />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    cover: { backgroundColor: "transparent" },
    scrollContent: {
      paddingHorizontal: 10,
      paddingVertical: 8,
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
    },
    center: {
      alignItems: "center",
      width: "100%",
      maxWidth: 280,
      gap: 10,
    },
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
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.accent,
      backgroundColor: C.accent,
      paddingHorizontal: 14,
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
    forgot: { padding: 6 },
    forgotText: {
      fontSize: 14,
      fontWeight: "600",
      color: C.muted,
      textDecorationLine: "underline",
    },
    verifyingWrap: {
      alignItems: "center",
      justifyContent: "center",
      gap: 14,
      minHeight: 180,
    },
    verifyingText: { fontSize: 16, fontWeight: "600", color: C.muted },
  });
