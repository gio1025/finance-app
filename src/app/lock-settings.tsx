import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Palette, notify, useBudget } from "../lib/budget";
import {
  useLock,
  PinLength,
  LockAfterMs,
  AutoLogoutMs,
  BiometricSecurity,
  LOCK_AFTER_OPTIONS,
  AUTO_LOGOUT_OPTIONS,
} from "../lib/lock";
import { layout } from "../lib/theme";

const PIN_LENGTHS: PinLength[] = [4, 6];
const BIO_SECURITY_LEVELS: BiometricSecurity[] = ["weak", "strong"];

export default function LockSettingsScreen() {
  const { colors: C } = useBudget();
  const lock = useLock();
  const router = useRouter();
  const s = useMemo(() => makeStyles(C), [C]);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const labelFor = (ms: number) =>
    LOCK_AFTER_OPTIONS.find((o) => o.value === ms)?.label ??
    AUTO_LOGOUT_OPTIONS.find((o) => o.value === ms)?.label ??
    "Unknown";

  const bioLabel = (level: BiometricSecurity) =>
    level === "strong" ? "Maximum" : "Convenience";

  const setAutoLock = async (ms: LockAfterMs) => {
    await lock.setLockAfterMs(ms);
    notify("Auto-lock updated", `Locks again after ${labelFor(ms).toLowerCase()}.`);
  };

  const setPinLength = async (length: PinLength) => {
    const cleared = await lock.setPinLength(length);
    if (cleared) {
      notify(
        "PIN length changed",
        "Your PIN was cleared because it no longer matches the new length. Set a new PIN to keep the app locked."
      );
    } else {
      notify("PIN length updated", `${length}-digit PIN.`);
    }
  };

  const setBioSecurity = async (level: BiometricSecurity) => {
    await lock.setBiometricSecurityLevel(level);
    notify(
      "Biometric security updated",
      `${bioLabel(level)} biometric authentication.`
    );
  };

  const setAutoLogout = async (ms: AutoLogoutMs) => {
    await lock.setAutoLogoutAfterMs(ms);
    await lock.setAutoLogoutEnabled(ms > 0);
    notify(
      "Auto-logout updated",
      ms === 0
        ? "Auto-logout disabled."
        : `Signs out after ${labelFor(ms).toLowerCase()} of inactivity.`
    );
  };

  return (
    <SafeAreaView style={s.screen}>
      <View style={s.top}>
        <Pressable onPress={close} hitSlop={12} accessibilityRole="button">
          <Text style={s.cancel}>Cancel</Text>
        </Pressable>
      </View>
      <View style={s.header}>
        <Text style={s.title}>App lock settings</Text>
        <Text style={s.subtitle}>
          Choose how KuriPot protects your budget when you step away.
        </Text>
      </View>

      <View style={s.section}>
        <Text style={s.sectionTitle}>Auto-lock after</Text>
        {LOCK_AFTER_OPTIONS.map((option) => (
          <Pressable
            key={option.value}
            style={[s.row, lock.lockAfterMs === option.value && s.rowSelected]}
            onPress={() => void setAutoLock(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: lock.lockAfterMs === option.value }}
          >
            <Text style={s.rowLabel}>{labelFor(option.value)}</Text>
            {lock.lockAfterMs === option.value && (
              <Ionicons name="checkmark" size={20} color={C.income} />
            )}
          </Pressable>
        ))}
      </View>

      <View style={s.section}>
        <Text style={s.sectionTitle}>PIN length</Text>
        {PIN_LENGTHS.map((length) => (
          <Pressable
            key={length}
            style={[s.row, lock.pinLength === length && s.rowSelected]}
            onPress={() => void setPinLength(length)}
            accessibilityRole="button"
            accessibilityState={{ selected: lock.pinLength === length }}
          >
            <Text style={s.rowLabel}>{length}-digit PIN</Text>
            {lock.pinLength === length && (
              <Ionicons name="checkmark" size={20} color={C.income} />
            )}
          </Pressable>
        ))}
      </View>

      <View style={s.section}>
        <Text style={s.sectionTitle}>Biometric security</Text>
        {BIO_SECURITY_LEVELS.map((level) => (
          <Pressable
            key={level}
            style={[s.row, lock.biometricSecurityLevel === level && s.rowSelected]}
            onPress={() => void setBioSecurity(level)}
            accessibilityRole="button"
            accessibilityState={{ selected: lock.biometricSecurityLevel === level }}
          >
            <Text style={s.rowLabel}>{bioLabel(level)}</Text>
            <Text style={s.rowSub}>
              {level === "strong"
                ? "Requires a strong fingerprint or face sensor."
                : "Works with any enrolled biometric."}
            </Text>
            {lock.biometricSecurityLevel === level && (
              <Ionicons name="checkmark" size={20} color={C.income} />
            )}
          </Pressable>
        ))}
      </View>

      <View style={s.section}>
        <Text style={s.sectionTitle}>Auto-logout after inactivity</Text>
        {AUTO_LOGOUT_OPTIONS.map((option) => (
          <Pressable
            key={option.value}
            style={[s.row, lock.autoLogoutAfterMs === option.value && s.rowSelected]}
            onPress={() => void setAutoLogout(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: lock.autoLogoutAfterMs === option.value }}
          >
            <Text style={s.rowLabel}>{option.label}</Text>
            {lock.autoLogoutAfterMs === option.value && (
              <Ionicons name="checkmark" size={20} color={C.income} />
            )}
          </Pressable>
        ))}
      </View>

      <View style={s.footer}>
        <Text style={s.footerText}>
          Your PIN always works to unlock, even with biometrics turned on.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    top: { alignItems: "flex-end", paddingHorizontal: 20, paddingTop: layout.pageTop },
    cancel: { fontSize: 17, fontWeight: "700", color: C.ink },
    header: { paddingHorizontal: 24, paddingTop: 12 },
    title: { fontSize: 20, fontWeight: "700", color: C.ink },
    subtitle: { fontSize: 14, color: C.muted, marginTop: 4 },
    section: { marginTop: 24, paddingHorizontal: 24 },
    sectionTitle: { fontSize: 13, fontWeight: "700", color: C.muted, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 10 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 13,
      borderBottomWidth: 1,
      borderBottomColor: C.line,
    },
    rowSelected: { backgroundColor: "rgba(30, 71, 59, 0.06)" },
    rowLabel: { fontSize: 16, color: C.ink },
    rowSub: { fontSize: 13, color: C.muted, marginTop: 2 },
    footer: { marginHorizontal: 24, marginTop: 24, paddingBottom: 20 },
    footerText: { fontSize: 13, color: C.muted },
  });
