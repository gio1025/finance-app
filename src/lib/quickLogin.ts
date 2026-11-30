import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import * as LocalAuthentication from "expo-local-authentication";
import { Platform } from "react-native";

// Quick login keeps a Supabase refresh token on this device so a returning
// user can sign in with a 4-digit passcode instead of their password. The
// password itself is never stored.
//
// On native this lives in expo-secure-store (encrypted at rest). On web it
// falls back to localStorage: convenient, but device-local and readable by
// anyone with access to the browser — treat it as convenience-only security.
const STORAGE_KEY = "quick-login-v1";

export const MAX_PASSCODE_ATTEMPTS = 5;
export const LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes
export const MAX_TOTAL_ATTEMPTS = 10; // after this many wrong attempts, forget the device

export type QuickLoginState = {
  version: 1;
  email: string;
  refreshToken: string;
  passcodeHash: string; // base64 SHA-256 of `${salt}:${passcode}`
  salt: string; // hex random bytes
  failedAttempts: number;
  lockedOutUntil: number; // epoch ms, 0 when no lockout is active
  biometricsEnabled: boolean;
};

async function secureGetItem(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function secureSetItem(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // localStorage may be full or blocked in private mode; degrade gracefully
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function secureRemoveItem(key: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(key);
    } catch {}
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function getQuickLoginState(): Promise<QuickLoginState | null> {
  try {
    const raw = await secureGetItem(STORAGE_KEY);
    if (!raw) return null;
    const state = JSON.parse(raw) as QuickLoginState;
    if (!state || state.version !== 1 || !state.email || !state.refreshToken) return null;
    return state;
  } catch {
    return null;
  }
}

export async function setQuickLoginState(state: QuickLoginState): Promise<void> {
  await secureSetItem(STORAGE_KEY, JSON.stringify(state));
}

export async function clearQuickLoginState(): Promise<void> {
  await secureRemoveItem(STORAGE_KEY);
}

export async function isQuickLoginEnabled(): Promise<boolean> {
  const state = await getQuickLoginState();
  return Boolean(state?.email && state.refreshToken);
}

export async function getQuickLoginEmail(): Promise<string | null> {
  const state = await getQuickLoginState();
  return state?.email ?? null;
}

export async function generateSalt(): Promise<string> {
  const bytes = await Crypto.getRandomBytes(16);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashPasscode(salt: string, passcode: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${passcode}`);
}

export type VerifyPasscodeOutcome =
  | { ok: true }
  | {
      ok: false;
      code: "invalid-passcode";
      message: string;
      attemptsLeft?: number;
    }
  | { ok: false; code: "locked-out"; message: string; secondsLeft: number }
  | { ok: false; code: "removed"; message: string };

// Checks a passcode against the stored hash and applies brute-force rules:
// lockout for 5 minutes after every 5 wrong attempts, and wipe the device
// (caller clears quick login) after 10 total wrong attempts.
export async function verifyPasscode(
  state: QuickLoginState,
  passcode: string
): Promise<{ state: QuickLoginState; outcome: VerifyPasscodeOutcome }> {
  const now = Date.now();
  if (state.lockedOutUntil > now) {
    const secondsLeft = Math.ceil((state.lockedOutUntil - now) / 1000);
    return {
      state,
      outcome: {
        ok: false,
        code: "locked-out",
        message: `Too many attempts. Try again in ${secondsLeft}s.`,
        secondsLeft,
      },
    };
  }

  const expected = await hashPasscode(state.salt, passcode);
  if (expected === state.passcodeHash) {
    return {
      state: { ...state, failedAttempts: 0, lockedOutUntil: 0 },
      outcome: { ok: true },
    };
  }

  const count = state.failedAttempts + 1;
  let next: QuickLoginState = { ...state, failedAttempts: count };

  if (count >= MAX_TOTAL_ATTEMPTS) {
    return {
      state: next,
      outcome: {
        ok: false,
        code: "removed",
        message:
          "Too many failed attempts. Quick login was removed from this device. Sign in with your password.",
      },
    };
  }

  if (count % MAX_PASSCODE_ATTEMPTS === 0) {
    const until = now + LOCKOUT_MS;
    next = { ...next, lockedOutUntil: until };
    return {
      state: next,
      outcome: {
        ok: false,
        code: "locked-out",
        message: `Too many attempts. Try again in ${LOCKOUT_MS / 1000}s.`,
        secondsLeft: LOCKOUT_MS / 1000,
      },
    };
  }

  const attemptsLeft = MAX_PASSCODE_ATTEMPTS - (count % MAX_PASSCODE_ATTEMPTS);
  return {
    state: next,
    outcome: {
      ok: false,
      code: "invalid-passcode",
      message: `Incorrect passcode. ${attemptsLeft} ${attemptsLeft === 1 ? "try" : "tries"} left.`,
      attemptsLeft,
    },
  };
}

export async function hasBiometrics(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    const [hardware, enrolled] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ]);
    return Boolean(hardware && enrolled);
  } catch {
    return false;
  }
}

export async function authenticateWithBiometrics(promptMessage: string): Promise<{
  success: boolean;
  error?: string;
}> {
  if (Platform.OS === "web") return { success: false, error: "not_available" };
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: "Cancel",
      // The passcode is our fallback, so never show the OS passcode prompt.
      disableDeviceFallback: true,
    });
    return result.success
      ? { success: true }
      : { success: false, error: "biometric_failed" };
  } catch {
    return { success: false, error: "biometric_error" };
  }
}

// Custom fetch passed to the Supabase client. While quick login is enabled,
// normal logout must clear the session locally without revoking the refresh
// token on the server (passwordless return must stay possible). Intercept
// /auth/v1/logout and return a successful empty response instead. All other
// requests go to the real fetch unchanged.
export const quickLoginFetch = async (
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> => {
  const url = input instanceof URL ? input.href : typeof input === "string" ? input : String(input);
  if (url.includes("/auth/v1/logout") && (await isQuickLoginEnabled())) {
    return new Response(null, { status: 204 });
  }
  return globalThis.fetch(input, init);
};
