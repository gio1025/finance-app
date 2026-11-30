import AsyncStorage from "@react-native-async-storage/async-storage";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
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
import { AppState, Platform } from "react-native";
import { useBudget } from "./budget";
import { useAuth } from "./auth/AuthContext";

export const DEFAULT_PIN_LENGTH: 4 | 6 = 4;
export type PinLength = 4 | 6;
export type LockAfterMs =
  | 0
  | 30_000
  | 60_000
  | 300_000
  | 900_000
  | 1_800_000
  | 3_600_000;
export type BiometricSecurity = "weak" | "strong";

export type AutoLogoutMs =
  | 0
  | 3_600_000
  | 14_400_000
  | 43_200_000
  | 86_400_000
  | 172_800_000;

export const AUTO_LOGOUT_OPTIONS: { value: AutoLogoutMs; label: string }[] = [
  { value: 0, label: "Disabled" },
  { value: 3_600_000, label: "1 hour" },
  { value: 14_400_000, label: "4 hours" },
  { value: 43_200_000, label: "12 hours" },
  { value: 86_400_000, label: "24 hours" },
  { value: 172_800_000, label: "48 hours" },
];

export const LOCK_AFTER_OPTIONS: { value: LockAfterMs; label: string }[] = [
  { value: 0, label: "Immediately" },
  { value: 30_000, label: "30 seconds" },
  { value: 60_000, label: "1 minute" },
  { value: 300_000, label: "5 minutes" },
  { value: 900_000, label: "15 minutes" },
  { value: 1_800_000, label: "30 minutes" },
  { value: 3_600_000, label: "1 hour" },
];

const MAX_TRIES = 5;
const COOLDOWN_MS = 30_000;

const PIN_KEY = "budget-pin-v1";
const BIO_KEY = "budget-lock-biometric-v1";
const FAIL_KEY = "budget-lock-fails-v1"; // "count|until"
const PIN_LENGTH_KEY = "budget-lock-pin-length-v1";
const LOCK_AFTER_KEY = "budget-lock-after-ms-v1";
const BIO_SECURITY_KEY = "budget-lock-biometric-security-v1";
const AUTO_LOGOUT_ENABLED_KEY = "budget-lock-auto-logout-enabled-v1";
const AUTO_LOGOUT_AFTER_KEY = "budget-lock-auto-logout-after-ms-v1";

// The PIN lives in the phone's secure storage (the browser preview falls back to normal storage)
const secureGet = (k: string) =>
  Platform.OS === "web" ? AsyncStorage.getItem(k) : SecureStore.getItemAsync(k);
const secureSet = (k: string, v: string) =>
  Platform.OS === "web" ? AsyncStorage.setItem(k, v) : SecureStore.setItemAsync(k, v);
const secureDel = (k: string) =>
  Platform.OS === "web" ? AsyncStorage.removeItem(k) : SecureStore.deleteItemAsync(k);

async function hasBiometrics() {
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

async function authenticate(
  promptMessage: string,
  securityLevel: BiometricSecurity = "weak"
) {
  if (Platform.OS === "web") return { success: false, error: "not_available" };
  try {
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: "Cancel",
      disableDeviceFallback: true,
      // "strong" on Android requires a Class 3 biometric (fingerprint/face) and blocks weaker
      // sensors plus the device PIN/pattern fallback. Accepted but not enforced on iOS.
      biometricsSecurityLevel: securityLevel,
    });
    return r.success ? { success: true } : { success: false, error: r.error };
  } catch (error) {
    console.warn("Biometric authentication failed to start.", error);
    return { success: false, error: "unknown" };
  }
}

type VerifyResult = { ok: boolean; message: string };

type LockValue = {
  ready: boolean;
  enabled: boolean; // a PIN is set
  locked: boolean;
  covered: boolean; // app is in the background: hide the contents
  biometricAvailable: boolean;
  biometricEnabled: boolean;
  lockedOutUntil: number; // ms timestamp, 0 if none
  pinLength: PinLength;
  lockAfterMs: LockAfterMs;
  biometricSecurityLevel: BiometricSecurity;
  autoLogoutEnabled: boolean;
  autoLogoutAfterMs: AutoLogoutMs;
  verifyPin: (pin: string) => Promise<VerifyResult>;
  setPin: (pin: string) => Promise<void>;
  removePin: () => Promise<void>;
  unlock: () => void;
  setBiometricEnabled: (on: boolean) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  eraseAndUnlock: () => Promise<void>;
  setPinLength: (length: PinLength) => Promise<boolean>;
  setLockAfterMs: (ms: LockAfterMs) => Promise<void>;
  setBiometricSecurityLevel: (level: BiometricSecurity) => Promise<void>;
  setAutoLogoutEnabled: (on: boolean) => Promise<void>;
  setAutoLogoutAfterMs: (ms: AutoLogoutMs) => Promise<void>;
};

const LockContext = createContext<LockValue | null>(null);

export function useLock() {
  const ctx = useContext(LockContext);
  if (!ctx) throw new Error("useLock must be used inside LockProvider");
  return ctx;
}

