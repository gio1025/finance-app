import AsyncStorage from "@react-native-async-storage/async-storage";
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
import { supabaseAuthService } from "./supabaseAuthService";
import {
  authenticateWithBiometrics,
  hasBiometrics,
  isBiometricEnabled,
  isPinSet,
  removeLocalAuth,
  setUpLocalAuth,
  verifyPin,
} from "./localAuthService";
import { AuthService, AuthUser, Session, SignUpInput, SocialProvider, authError } from "./types";

const service: AuthService = supabaseAuthService;

const EMAIL_KEY = "budget-last-email-v1";

type Status = "loading" | "signedOut" | "signedIn" | "guest";

type AuthValue = {
  status: Status;
  user: AuthUser | null;
  rememberedEmail: string;
  continueAsGuest: () => Promise<void>;
  /** Each of these throws an error with a code; show it with authErrorMessage(e). */
  signIn: (email: string, password: string, remember: boolean) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<boolean>;
  signInWithProvider: (provider: SocialProvider, remember: boolean) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /* Local quick-login (PIN / biometrics) */
  hasLocalAuth: () => Promise<boolean>;
  isBiometricEnabledLocal: () => Promise<boolean>;
  hasBiometricsLocal: () => Promise<boolean>;
  setUpLocalAuth: (pin: string, enableBiometrics: boolean) => Promise<void>;
  signInWithPin: (pin: string) => Promise<void>;
  signInWithBiometrics: () => Promise<void>;
  removeLocalAuth: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [rememberedEmail, setRememberedEmail] = useState("");
  const guestMode = useRef(false);

  useEffect(() => {
    let active = true;
    let authEventReceived = false;
    let authEventSession: Session | null = null;
    let initialized = false;
    const applySession = (nextSession: Session | null) => {
      setSession(nextSession);
      if (nextSession) {
        guestMode.current = false;
        setStatus("signedIn");
      } else {
        setStatus(guestMode.current ? "guest" : "signedOut");
      }
    };
    const unsubscribe = service.subscribeToAuthChanges((nextSession) => {
      authEventReceived = true;
      authEventSession = nextSession;
      if (!active) return;
      if (!initialized && !nextSession) return;
      applySession(nextSession);
    });

    service
      .getSession()
      .then((restored) => {
        if (!active) return;
        initialized = true;
        applySession(authEventReceived ? authEventSession : restored);
      })
      .catch(() => {
        if (active) {
          initialized = true;
          console.warn("Unable to restore the Supabase session.");
          if (!authEventReceived) guestMode.current = false;
          applySession(authEventReceived ? authEventSession : null);
        }
      });

    AsyncStorage.getItem(EMAIL_KEY)
      .then((email) => {
        if (active && email) setRememberedEmail(email);
      })
      .catch((error: unknown) => {
        console.warn("Unable to load the remembered email.", error);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const finish = useCallback(async (s: Session, remember: boolean) => {
    guestMode.current = false;
    try {
      if (remember) {
        await AsyncStorage.setItem(EMAIL_KEY, s.user.email);
        setRememberedEmail(s.user.email);
      } else {
        await AsyncStorage.removeItem(EMAIL_KEY);
        setRememberedEmail("");
      }
    } catch (error) {
      console.warn("Unable to update the remembered email.", error);
    }
    setSession(s);
    setStatus("signedIn");
  }, []);

  const continueAsGuest = useCallback(async () => {
    guestMode.current = true;
    setSession(null);
    setStatus("guest");
  }, []);

  const signIn = useCallback(
    async (email: string, password: string, remember: boolean) =>
      finish(await service.signIn(email.trim(), password), remember),
    [finish]
  );

  const signUp = useCallback(
    async (input: SignUpInput) => {
      const signedUpSession = await service.signUp(input);
      if (signedUpSession) {
        await finish(signedUpSession, true);
        return true;
      }
      try {
        await AsyncStorage.setItem(EMAIL_KEY, input.email.trim());
      } catch (error) {
        console.warn("Unable to remember the new account email.", error);
      }
      setRememberedEmail(input.email.trim());
      return false;
    },
    [finish]
  );

  const signInWithProvider = useCallback(
    async (provider: SocialProvider, remember: boolean) =>
      finish(await service.signInWithProvider(provider), remember),
    [finish]
  );

  const sendPasswordReset = useCallback(
    (email: string) => service.sendPasswordReset(email.trim()),
    []
  );

  const updatePassword = useCallback(
    (password: string) => service.updatePassword(password),
    []
  );

  const signOut = useCallback(async () => {
    // Guest mode has no remote session to revoke.
    if (session) await service.signOut();
    guestMode.current = false;
    setSession(null);
    setStatus("signedOut");
  }, [session]);

  const hasLocalAuth = useCallback(async () => isPinSet(), []);
  const isBiometricEnabledLocal = useCallback(async () => isBiometricEnabled(), []);
  const hasBiometricsLocal = useCallback(async () => hasBiometrics(), []);
  const setUpLocalAuthCallback = useCallback(async (pin: string, enableBiometrics: boolean) => {
    await setUpLocalAuth({ pin, enableBiometrics });
  }, []);
  const signInWithPin = useCallback(async (pin: string) => {
    const result = await verifyPin(pin);
    if (!result.ok) throw new Error(result.error ?? "invalid-pin");
    const restored = await service.getSession();
    if (!restored) throw authError("no-session");
    finish(restored, true);
  }, [finish]);
  const signInWithBiometrics = useCallback(async () => {
    const result = await authenticateWithBiometrics("Unlock your budget");
    if (!result.success) throw new Error(result.error ?? "biometric-failed");
    const restored = await service.getSession();
    if (!restored) throw authError("no-session");
    finish(restored, true);
  }, [finish]);
  const removeLocalAuthCallback = useCallback(async () => {
    await removeLocalAuth();
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user: session?.user ?? null,
      rememberedEmail,
      continueAsGuest,
      signIn,
      signUp,
      signInWithProvider,
      sendPasswordReset,
      updatePassword,
      signOut,
      hasLocalAuth,
      isBiometricEnabledLocal,
      hasBiometricsLocal,
      setUpLocalAuth: setUpLocalAuthCallback,
      signInWithPin,
      signInWithBiometrics,
      removeLocalAuth: removeLocalAuthCallback,
    }),
    [
      status,
      session,
      rememberedEmail,
      continueAsGuest,
      signIn,
      signUp,
      signInWithProvider,
      sendPasswordReset,
      updatePassword,
      signOut,
      hasLocalAuth,
      isBiometricEnabledLocal,
      hasBiometricsLocal,
      setUpLocalAuthCallback,
      signInWithPin,
      signInWithBiometrics,
      removeLocalAuthCallback,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
