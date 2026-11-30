import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";
import "react-native-url-polyfill/auto";
import { quickLoginFetch } from "./quickLogin";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

// SecureStore has platform-specific limits for individual values, so split the
// serialized Supabase session into UTF-8-safe chunks below that limit.
const SECURE_CHUNK_BYTES = 1600;
const MAX_SECURE_CHUNKS = 128;

function utf8Length(value: string) {
  let bytes = 0;
  for (const char of value) {
    const codePoint = char.codePointAt(0) ?? 0;
    bytes += codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
  }
  return bytes;
}

function splitSecureValue(value: string) {
  const chunks: string[] = [];
  let chunk = "";
  let bytes = 0;
  for (const char of value) {
    const charBytes = utf8Length(char);
    if (bytes + charBytes > SECURE_CHUNK_BYTES) {
      chunks.push(chunk);
      chunk = "";
      bytes = 0;
    }
    chunk += char;
    bytes += charBytes;
  }
  if (chunk) chunks.push(chunk);
  if (chunks.length > MAX_SECURE_CHUNKS) {
    throw new Error("The secure session is too large to store on this device.");
  }
  return chunks;
}

const nativeAuthStorage = {
  async getItem(key: string) {
    const markerKey = `${key}.chunks`;
    const countValue = await SecureStore.getItemAsync(markerKey);
    const count = Number(countValue);
    if (Number.isSafeInteger(count) && count > 0 && count <= MAX_SECURE_CHUNKS) {
      const chunks = await Promise.all(
        Array.from({ length: count }, (_, index) =>
          SecureStore.getItemAsync(`${key}.${index}`)
        )
      );
      return chunks.every((chunk) => chunk !== null) ? chunks.join("") : null;
    }

    // Move sessions created by older versions out of unencrypted AsyncStorage.
    const legacyValue = await AsyncStorage.getItem(key);
    if (legacyValue === null) return null;
    try {
      await storeSecureValue(key, legacyValue);
    } catch (error) {
      await AsyncStorage.removeItem(key);
      throw error;
    }
    await AsyncStorage.removeItem(key);
    return legacyValue;
  },
  async setItem(key: string, value: string) {
    await storeSecureValue(key, value);
  },
  async removeItem(key: string) {
    const markerKey = `${key}.chunks`;
    const count = Number(await SecureStore.getItemAsync(markerKey));
    const removals: Promise<void>[] = [
      SecureStore.deleteItemAsync(key),
      SecureStore.deleteItemAsync(markerKey),
      AsyncStorage.removeItem(key),
    ];
    if (Number.isSafeInteger(count) && count > 0 && count <= MAX_SECURE_CHUNKS) {
      for (let index = 0; index < count; index++) {
        removals.push(SecureStore.deleteItemAsync(`${key}.${index}`));
      }
    }
    await Promise.all(removals);
  },
};

async function storeSecureValue(key: string, value: string) {
  const markerKey = `${key}.chunks`;
  const oldCount = Number(await SecureStore.getItemAsync(markerKey));
  const chunks = splitSecureValue(value);
  if (chunks.length === 0) {
    await SecureStore.deleteItemAsync(markerKey);
    await SecureStore.deleteItemAsync(key);
    return;
  }
  await Promise.all(
    chunks.map((chunk, index) => SecureStore.setItemAsync(`${key}.${index}`, chunk))
  );
  await SecureStore.setItemAsync(markerKey, String(chunks.length));
  await SecureStore.deleteItemAsync(key);
  if (Number.isSafeInteger(oldCount) && oldCount > chunks.length && oldCount <= MAX_SECURE_CHUNKS) {
    await Promise.all(
      Array.from({ length: oldCount - chunks.length }, (_, index) =>
        SecureStore.deleteItemAsync(`${key}.${chunks.length + index}`)
      )
    );
  }
}

const webAuthStorage = {
  async getItem(key: string) {
    if (typeof window === "undefined") return null;
    const sessionValue = window.sessionStorage.getItem(key);
    if (sessionValue !== null) {
      window.localStorage.removeItem(key);
      return sessionValue;
    }

    // Move the old persistent token to this tab's session and remove its
    // longer-lived localStorage copy. CSP headers further limit injected code.
    const legacyValue = window.localStorage.getItem(key);
    if (legacyValue !== null) {
      try {
        window.sessionStorage.setItem(key, legacyValue);
      } catch (error) {
        window.localStorage.removeItem(key);
        throw error;
      }
      window.localStorage.removeItem(key);
    }
    return legacyValue;
  },
  async setItem(key: string, value: string) {
    if (typeof window !== "undefined") window.sessionStorage.setItem(key, value);
  },
  async removeItem(key: string) {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(key);
      window.localStorage.removeItem(key);
    }
  },
};

export const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        auth: {
          storage: Platform.OS === "web" ? webAuthStorage : nativeAuthStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
        // While quick login is enabled, logout only clears the local session
        // (quickLoginFetch returns 204 for /auth/v1/logout) so the refresh
        // token stays valid on the server and passwordless return works.
        global: { fetch: quickLoginFetch },
      })
    : null;

if (supabase && Platform.OS !== "web") {
  const client = supabase;
  if (AppState.currentState === "active") client.auth.startAutoRefresh();
  AppState.addEventListener("change", (state) => {
    if (state === "active") client.auth.startAutoRefresh();
    else client.auth.stopAutoRefresh();
  });
}
