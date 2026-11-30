import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { supabase } from "../lib/supabase";
import {
  AuthScreen,
  ErrorBanner,
  PrimaryButton,
} from "../lib/auth/ui";
import { Palette, useBudget } from "../lib/budget";

export default function Confirmed() {
  const router = useRouter();
  const { colors: C } = useBudget();
  const s = useMemo(() => makeStyles(C), [C]);
  const params = useLocalSearchParams<{ error?: string; error_code?: string; email?: string }>();
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [resendError, setResendError] = useState("");
  const [hasSession, setHasSession] = useState(false);

  const [hashError] = useState(() => {
    if (typeof window === "undefined") return "";
    const h = window.location.hash.replace(/^#/, "");
    const hp = new URLSearchParams(h);
    return hp.get("error") || hp.get("error_code") || "";
  });

  const error = params.error || params.error_code || hashError;

  useEffect(() => {
    let active = true;
    (async () => {
      if (!supabase) return;
      const { data } = await supabase.auth.getSession();
      if (active) setHasSession(Boolean(data.session));
    })();
    return () => {
      active = false;
    };
  }, []);

  const email = params.email ?? "";

  const resend = async () => {
    if (!email || !supabase) return;
    setResending(true);
    setResendError("");
    try {
      const { error: e } = await supabase.auth.resend({ type: "signup", email });
      if (e) throw e;
      setResent(true);
    } catch (e: any) {
      setResendError(e?.message ?? "Could not resend confirmation email.");
    } finally {
      setResending(false);
    }
  };

  const continueOn = () => {
    if (hasSession) router.replace("/(tabs)");
    else router.replace("/login");
  };

  if (error) {
    return (
      <AuthScreen title="Link expired or invalid">
        <ErrorBanner message="This confirmation link has expired or is no longer valid." />
        {!!resendError && <ErrorBanner message={resendError} />}
        {resent && <Text style={s.success}>A new confirmation email has been sent.</Text>}
        {!!email && (
          <PrimaryButton
            label={resending ? "Sending..." : "Resend confirmation email"}
            onPress={resend}
            loading={resending}
          />
        )}
        <PrimaryButton label="Back to log in" onPress={() => router.replace("/login")} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Email confirmed!">
      <View style={s.card}>
        <Text style={s.check}>✓</Text>
        <Text style={s.message}>Your account is ready. You can now log in and start tracking your money.</Text>
      </View>
      <PrimaryButton label="Continue" onPress={continueOn} />
    </AuthScreen>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    card: {
      backgroundColor: C.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: C.line,
      padding: 24,
      alignItems: "center",
      gap: 12,
    },
    check: { fontSize: 48, color: C.income, fontWeight: "700" },
    message: { fontSize: 16, lineHeight: 24, color: C.muted, textAlign: "center" },
    success: { fontSize: 14, color: C.income, textAlign: "center" },
  });
