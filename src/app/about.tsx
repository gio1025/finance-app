import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BrandMark } from "../lib/Brand";
import { Palette, useBudget } from "../lib/budget";
import { layout, SCREEN_INSET, space } from "../lib/theme";
import { PageHeader } from "../lib/ui";

// Replace these with the creator's profile URLs before release.
const GITHUB_URL = "https://github.com/gio1025";
const LINKEDIN_URL = "https://www.linkedin.com/in/giobarrameda/";

export default function About() {
  const { colors: C } = useBudget();
  const s = useMemo(() => makeStyles(C), [C]);
  const router = useRouter();
  const version = Constants.expoConfig?.version ?? "1.0.0";
  const currentYear = new Date().getFullYear();

  const openLink = (url: string) => {
    void Linking.openURL(url).catch(() => {
      Alert.alert("Unable to open link", "Please try again later.");
    });
  };

  return (
    <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.content}
      >
        <Pressable
          style={s.backButton}
          onPress={() => router.dismissTo("/settings")}
          accessibilityRole="button"
          accessibilityLabel="Back to Settings"
          hitSlop={6}
        >
          <Ionicons name="chevron-back" size={20} color={C.accent} />
          <Text style={s.backLabel}>Settings</Text>
        </Pressable>
        <PageHeader
          title="About"
          subtitle="Track your money. Make every peso count."
          style={s.pageHeader}
        />

        <View style={s.heroCard}>
          <BrandMark size={84} />
          <Text style={s.appName}>KuriPot</Text>
          <Text style={s.tagline}>Proud to be kuripot.</Text>
          <View style={s.versionBadge}>
            <Ionicons name="information-circle-outline" size={16} color={C.heroMuted} />
            <Text style={s.version}>Version {version}</Text>
          </View>
        </View>

        <View style={s.infoCard}>
          <Text style={s.sectionTitle}>Behind KuriPot</Text>
          <View style={s.infoRow}>
            <View style={s.infoIcon}>
              <Ionicons name="person-outline" size={20} color={C.accent} />
            </View>
            <View style={s.infoCopy}>
              <Text style={s.infoLabel}>Created by</Text>
              <Text style={s.infoValue}>Gio</Text>
            </View>
          </View>
          <View style={s.divider} />
          <View style={s.infoRow}>
            <View style={s.infoIcon}>
              <Ionicons name="code-slash-outline" size={20} color={C.accent} />
            </View>
            <View style={s.infoCopy}>
              <Text style={s.infoLabel}>Built with</Text>
              <Text style={s.infoValue}>
                React Native + Expo and AI-assisted development (vibe coding).
              </Text>
            </View>
          </View>
        </View>

        <View style={s.linksCard}>
          <Text style={s.sectionTitle}>Find me online</Text>
          <Pressable
            style={s.linkRow}
            onPress={() => openLink(GITHUB_URL)}
            accessibilityRole="link"
            accessibilityHint="Opens Gio’s GitHub profile"
          >
            <Ionicons name="logo-github" size={23} color={C.textPrimary} />
            <Text style={s.linkLabel}>GitHub</Text>
            <Ionicons name="chevron-forward" size={19} color={C.textSecondary} />
          </Pressable>
          <View style={s.divider} />
          <Pressable
            style={s.linkRow}
            onPress={() => openLink(LINKEDIN_URL)}
            accessibilityRole="link"
            accessibilityHint="Opens Gio’s LinkedIn profile"
          >
            <Ionicons name="logo-linkedin" size={23} color={C.accent} />
            <Text style={s.linkLabel}>LinkedIn</Text>
            <Ionicons name="chevron-forward" size={19} color={C.textSecondary} />
          </Pressable>
        </View>

        <View style={s.privacyCard}>
          <View style={s.privacyIcon}>
            <Ionicons name="shield-checkmark-outline" size={22} color={C.accent} />
          </View>
          <View style={s.privacyCopy}>
            <Text style={s.privacyTitle}>Your data stays yours</Text>
            <Text style={s.privacyText}>
              Your data is saved on this device and syncs to your account when you’re signed in.
            </Text>
          </View>
        </View>

        <View style={s.definitionCard}>
          <View style={s.definitionHeading}>
            <Ionicons name="book-outline" size={18} color={C.accent} />
            <Text style={s.definitionTerm}>Kuripot (n.)</Text>
          </View>
          <Text style={s.definitionText}>
            Someone who knows where every peso goes, and makes it count.
          </Text>
        </View>

        <Text style={s.copyright}>© {currentYear} Gio. All rights reserved.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.canvas },
    content: {
      width: "100%",
      maxWidth: layout.readingMaxWidth,
      alignSelf: "center",
      paddingHorizontal: SCREEN_INSET,
      paddingTop: layout.pageTop,
      paddingBottom: 40,
      gap: space.lg,
    },
    pageHeader: { marginBottom: 0 },
    backButton: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 4,
      paddingHorizontal: 8,
      borderRadius: 12,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.hairline,
    },
    backLabel: { fontSize: 16, fontWeight: "600", color: C.accent },
    heroCard: {
      alignItems: "center",
      paddingHorizontal: space.xl,
      paddingVertical: space.xxl,
      borderRadius: 24,
      backgroundColor: C.heroBg,
      gap: space.sm,
    },
    appName: { fontSize: 30, fontWeight: "800", color: C.heroText, letterSpacing: -0.6 },
    version: { fontSize: 13, fontWeight: "600", color: C.heroMuted },
    versionBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.xs,
      marginTop: space.sm,
      paddingHorizontal: space.md,
      paddingVertical: space.xs,
      borderRadius: 20,
      backgroundColor: "rgba(255,255,255,0.10)",
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.14)",
    },
    tagline: {
      fontSize: 17,
      fontWeight: "600",
      color: C.heroIncome,
      textAlign: "center",
    },
    infoCard: {
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      borderRadius: 20,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.hairline,
    },
    infoRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      paddingVertical: space.md,
    },
    infoIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: C.accentSoft,
    },
    infoCopy: { flex: 1, gap: space.xs },
    infoLabel: { fontSize: 13, fontWeight: "600", color: C.textSecondary },
    infoValue: { fontSize: 16, lineHeight: 23, color: C.textPrimary },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: C.hairline },
    linksCard: {
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.xs,
      borderRadius: 20,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.hairline,
    },
    sectionTitle: {
      marginBottom: space.xs,
      fontSize: 15,
      fontWeight: "700",
      color: C.textSecondary,
    },
    linkRow: {
      minHeight: 60,
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
    },
    linkLabel: { flex: 1, fontSize: 16, fontWeight: "600", color: C.textPrimary },
    privacyCard: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: space.md,
      padding: space.lg,
      borderRadius: 20,
      backgroundColor: C.fillSubtle,
    },
    privacyIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: C.surface,
    },
    privacyCopy: { flex: 1, gap: space.xs },
    privacyTitle: { fontSize: 16, fontWeight: "700", color: C.textPrimary },
    privacyText: { fontSize: 14, lineHeight: 21, color: C.textSecondary },
    definitionCard: {
      padding: space.lg,
      borderRadius: 20,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.hairline,
      gap: space.sm,
    },
    definitionHeading: { flexDirection: "row", alignItems: "center", gap: space.sm },
    definitionTerm: { fontSize: 16, fontWeight: "700", color: C.accent },
    definitionText: { fontSize: 15, lineHeight: 23, color: C.textPrimary },
    copyright: { paddingTop: 4, fontSize: 14, textAlign: "center", color: C.textSecondary },
  });
