import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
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
  lockedOutUntil: number; // epoch ms, 0 when no lockout is active
  onForgot: () => void;
};

export default function QuickLoginLockScreen({
  email,
  onVerify,
  onBiometric,
  biometricEnabled,
  biometricAvailable,
  error,
  lockedOutUntil,
  onForgot,
}: Props) {
  const { colors: C } = useBudget();
  const s = useMemo(() => makeStyles(C), [C]);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const biometricInFlight = useRef(false);
  const [now, setNow] = useState(0);

  const disabled = lockedOutUntil > 0;
  const remaining = disabled ? Math.max(0, Math.ceil((lockedOutUntil - now) / 1000)) : 0;

  // Countdown while locked out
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

  // Ask for Face ID / fingerprint as soon as the screen appears
  const prompted = useRef(false);
  useEffect(() => {
    if (!biometricEnabled || !biometricAvailable || prompted.current) return;
    prompted.current = true;
    const id = setTimeout(() => {
      void handleBiometric();
    }, 350);
    return () => clearTimeout(id);
  }, [biometricEnabled, biometricAvailable, handleBiometric]);

  const handleForgot = () => {
    prompted.current = false;
    onForgot();
  };

  const handleComplete = async (passcode: string) => {
    try {
      await onVerify(passcode);
    } catch {
      // onVerify surfaces its own errors
    }
  };

  const shownError = remaining > 0 ? `Too many attempts. Try again in ${remaining}s.` : error;

  return (
    <SafeAreaView style={[StyleSheet.absoluteFill, s.cover]} accessibilityViewIsModal>
      <View style={s.center}>
        <Text style={s.appName}>KuriPot</Text>
        <Text style={s.welcome}>Sign in as <Text style={s.welcomeEmail}>{email}</Text></Text>
        <View style={s.iconCircle}>
          <Ionicons name="lock-closed" size={28} color={C.ink} />
        </View>
        <PinPad
          title="Enter your passcode"
          subtitle="4 digits"
          error={shownError}
          disabled={disabled}
          biometricDisabled={biometricBusy}
          pinLength={4}
          onComplete={handleComplete}
          onBiometric={biometricEnabled ? handleBiometric : undefined}
        />
        <Pressable
          onPress={handleForgot}
          hitSlop={12}
          style={s.forgot}
          accessibilityRole="button"
        >
          <Text style={s.forgotText}>Forgot passcode? Sign in with password</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    cover: { backgroundColor: C.bg, zIndex: 100, elevation: 100 },
    appName: {
      fontSize: 20,
      fontWeight: "700",
      color: C.ink,
      marginBottom: 6,
      letterSpacing: -0.4,
    },
    welcome: { fontSize: 15, color: C.muted, textAlign: "center", marginBottom: 12 },
    welcomeEmail: { fontWeight: "700", color: C.ink },
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 },
    iconCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: C.highlight,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 10,
    },
    forgot: { marginTop: 22, padding: 6 },
    forgotText: { fontSize: 15, fontWeight: "600", color: C.muted, textDecorationLine: "underline" },
  });
