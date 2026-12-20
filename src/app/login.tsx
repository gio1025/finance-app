import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ElementRef } from "react";
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../lib/auth/AuthContext";
import { authErrorCode, authErrorMessage } from "../lib/auth/types";
import { AuthScreen, ErrorBanner, Field, PrimaryButton } from "../lib/auth/ui";
import { validateEmail, validateLoginPassword } from "../lib/auth/validation";
import { Palette, useBudget } from "../lib/budget";
import { supabase } from "../lib/supabase";
import { authenticateWithBiometrics, getQuickLoginState, hasBiometrics } from "../lib/quickLogin";
import { quickSignIn, quickSignInWithBiometrics } from "../lib/quickLoginAuth";
import LockScreen from "../components/LockScreen";

export default function Login() {
  const router = useRouter();
  const { colors: C } = useBudget();
  const { signIn, rememberedEmail, status, continueAsGuest } = useAuth();
  const s = useMemo(() => makeStyles(C), [C]);

  // Controlled inputs (password form)
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const email = emailInput ?? rememberedEmail;
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const passwordRef = useRef<ElementRef<typeof TextInput>>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [resendStatus, setResendStatus] = useState("");

  // Quick login (passcode / biometrics) state
  const [showPasswordForm, setShowPasswordForm] = useState(true);
  const [quickEmail, setQuickEmail] = useState("");
  const [quickError, setQuickError] = useState("");
  const [lockedOutUntil, setLockedOutUntil] = useState(0);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);

  const resendConfirmation = async () => {
    if (!email) return;
    if (!supabase) return;
    setResendStatus("");
    try {
      const { error: e } = await supabase.auth.resend({ type: "signup", email });
      if (e) throw e;
      setResendStatus("A new confirmation email has been sent.");
    } catch (e: any) {
      setResendStatus(e?.message ?? "Could not resend confirmation email.");
    }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      const state = await getQuickLoginState();
      if (!mounted) return;
      if (state?.email) {
        setQuickEmail(state.email);
        setBiometricsEnabled(state.biometricsEnabled);
        setShowPasswordForm(false);
      }
      setBiometricAvailable(await hasBiometrics());
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const [enteringGuestMode, setEnteringGuestMode] = useState(false);

  useEffect(() => {
    if (enteringGuestMode && status === "guest") router.replace("/");
  }, [enteringGuestMode, router, status]);

  const enterAsGuest = async () => {
    setEnteringGuestMode(true);
    // Guest mode has no remote session; quick login is irrelevant here.
    void setShowPasswordForm(true);
    await continueAsGuest();
  };

  const handleSignInWithPasscode = async () => {
    if (!quickEmail) {
      setFormError("Set up passcode first in Settings.");
      return;
    }
    setFormError("");
    setShowPasswordForm(false);
  };

  const handleQuickLoginVerify = async (passcode: string) => {
    setQuickError("");
    setFormError("");
    setLoading(true);
    try {
      await quickSignIn(passcode);
      router.replace("/");
    } catch (e: any) {
      setLoading(false);
      if (e.code === "network") {
        setQuickError("No connection, try again.");
        return;
      }
      if (e.code === "session-expired" || e.code === "removed") {
        setShowPasswordForm(true);
        setQuickError("");
        setFormError(e.message);
        return;
      }
      // Wrong passcode or lockout: refresh lockout state and show the message.
      const st = await getQuickLoginState();
      setLockedOutUntil(st?.lockedOutUntil ?? 0);
      setQuickError(e.message);
    }
  };

  const handleQuickLoginBiometric = async () => {
    setQuickError("");
    setFormError("");
    try {
      const result = await authenticateWithBiometrics("Unlock your account");
      if (!result.success) {
        setQuickError("Biometrics didn't work. Enter your passcode instead.");
        return;
      }
      await quickSignInWithBiometrics();
      router.replace("/");
    } catch (e: any) {
      if (e.code === "network") {
        setQuickError("No connection, try again.");
        return;
      }
      if (e.code === "session-expired" || e.code === "removed") {
        setShowPasswordForm(true);
        setQuickError("");
        setFormError(e.message);
        return;
      }
      setQuickError(e.message);
    }
  };

  const errors = { email: validateEmail(email), password: validateLoginPassword(password) };

  const submit = async () => {
    if (loading) return;
    setSubmitted(true);
    setFormError("");
    setNeedsConfirmation(false);
    if (errors.email || errors.password) return;
    setLoading(true);
    try {
      await signIn(email, password, remember);
      router.replace("/");
    } catch (e) {
      setFormError(authErrorMessage(e));
      setNeedsConfirmation(authErrorCode(e) === "email-not-confirmed");
      setLoading(false);
    }
  };
  return (
    <AuthScreen
      title="Welcome back"
      subtitle="Log in to sync your budget, or continue without an account."
      compact={!showPasswordForm}
    >
      {showPasswordForm ? (
        <>
          {!!formError && <ErrorBanner message={formError} />}

          <Field
            label="Email"
            value={email}
            onChangeText={(t) => {
              setEmailInput(t);
              setFormError("");
              setNeedsConfirmation(false);
            }}
            error={submitted && !email.trim() ? errors.email : ""}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            editable={!loading}
          />

          <Field
            label="Password"
            secure
            inputRef={passwordRef}
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              setFormError("");
              setNeedsConfirmation(false);
            }}
            error={submitted && !password ? errors.password : ""}
            placeholder="Your password"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            editable={!loading}
          />

          {needsConfirmation && (
            <>
              <Text style={s.helpText}>
                Open the latest confirmation email before logging in. If the account is already
                confirmed, try logging in again or use Forgot password to reset your password.
              </Text>
              <Pressable onPress={resendConfirmation} hitSlop={10} accessibilityRole="button">
                <Text style={s.link}>Resend confirmation email</Text>
              </Pressable>
              {!!resendStatus && <Text style={s.helpText}>{resendStatus}</Text>}
            </>
          )}

          <View style={s.optionsRow}>
            <View style={s.rememberWrap}>
              <Switch
                value={remember}
                onValueChange={setRemember}
                trackColor={{ false: C.line, true: C.income }}
                thumbColor="#FFFFFF"
                accessibilityLabel="Remember me"
              />
              <Text style={s.rememberText}>Remember email</Text>
            </View>
            <Pressable
              onPress={() => router.push("/forgot-password")}
              hitSlop={10}
              accessibilityRole="button"
            >
              <Text style={s.link}>Forgot password?</Text>
            </Pressable>
          </View>

          <PrimaryButton label="Log in" onPress={submit} loading={loading} />

          {biometricAvailable && (
            <Pressable
              style={s.biometricButton}
              onPress={handleQuickLoginBiometric}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Unlock with biometrics"
            >
              <Ionicons name="finger-print" size={18} color={C.accent} />
              <Text style={s.biometricButtonText}>Unlock with biometrics</Text>
            </Pressable>
          )}

          <Pressable
            style={s.passcodeFallback}
            onPress={handleSignInWithPasscode}
            accessibilityRole="button"
          >
            <Ionicons name="lock-closed" size={16} color={C.muted} />
            <Text style={s.passcodeFallbackText}>
              {quickEmail ? "Sign in with passcode" : "Set up passcode first in Settings"}
            </Text>
          </Pressable>
        </>
      ) : (
        <>
          <View style={[s.quickCard, s.quickCardCompact]}>
            <Text style={s.quickCardTitle}>Quick sign-in</Text>
            <Text style={[s.quickCardSub, s.quickCardSubCompact]}>
              Sign in as {quickEmail}
            </Text>
            <LockScreen
              onVerify={handleQuickLoginVerify}
              onBiometric={handleQuickLoginBiometric}
              biometricEnabled={biometricsEnabled}
              biometricAvailable={biometricAvailable}
              error={quickError}
              lockedOutUntil={lockedOutUntil}
              verifying={loading}
            />
            {!loading && (
              <View style={[s.quickCardFooter, s.quickCardFooterCompact]}>
                <Pressable
                  onPress={() => setShowPasswordForm(true)}
                  hitSlop={10}
                  accessibilityRole="button"
                >
                  <Text style={s.quickCardLink}>Use password instead</Text>
                </Pressable>
              </View>
            )}
          </View>
        </>
      )}

      {showPasswordForm && (
        <>
          <View style={s.guestSection}>
            <Pressable
              style={[s.guestButton, loading && { opacity: 0.6 }]}
              onPress={enterAsGuest}
              disabled={loading || enteringGuestMode}
              accessibilityRole="button"
            >
              <Text style={s.guestButtonText}>Continue without an account</Text>
            </Pressable>
            <Text style={s.guestNote}>Guest budgets are temporary and are not saved.</Text>
          </View>

          <View style={s.switchRow}>
            <Text style={s.muted}>New here?</Text>
            <Pressable
              onPress={() => router.push("/sign-up")}
              hitSlop={10}
              accessibilityRole="button"
            >
              <Text style={s.link}>Create an account</Text>
            </Pressable>
          </View>
        </>
      )}
    </AuthScreen>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    optionsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    rememberWrap: { flexDirection: "row", alignItems: "center", gap: 10 },
    rememberText: { fontSize: 16, color: C.ink },
    link: { fontSize: 16, fontWeight: "700", color: C.ink },
    muted: { fontSize: 16, color: C.muted },
    helpText: { fontSize: 14, lineHeight: 20, color: C.muted },
    guestSection: { alignItems: "center", gap: 8 },
    guestButton: {
      minHeight: 48,
      width: "100%",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 14,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.card,
    },
    guestButtonText: { fontSize: 16, fontWeight: "700", color: C.ink },
    guestNote: { fontSize: 14, textAlign: "center", color: C.muted },
    switchRow: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 4 },
    quickCard: {
      backgroundColor: C.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: C.line,
      padding: 20,
      marginBottom: 16,
    },
    quickCardCompact: { padding: 16, marginBottom: 0 },
    quickCardTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: C.ink,
      marginBottom: 4,
      textAlign: "center",
    },
    quickCardSub: {
      fontSize: 14,
      color: C.textSecondary,
      textAlign: "center",
      marginBottom: 16,
    },
    quickCardSubCompact: { marginBottom: 10 },
    quickCardFooter: {
      marginTop: 16,
      borderTopWidth: 1,
      borderTopColor: C.line,
      paddingTop: 12,
    },
    quickCardFooterCompact: { marginTop: 12, paddingTop: 10 },
    quickCardLink: {
      fontSize: 15,
      fontWeight: "600",
      color: C.accent,
      textAlign: "center",
    },
    passcodeFallback: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.card,
      marginTop: 10,
    },
    passcodeFallbackText: {
      fontSize: 14,
      fontWeight: "600",
      color: C.muted,
    },
    biometricButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      minHeight: 48,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: C.accent,
      backgroundColor: C.accent,
      marginTop: 10,
    },
    biometricButtonText: {
      fontSize: 15,
      fontWeight: "700",
      color: C.onAccent,
    },
  });

