import AsyncStorage from "@react-native-async-storage/async-storage";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const PIN_KEY = "local-auth-pin-v1";
const BIOMETRIC_KEY = "local-auth-biometric-v1";

const secureGet = (k: string) =>
  Platform.OS === "web" ? AsyncStorage.getItem(k) : SecureStore.getItemAsync(k);
const secureSet = (k: string, v: string) =>
  Platform.OS === "web" ? AsyncStorage.setItem(k, v) : SecureStore.setItemAsync(k, v);
const secureDel = (k: string) =>
  Platform.OS === "web" ? AsyncStorage.removeItem(k) : SecureStore.deleteItemAsync(k);

export async function hasBiometrics() {
  if (Platform.OS === "web") return false;
  try {
    const [hardware, enrolled] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ]);
    return hardware && enrolled;
  } catch {
    return false;
  }
}

export async function authenticateWithBiometrics(
  promptMessage: string,
  securityLevel: "weak" | "strong" = "weak"
) {
  if (Platform.OS === "web")
    return { success: false, error: "not_available" as const };
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: "Cancel",
      disableDeviceFallback: true,
      biometricsSecurityLevel: securityLevel,
    });
    return {
      success: result.success,
      error: result.success ? null : ("biometric-failed" as const),
    };
  } catch {
    return { success: false, error: "biometric-error" as const };
  }
}

export async function getStoredPin(): Promise<string | null> {
  try {
    return await secureGet(PIN_KEY);
  } catch {
    return null;
  }
}

export async function isPinSet(): Promise<boolean> {
  const pin = await getStoredPin();
  return Boolean(pin);
}

export async function isBiometricEnabled(): Promise<boolean> {
  try {
    const val = await secureGet(BIOMETRIC_KEY);
    return val === "1";
  } catch {
    return false;
  }
}

export async function verifyPin(pin: string): Promise<{ ok: boolean; error?: string }> {
  const stored = await getStoredPin();
  if (!stored) return { ok: false, error: "no-pin-set" };
  if (stored !== pin) return { ok: false, error: "invalid-pin" };
  return { ok: true };
}

export async function setUpLocalAuth({
  pin,
  enableBiometrics,
}: {
  pin: string;
  enableBiometrics: boolean;
}) {
  await secureSet(PIN_KEY, pin);
  await secureSet(BIOMETRIC_KEY, enableBiometrics ? "1" : "0");
}

export async function removeLocalAuth() {
  await secureDel(PIN_KEY);
  await secureDel(BIOMETRIC_KEY);
}
