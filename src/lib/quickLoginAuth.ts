import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import {
  clearQuickLoginState,
  getQuickLoginState,
  hashPasscode,
  generateSalt,
  isQuickLoginEnabled,
  setQuickLoginState,
  verifyPasscode,
} from "./quickLogin";

const SESSION_EXPIRED_MESSAGE =
  "Your sign-in session has expired. Please sign in with your email and password.";
const NO_CONNECTION_MESSAGE = "No connection, try again.";

function requireClient() {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

// Links a passcode (and optional biometrics) to the current Supabase session.
// Stores the email, refresh token, and a salted hash of the passcode — never
// the password itself. Called after a successful email + password sign-in.
export async function enableQuickLogin(
  pin: string,
  options?: { biometricsEnabled?: boolean }
): Promise<void> {
  const client = requireClient();
  if (!/^\d{4}$/.test(pin)) throw new Error("Enter a 4-digit passcode.");

  const { data } = await client.auth.getSession();
  const session = data.session;
  if (!session?.user.email) {
    throw new Error("No account session. Sign in with email and password first.");
  }

  const salt = await generateSalt();
  await setQuickLoginState({
    version: 1,
    email: session.user.email,
    refreshToken: session.refresh_token,
    passcodeHash: await hashPasscode(salt, pin),
    salt,
    failedAttempts: 0,
    lockedOutUntil: 0,
    biometricsEnabled: Boolean(options?.biometricsEnabled),
  });
}

// Signs in with the stored passcode: verifies it locally, then rotates the
// Supabase session through refreshSession({ refresh_token }). Throws so the
// caller can show the right message and fall back to the password form.
export async function quickSignIn(pin: string): Promise<void> {
  const client = requireClient();
  const state = await getQuickLoginState();
  if (!state) throw new Error("No quick login on this device.");

  const { state: next, outcome } = await verifyPasscode(state, pin);
  if (!outcome.ok) {
    if (outcome.code !== "removed") await setQuickLoginState(next);
    const err = Object.assign(new Error(outcome.message), { code: outcome.code });
    throw err;
  }

  try {
    const { data, error } = await client.auth.refreshSession({
      refresh_token: state.refreshToken,
    });
    if (error) throw error;
    const refreshed = data.session;
    if (!refreshed?.refresh_token) throw new Error("No session returned.");

    // Tokens rotate: persist the new refresh token so the next quick sign-in
    // keeps working. onAuthStateChange (startQuickLoginSync) does the same.
    await setQuickLoginState({
      ...next,
      email: refreshed.user.email ?? state.email,
      refreshToken: refreshed.refresh_token,
      failedAttempts: 0,
      lockedOutUntil: 0,
    });
  } catch (error: any) {
    if (error?.code === "locked-out" || error?.code === "invalid-passcode") throw error;
    if (isAuthRetryableFetchError(error)) {
      // Offline / transient: keep quick login intact and tell the user to retry.
      const err = Object.assign(new Error(NO_CONNECTION_MESSAGE), { code: "network" });
      throw err;
    }
    // Expired / revoked / password changed: quick login can no longer return
    // without a password. Forget this device and fall back to the password form.
    await clearQuickLoginState();
    const err = Object.assign(new Error(SESSION_EXPIRED_MESSAGE), { code: "session-expired" });
    throw err;
  }
}

// Same as quickSignIn, but gated by biometrics instead of the passcode. Used
// after a successful expo-local-authentication check.
export async function quickSignInWithBiometrics(): Promise<void> {
  const client = requireClient();
  const state = await getQuickLoginState();
  if (!state) throw new Error("No quick login on this device.");

  try {
    const { data, error } = await client.auth.refreshSession({
      refresh_token: state.refreshToken,
    });
    if (error) throw error;
    const refreshed = data.session;
    if (!refreshed?.refresh_token) throw new Error("No session returned.");

    await setQuickLoginState({
      ...state,
      email: refreshed.user.email ?? state.email,
      refreshToken: refreshed.refresh_token,
    });
  } catch (error: any) {
    if (isAuthRetryableFetchError(error)) {
      const err = Object.assign(new Error(NO_CONNECTION_MESSAGE), { code: "network" });
      throw err;
    }
    await clearQuickLoginState();
    const err = Object.assign(new Error(SESSION_EXPIRED_MESSAGE), { code: "session-expired" });
    throw err;
  }
}

// Removes the stored passcode, refresh token, and biometrics flag so the
// login screen falls back to the email + password form.
export async function forgetDevice(): Promise<void> {
  await clearQuickLoginState();
}

// Keeps the stored refresh token in sync with Supabase as the session is
// restored or rotated. Only updates when the session email matches the saved
// email, so another account signing in on this device never touches it.
export function startQuickLoginSync(): void {
  const client = requireClient();
  client.auth.onAuthStateChange(async (_event, session) => {
    const event = _event as string;
    if (event !== "SIGNED_IN" && event !== "TOKEN_REFRESHED") return;
    const email = session?.user.email ?? null;
    if (!email) return;

    let state;
    try {
      state = await getQuickLoginState();
    } catch {
      return;
    }
    if (!state || state.email !== email) return;
    if (!session?.refresh_token || session.refresh_token === state.refreshToken) return;

    try {
      await setQuickLoginState({ ...state, refreshToken: session.refresh_token });
    } catch {
      // Storage failures must never break sign-in.
    }
  });
}

export async function changePasscode(currentPin: string, newPin: string): Promise<void> {
  if (!/^\d{4}$/.test(newPin)) throw new Error("Enter a 4-digit passcode.");
  if (currentPin === newPin) throw new Error("New passcode must be different.");

  const state = await getQuickLoginState();
  if (!state) throw new Error("No quick login on this device.");

  const { state: next, outcome } = await verifyPasscode(state, currentPin);
  if (!outcome.ok) {
    if (outcome.code !== "removed") await setQuickLoginState(next);
    throw new Error(outcome.message);
  }

  const salt = await generateSalt();
  await setQuickLoginState({
    ...next,
    passcodeHash: await hashPasscode(salt, newPin),
    salt,
  });
}

export async function setQuickLoginBiometrics(enabled: boolean): Promise<void> {
  if (enabled) {
    const available = await isQuickLoginBiometricsAvailable();
    if (!available) throw new Error("Biometrics are not available on this device.");
  }

  const state = await getQuickLoginState();
  if (!state) throw new Error("No quick login on this device.");
  await setQuickLoginState({ ...state, biometricsEnabled: enabled });
}

export { getQuickLoginState, isQuickLoginEnabled };

async function isQuickLoginBiometricsAvailable(): Promise<boolean> {
  // Imported lazily here to keep quickLoginAuth focused on Supabase flows.
  const { hasBiometrics } = await import("./quickLogin");
  return hasBiometrics();
}
