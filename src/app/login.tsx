import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ElementRef } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useAuth } from "../lib/auth/AuthContext";
import { authErrorCode, authErrorMessage } from "../lib/auth/types";
import { AuthScreen, ErrorBanner, Field, PrimaryButton } from "../lib/auth/ui";
import { validateEmail, validateLoginPassword } from "../lib/auth/validation";
import { Palette, useBudget } from "../lib/budget";
import { supabase } from "../lib/supabase";

export default function Login() {
  const router = useRouter();
  const { colors: C } = useBudget();
  const { signIn, rememberedEmail, continueAsGuest, status, hasLocalAuth, hasBiometricsLocal, signInWithPin, signInWithBiometrics } = useAuth();
  const s = useMemo(() => makeStyles(C), [C]);

  // Controlled inputs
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
  const [quickLogin, setQuickLogin] = useState(false);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [quickLoginError, setQuickLoginError] = useState("");
  const [quickLoginPin, setQuickLoginPin] = useState("");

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
      const [hasPin, bio] = await Promise.all([hasLocalAuth(), hasBiometricsLocal()]);
      if (mounted) {
        setQuickLogin(hasPin || bio);
        setBiometricsAvailable(bio);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [hasLocalAuth, hasBiometricsLocal]);

  const [enteringGuestMode, setEnteringGuestMode] = useState(false);

  useEffect(() => {
    if (enteringGuestMode && status === "guest") router.replace("/");
  }, [enteringGuestMode, router, status]);

  const enterAsGuest = async () => {
    setEnteringGuestMode(true);
    await continueAsGuest();
  };

  const handleQuickLoginPin = async () => {
    const pin = quickLoginPin.trim();
    if (!/^\d{4}$/.test(pin)) {
      setQuickLoginError("Enter a 4-digit passcode.");
      return;
    }
    setQuickLoginError("");
    setFormError("");
    try {
      await signInWithPin(pin);
      router.replace("/");
    } catch (e) {
      setQuickLoginError(authErrorMessage(e));
    }
  };

  const handleQuickLoginBiometric = async () => {
    setQuickLoginError("");
    setFormError("");
    try {
      await signInWithBiometrics();
      router.replace("/");
    } catch (e) {
      setQuickLoginError(authErrorMessage(e));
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
    <AuthScreen title="Welcome back" subtitle="Log in to sync your budget, or continue without an account.">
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

      {quickLogin && (
        <View style={s.quickSection}>
          <Text style={s.quickLabel}>Or sign in with</Text>
          <View style={s.quickRow}>
            <Pressable
              style={[s.quickBtn, quickLoginPin.length > 0 && s.quickBtnActive]}
              onPress={handleQuickLoginPin}
              disabled={loading}
              accessibilityRole="button"
            >
              <Ionicons name="lock-closed" size={20} color={C.ink} />
              <Text style={s.quickBtnText}>Passcode</Text>
            </Pressable>
            {biometricsAvailable && (
              <Pressable
                style={s.quickBtn}
                onPress={handleQuickLoginBiometric}
                disabled={loading}
                accessibilityRole="button"
              >
                <Ionicons name="finger-print" size={20} color={C.ink} />
                <Text style={s.quickBtnText}>Biometrics</Text>
              </Pressable>
            )}
          </View>
          {quickLoginPin.length > 0 && (
            <View style={s.quickPinWrap}>
              <TextInput
                style={s.quickPinInput}
                value={quickLoginPin}
                onChangeText={setQuickLoginPin}
                placeholder="4 digits"
                placeholderTextColor={C.muted}
                keyboardType="numeric"
                maxLength={4}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="go"
                onSubmitEditing={handleQuickLoginPin}
                editable={!loading}
                accessibilityLabel="Passcode"
              />
              {!!quickLoginError && (
                <Text style={s.quickError}>{quickLoginError}</Text>
              )}
            </View>
          )}
          {!quickLoginPin.length && quickLoginError && (
            <Text style={s.quickError}>{quickLoginError}</Text>
          )}
        </View>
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
        <Pressable onPress={() => router.push("/forgot-password")} hitSlop={10} accessibilityRole="button">
          <Text style={s.link}>Forgot password?</Text>
        </Pressable>
      </View>

      <PrimaryButton label="Log in" onPress={submit} loading={loading} />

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
        <Pressable onPress={() => router.push("/sign-up")} hitSlop={10} accessibilityRole="button">
          <Text style={s.link}>Create an account</Text>
        </Pressable>
      </View>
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
    quickSection: { marginTop: 16, gap: 10 },
    quickLabel: { fontSize: 13, color: C.muted, textAlign: "center" },
    quickRow: { flexDirection: "row", justifyContent: "center", gap: 10 },
    quickBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 44,
      minWidth: 110,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.card,
    },
    quickBtnActive: { borderColor: C.accent, backgroundColor: C.accent },
    quickBtnText: { fontSize: 15, fontWeight: "700", color: C.ink },
    quickPinWrap: { marginTop: 8 },
    quickPinInput: {
      width: 120,
      minHeight: 44,
      alignSelf: "center",
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.card,
      paddingHorizontal: 12,
      fontSize: 16,
      color: C.ink,
      textAlign: "center",
    },
    quickError: { fontSize: 13, color: C.expense, textAlign: "center", marginTop: 6 },
  });