export function LockProvider({ children }: { children: ReactNode }) {
  const { clearAll } = useBudget();
  const { signOut } = useAuth();
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [locked, setLocked] = useState(false);
  const [inactive, setInactive] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabledState] = useState(false);
  const [lockedOutUntil, setLockedOutUntil] = useState(0);
  const [pinLength, setPinLengthState] = useState<PinLength>(DEFAULT_PIN_LENGTH);
  const [lockAfterMs, setLockAfterMsState] = useState<LockAfterMs>(30_000);
  const [bioSecurity, setBioSecurityState] = useState<BiometricSecurity>("weak");
  const [autoLogoutEnabled, setAutoLogoutEnabledState] = useState(false);
  const [autoLogoutAfterMs, setAutoLogoutAfterMsState] = useState<AutoLogoutMs>(86_400_000);

  const enabledRef = useRef(false);
  const failsRef = useRef(0);
  const untilRef = useRef(0);
  const leftAt = useRef<number | null>(null);

  // Start up: is there a PIN? If so, begin locked
  useEffect(() => {
    (async () => {
      try {
        const [pin, bio, fails, rawLen, rawAfter, rawSec, rawAutoEnabled, rawAutoAfter] = await Promise.all([
          secureGet(PIN_KEY).catch(() => null),
          AsyncStorage.getItem(BIO_KEY).catch(() => null),
          secureGet(FAIL_KEY).catch(() => null),
          AsyncStorage.getItem(PIN_LENGTH_KEY).catch(() => null),
          AsyncStorage.getItem(LOCK_AFTER_KEY).catch(() => null),
          AsyncStorage.getItem(BIO_SECURITY_KEY).catch(() => null),
          AsyncStorage.getItem(AUTO_LOGOUT_ENABLED_KEY).catch(() => null),
          AsyncStorage.getItem(AUTO_LOGOUT_AFTER_KEY).catch(() => null),
        ]);
        const has = !!pin;
        enabledRef.current = has;
        setEnabled(has);
        setLocked(has);
        setBiometricEnabledState(has && bio === "1");
        if (rawLen === "4" || rawLen === "6") setPinLengthState(Number(rawLen) as PinLength);
        if (rawAfter && LOCK_AFTER_OPTIONS.some((o) => o.value === Number(rawAfter)))
          setLockAfterMsState(Number(rawAfter) as LockAfterMs);
        if (rawSec === "weak" || rawSec === "strong") setBioSecurityState(rawSec);
        if (rawAutoEnabled === "1" || rawAutoEnabled === "true")
          setAutoLogoutEnabledState(true);
        if (rawAutoAfter && AUTO_LOGOUT_OPTIONS.some((o) => o.value === Number(rawAutoAfter)))
          setAutoLogoutAfterMsState(Number(rawAutoAfter) as AutoLogoutMs);
        if (fails) {
          const [c, u] = fails.split("|").map(Number);
          failsRef.current = c || 0;
          untilRef.current = u || 0;
          setLockedOutUntil(u > Date.now() ? u : 0);
        }
        setBiometricAvailable(await hasBiometrics());
      } finally {
        setReady(true);
      }
    })();
  }, []);

  // Lock again after time away, and hide the contents while in the background
  useEffect(() => {
    const sub = AppState.addEventListener("change", async (state) => {
      setInactive(state !== "active");
      if (state === "background") leftAt.current = Date.now();
      if (state === "active") {
        void hasBiometrics().then(setBiometricAvailable);
        const away = leftAt.current ? Date.now() - leftAt.current : 0;
        leftAt.current = null;
        if (enabledRef.current && away > lockAfterMs) setLocked(true);
        // Auto-logout works independently of the PIN lock — signs the user out
        // even when app lock is disabled.
        if (autoLogoutEnabled && away > autoLogoutAfterMs) {
          await signOut();
          setLocked(false);
        }
      }
    });
    return () => sub.remove();
  }, [lockAfterMs, autoLogoutEnabled, autoLogoutAfterMs, signOut]);

  const saveFails = useCallback((count: number, until: number) => {
    failsRef.current = count;
    untilRef.current = until;
    setLockedOutUntil(until > Date.now() ? until : 0);
    secureSet(FAIL_KEY, `${count}|${until}`).catch(() => {});
  }, []);

  const verifyPin = useCallback(
    async (pin: string): Promise<VerifyResult> => {
      const wait = untilRef.current - Date.now();
      if (wait > 0) {
        return {
          ok: false,
          message: `Too many attempts. Try again in ${Math.ceil(wait / 1000)}s.`,
        };
      }
      let saved: string | null = null;
      try {
        saved = await secureGet(PIN_KEY);
      } catch {}
      if (saved && saved === pin) {
        saveFails(0, 0);
        return { ok: true, message: "" };
      }
      const count = failsRef.current + 1;
      if (count >= MAX_TRIES) {
        saveFails(0, Date.now() + COOLDOWN_MS);
        return {
          ok: false,
          message: `Too many attempts. Try again in ${COOLDOWN_MS / 1000}s.`,
        };
      }
      saveFails(count, 0);
      const left = MAX_TRIES - count;
      return {
        ok: false,
        message: `Incorrect PIN. ${left} ${left === 1 ? "try" : "tries"} left.`,
      };
    },
    [saveFails]
  );

  const setPin = useCallback(
    async (pin: string) => {
      await secureSet(PIN_KEY, pin);
      saveFails(0, 0);
      enabledRef.current = true;
      setEnabled(true);
    },
    [saveFails]
  );

  const removePin = useCallback(async () => {
    // Keep the lock active if secure storage cannot remove the PIN.
    await secureDel(PIN_KEY);
    await secureDel(FAIL_KEY).catch(() => {});
    await AsyncStorage.removeItem(BIO_KEY).catch((error: unknown) => {
      console.warn("Unable to remove the biometric preference.", error);
    });
    failsRef.current = 0;
    untilRef.current = 0;
    enabledRef.current = false;
    setLockedOutUntil(0);
    setEnabled(false);
    setLocked(false);
    setBiometricEnabledState(false);
  }, []);

  const unlock = useCallback(() => setLocked(false), []);

  const setBiometricEnabled = useCallback(async (on: boolean) => {
    if (on) {
      if (!enabled || !biometricAvailable) return false;
      const attempt = await authenticate(
        "Confirm to turn on biometric unlock",
        bioSecurity
      );
      if (!attempt.success) return false;
    }
    try {
      await AsyncStorage.setItem(BIO_KEY, on ? "1" : "0");
      setBiometricEnabledState(on);
      return true;
    } catch (error) {
      console.warn("Unable to save biometric unlock preference.", error);
      return false;
    }
  }, [enabled, biometricAvailable, bioSecurity]);

  const unlockWithBiometrics = useCallback(async () => {
    if (!biometricEnabled || !biometricAvailable) return false;
    const attempt = await authenticate("Unlock your budget", bioSecurity);
    if (attempt.success) setLocked(false);
    return attempt.success;
  }, [biometricEnabled, biometricAvailable, bioSecurity]);

  // Forgot the PIN: the only way back in is to erase the entries on this device
  const eraseAndUnlock = useCallback(async () => {
    clearAll();
    await removePin();
  }, [clearAll, removePin]);

  const setPinLength = useCallback(
    async (length: PinLength) => {
      if (length === pinLength) return false;
      await AsyncStorage.setItem(PIN_LENGTH_KEY, String(length));
      setPinLengthState(length);
      // A PIN of the old length no longer matches entries of the new length, so clear it.
      if (enabled) {
        await removePin();
        return true; // the PIN was cleared
      }
      return false;
    },
    [enabled, pinLength, removePin]
  );

  const setLockAfterMs = useCallback(
    async (ms: LockAfterMs) => {
      if (ms === lockAfterMs) return;
      await AsyncStorage.setItem(LOCK_AFTER_KEY, String(ms));
      setLockAfterMsState(ms);
    },
    [lockAfterMs]
  );

  const setBiometricSecurityLevel = useCallback(
    async (level: BiometricSecurity) => {
      if (level === bioSecurity) return;
      await AsyncStorage.setItem(BIO_SECURITY_KEY, level);
      setBioSecurityState(level);
    },
    [bioSecurity]
  );

  const setAutoLogoutEnabled = useCallback(async (on: boolean) => {
    await AsyncStorage.setItem(AUTO_LOGOUT_ENABLED_KEY, on ? "1" : "0");
    setAutoLogoutEnabledState(on);
  }, []);

  const setAutoLogoutAfterMs = useCallback(
    async (ms: AutoLogoutMs) => {
      if (ms === autoLogoutAfterMs) return;
      await AsyncStorage.setItem(AUTO_LOGOUT_AFTER_KEY, String(ms));
      setAutoLogoutAfterMsState(ms);
    },
    [autoLogoutAfterMs]
  );

  const value = useMemo<LockValue>(
    () => ({
      ready,
      enabled,
      locked,
      covered: enabled && inactive,
      biometricAvailable,
      biometricEnabled,
      lockedOutUntil,
      pinLength,
      lockAfterMs,
      biometricSecurityLevel: bioSecurity,
      autoLogoutEnabled,
      autoLogoutAfterMs,
      verifyPin,
      setPin,
      removePin,
      unlock,
      setBiometricEnabled,
      unlockWithBiometrics,
      eraseAndUnlock,
      setPinLength,
      setLockAfterMs,
      setBiometricSecurityLevel,
      setAutoLogoutEnabled,
      setAutoLogoutAfterMs,
    }),
    [
      ready,
      enabled,
      locked,
      inactive,
      biometricAvailable,
      biometricEnabled,
      lockedOutUntil,
      pinLength,
      lockAfterMs,
      bioSecurity,
      autoLogoutEnabled,
      autoLogoutAfterMs,
      verifyPin,
      setPin,
      removePin,
      unlock,
      setBiometricEnabled,
      unlockWithBiometrics,
      eraseAndUnlock,
      setPinLength,
      setLockAfterMs,
      setBiometricSecurityLevel,
      setAutoLogoutEnabled,
      setAutoLogoutAfterMs,
    ]
  );

  return <LockContext.Provider value={value}>{children}</LockContext.Provider>;
}
