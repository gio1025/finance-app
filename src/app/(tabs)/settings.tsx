import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Clipboard,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AccountCard from "../../lib/AccountCard";
import { useAuth } from "../../lib/auth/AuthContext";
import RecurringEntrySheet from "../../lib/RecurringEntrySheet";
import {
  CURRENCIES,
  Palette,
  confirmAction,
  confirmChange,
  entryDate,
  entryLabel,
  showDate,
  sortSavedDescriptionsByUsage,
  useBudget
} from "../../lib/budget";
import type {
  Entry,
  RecurringFrequency,
  RecurringRule,
  SavedDescription,
  SavedDescriptionType,
} from "../../lib/budget";
import { NavItem, useNavigationPreferences } from "../../lib/navigationPreferences";
import { layout, SCREEN_INSET, space } from "../../lib/theme";
import { PageHeader } from "../../lib/ui";
import { isSupabaseConfigured, supabase } from "../../lib/supabase";
import {
  getQuickLoginState,
  hasBiometrics,
  setQuickLoginState,
  verifyPasscode,
} from "../../lib/quickLogin";
import {
  changePasscode,
  enableQuickLogin,
  forgetDevice,
  isQuickLoginEnabled,
  setQuickLoginBiometrics,
} from "../../lib/quickLoginAuth";

const THEMES = [
  { key: "system", label: "System", icon: "phone-portrait-outline" },
  { key: "light", label: "Light", icon: "sunny-outline" },
  { key: "dark", label: "Dark", icon: "moon-outline" },
] as const;
const NAV_LABELS: Record<NavItem, string> = {
  index: "Home",
  transactions: "Activity",
  add: "Add transaction",
  settings: "Settings",
};
const QUICK_LOGIN_SETUP_STEPS = [
  { key: "pin", label: "Passcode", icon: "lock-closed" },
  { key: "confirm", label: "Confirm", icon: "checkmark-circle-outline" },
  { key: "biometric", label: "Biometric", icon: "finger-print" },
  { key: "done", label: "Done", icon: "checkmark-circle" },
] as const;
const QUICK_LOGIN_CHANGE_STEPS = [
  { key: "change-current", label: "Current", icon: "lock-closed" },
  { key: "change-new", label: "New", icon: "create-outline" },
  { key: "change-confirm", label: "Confirm", icon: "checkmark-circle-outline" },
] as const;

export default function Settings() {
  const {
    currency,
    setCurrency,
    theme,
    setTheme,
    entries,
    clearAll,
    colors: C,
    isDark,
    syncStatus,
    retrySync,
    recurringRules,
    addRecurringRule,
    updateRecurringRule,
    stopRecurringRule,
    exportBudget,
    importBudget,
    savedDescriptions,
    addSavedDescription,
    updateSavedDescription,
    deleteSavedDescription,
    tagMap,
    money,
  } = useBudget();
  const s = useMemo(() => makeStyles(C), [C]);
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { order: navOrder, move: moveNavItem } = useNavigationPreferences();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= layout.desktopBreakpoint;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [entryPickerOpen, setEntryPickerOpen] = useState(false);
  const [schedulePickerOpen, setSchedulePickerOpen] = useState(false);
  const [descriptionsOpen, setDescriptionsOpen] = useState(false);
  const [navOrderOpen, setNavOrderOpen] = useState(false);
  const [editingDescription, setEditingDescription] = useState<SavedDescription | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState("");
  const [importError, setImportError] = useState("");
  const [quickLoginOpen, setQuickLoginOpen] = useState(false);
  const [quickLoginStep, setQuickLoginStep] = useState<
    "pin" | "confirm" | "biometric" | "done" | "change-current" | "change-new" | "change-confirm"
  >("pin");
  const [quickLoginPin, setQuickLoginPin] = useState("");
  const [quickLoginConfirmPin, setQuickLoginConfirmPin] = useState("");
  const [quickLoginCurrentPin, setQuickLoginCurrentPin] = useState("");
  const [quickLoginNewPin, setQuickLoginNewPin] = useState("");
  const [quickLoginEnableBiometric, setQuickLoginEnableBiometric] = useState(false);
  const [quickLoginError, setQuickLoginError] = useState("");
  const [quickLoginLoading, setQuickLoginLoading] = useState(false);
  const [quickLoginEmail, setQuickLoginEmail] = useState("");
  const [quickLoginEnabled, setQuickLoginEnabled] = useState(false);
  const [quickLoginStateLoaded, setQuickLoginStateLoaded] = useState(false);
  const [quickLoginStateError, setQuickLoginStateError] = useState("");
  const [quickLoginBiometricsEnabled, setQuickLoginBiometricsEnabled] = useState(false);
  const [quickLoginBiometricAvailable, setQuickLoginBiometricAvailable] = useState(false);
  const [descriptionName, setDescriptionName] = useState("");
  const [descriptionError, setDescriptionError] = useState("");
  const [descriptionType, setDescriptionType] = useState<SavedDescriptionType>("expense");
  const [descriptionListType, setDescriptionListType] = useState<"income" | "expense">("expense");
  const [recurringEntry, setRecurringEntry] = useState<Entry | null>(null);
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const entriesWithoutSchedule = useMemo(
    () => entries.filter((entry) => !entry.recurringId),
    [entries]
  );
  const descriptionsForType = useMemo(
    () =>
      sortSavedDescriptionsByUsage(
        savedDescriptions.filter(
          (description) =>
            description.type === descriptionListType || description.type === "both"
        ),
        entries,
        descriptionListType
      ),
    [savedDescriptions, entries, descriptionListType]
  );

  const current = CURRENCIES.find((c) => c.code === currency) ?? CURRENCIES[0];

  // Matches name, country, code, or symbol
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CURRENCIES;
    return CURRENCIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q)
    );
  }, [query]);

  const closePicker = () => {
    setPickerOpen(false);
    setQuery("");
  };

  const beginAddDescription = () => {
    setEditingDescription({ id: "", name: "", type: descriptionListType });
    setDescriptionName("");
    setDescriptionError("");
    setDescriptionType(descriptionListType);
  };

  const beginEditDescription = (description: SavedDescription) => {
    setEditingDescription(description);
    setDescriptionName(description.name);
    setDescriptionError("");
    setDescriptionType(description.type);
  };

  const cancelDescriptionEdit = () => {
    setEditingDescription(null);
    setDescriptionName("");
    setDescriptionError("");
  };

  const saveDescription = () => {
    const name = descriptionName.trim();
    if (!name) {
      setDescriptionError("Enter a description.");
      return;
    }
    if (
      savedDescriptions.some(
        (description) =>
          description.id !== editingDescription?.id &&
          description.name.toLocaleLowerCase() === name.toLocaleLowerCase() &&
          (description.type === descriptionType ||
            description.type === "both" ||
            descriptionType === "both")
      )
    ) {
      setDescriptionError("That saved description already exists.");
      return;
    }
    if (editingDescription?.id) updateSavedDescription(editingDescription.id, name, descriptionType);
    else addSavedDescription(name, descriptionType);
    cancelDescriptionEdit();
  };

  const closeRecurringSheet = () => {
    setRecurringEntry(null);
    setEditingRule(null);
  };

  const startEditingRule = (rule: RecurringRule) => {
    const source = entries.find((entry) => entry.id === rule.sourceEntryId);
    setRecurringEntry(
      source ?? {
        id: rule.sourceEntryId,
        type: rule.type,
        title: rule.title,
        amount: rule.amount,
        createdAt: new Date(`${rule.startDate}T${rule.time}:00`).getTime(),
        date: rule.startDate,
        time: rule.time,
        tagId: rule.tagId,
        recurringId: rule.id,
      }
    );
    setEditingRule(rule);
  };

  const saveRecurringRule = (frequency: RecurringFrequency, endDate?: string) => {
    if (!recurringEntry) return;
    if (editingRule) updateRecurringRule(editingRule.id, frequency, endDate);
    else addRecurringRule(recurringEntry, frequency, endDate);
    closeRecurringSheet();
  };

  const pickCurrency = (code: string) => {
    closePicker();
    if (code === currency) return;
    const c = CURRENCIES.find((x) => x.code === code);
    if (!c) return;
    // Wait for the sheet to close so the prompt shows on top
    setTimeout(() => {
      confirmChange(
        "Change currency?",
        `Switch to ${c.name} (${c.code})? Amounts you already entered won't be converted.`,
        "Change",
        () => setCurrency(code)
      );
    }, 350);
  };

  const handleExport = () => {
    const json = exportBudget();
    Clipboard.setString(json);
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `budget-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
    setImportError("");
    Alert.alert(
      "Exported",
      "Budget data copied to clipboard." + (Platform.OS === "web" ? " A download also started." : "")
    );
  };

  const handleImport = () => {
    try {
      importBudget(importJson);
      setImportOpen(false);
      setImportJson("");
      setImportError("");
      Alert.alert("Imported", "Budget data imported successfully.");
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Import failed.");
    }
  };

  const loadQuickLoginState = useCallback(async () => {
    try {
      const [state, bioAvailable] = await Promise.all([
        getQuickLoginState(),
        hasBiometrics(),
      ]);
      setQuickLoginStateError("");
      setQuickLoginEmail(state?.email ?? "");
      setQuickLoginEnabled(Boolean(state?.email && state.refreshToken));
      setQuickLoginBiometricsEnabled(Boolean(state?.biometricsEnabled));
      setQuickLoginBiometricAvailable(bioAvailable);
    } catch (error) {
      console.warn("Unable to load quick login settings.", error);
      setQuickLoginEmail("");
      setQuickLoginEnabled(false);
      setQuickLoginBiometricsEnabled(false);
      setQuickLoginBiometricAvailable(false);
      setQuickLoginStateError("Couldn't check saved quick login settings. Tap to retry.");
    } finally {
      setQuickLoginStateLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void Promise.resolve().then(loadQuickLoginState);
  }, [loadQuickLoginState, user]);

  const openQuickLogin = async () => {
    setQuickLoginError("");
    await loadQuickLoginState();
    if (await isQuickLoginEnabled()) {
      setQuickLoginStep("done");
    } else {
      setQuickLoginStep("pin");
      setQuickLoginPin("");
      setQuickLoginConfirmPin("");
      setQuickLoginCurrentPin("");
      setQuickLoginNewPin("");
      setQuickLoginEnableBiometric(quickLoginBiometricAvailable);
    }
    setQuickLoginOpen(true);
  };

  const handleQuickLoginPinComplete = (enteredPin = quickLoginPin) => {
    const pin = enteredPin.trim();
    if (!/^\d{4}$/.test(pin)) {
      setQuickLoginError("Enter a 4-digit passcode.");
      return;
    }
    setQuickLoginPin(pin);
    setQuickLoginError("");
    setQuickLoginConfirmPin("");
    setQuickLoginStep("confirm");
  };

  const handleQuickLoginConfirm = (enteredPin = quickLoginConfirmPin) => {
    if (!/^\d{4}$/.test(enteredPin)) {
      setQuickLoginError("Enter the 4-digit passcode again.");
      return;
    }
    if (enteredPin !== quickLoginPin) {
      setQuickLoginError("Passcodes didn't match. Try again.");
      setQuickLoginConfirmPin("");
      return;
    }
    setQuickLoginConfirmPin(enteredPin);
    setQuickLoginError("");
    setQuickLoginStep("biometric");
  };

  const handleSetupQuickLogin = async () => {
    setQuickLoginLoading(true);
    setQuickLoginError("");
    try {
      await enableQuickLogin(quickLoginPin, {
        biometricsEnabled: quickLoginEnableBiometric,
      });
      setQuickLoginStep("done");
      await loadQuickLoginState();
    } catch (err) {
      setQuickLoginError(err instanceof Error ? err.message : "Couldn't set up quick login.");
    } finally {
      setQuickLoginLoading(false);
    }
  };

  const handleChangePin = () => {
    setQuickLoginOpen(true);
    setQuickLoginStep("change-current");
    setQuickLoginCurrentPin("");
    setQuickLoginNewPin("");
    setQuickLoginConfirmPin("");
    setQuickLoginError("");
  };

  const handleChangeCurrentPin = async () => {
    if (quickLoginLoading) return;
    if (!/^\d{4}$/.test(quickLoginCurrentPin)) {
      setQuickLoginError("Enter your 4-digit current passcode.");
      return;
    }
    setQuickLoginLoading(true);
    try {
      const state = await getQuickLoginState();
      if (!state) {
        setQuickLoginError("No quick login on this device.");
        return;
      }
      // Reuse the stored hash check so a wrong current passcode counts toward
      // the lockout counter instead of being accepted blindly.
      const { state: next, outcome } = await verifyPasscode(state, quickLoginCurrentPin);
      if (!outcome.ok) {
        if (outcome.code === "removed") await forgetDevice();
        else await setQuickLoginState(next);
        setQuickLoginError(outcome.message);
        return;
      }
      await setQuickLoginState(next);
      setQuickLoginError("");
      setQuickLoginStep("change-new");
    } catch (error) {
      setQuickLoginError(
        error instanceof Error ? error.message : "Couldn't verify your current passcode."
      );
    } finally {
      setQuickLoginLoading(false);
    }
  };

  const handleChangeNewPin = async () => {
    if (!/^\d{4}$/.test(quickLoginNewPin)) {
      setQuickLoginError("Enter a 4-digit passcode.");
      return;
    }
    if (quickLoginNewPin === quickLoginCurrentPin) {
      setQuickLoginError("New passcode must be different.");
      return;
    }
    setQuickLoginError("");
    setQuickLoginConfirmPin("");
    setQuickLoginStep("change-confirm");
  };

  const handleChangeConfirmPin = async () => {
    if (!/^\d{4}$/.test(quickLoginConfirmPin)) {
      setQuickLoginError("Enter your new 4-digit passcode again.");
      return;
    }
    if (quickLoginConfirmPin !== quickLoginNewPin) {
      setQuickLoginError("Passcodes didn't match. Try again.");
      setQuickLoginConfirmPin("");
      return;
    }
    setQuickLoginLoading(true);
    setQuickLoginError("");
    try {
      await changePasscode(quickLoginCurrentPin, quickLoginNewPin);
      await loadQuickLoginState();
      setQuickLoginStep("done");
    } catch (err) {
      setQuickLoginError(err instanceof Error ? err.message : "Couldn't change passcode.");
    } finally {
      setQuickLoginLoading(false);
    }
  };

  const handleToggleBiometrics = async () => {
    if (!quickLoginBiometricAvailable) return;
    setQuickLoginLoading(true);
    setQuickLoginError("");
    try {
      await setQuickLoginBiometrics(!quickLoginBiometricsEnabled);
      setQuickLoginEnableBiometric(!quickLoginBiometricsEnabled);
      await loadQuickLoginState();
    } catch (err) {
      setQuickLoginError(err instanceof Error ? err.message : "Couldn't update biometrics.");
    } finally {
      setQuickLoginLoading(false);
    }
  };

  const handleRemoveQuickLogin = async () => {
    try {
      await forgetDevice();
      setQuickLoginOpen(false);
      Alert.alert(
        "Quick login removed",
        "You will need to sign in with email and password again."
      );
    } catch (err) {
      setQuickLoginError(err instanceof Error ? err.message : "Couldn't remove quick login.");
    }
  };

  const handleLogout = async () => {
    // Keeps quick login enabled: the session is cleared locally only, so the
    // passcode still works on the next app start.
    await signOut();
  };

  const handleLogoutForgetDevice = async () => {
    // Forget this device first so the logout interception is off, then revoke
    // the session on the server.
    await forgetDevice();
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut({ scope: "local" });
    } else {
      await signOut();
    }
  };

  const quickLoginSteps = quickLoginStep.startsWith("change")
    ? QUICK_LOGIN_CHANGE_STEPS
    : QUICK_LOGIN_SETUP_STEPS;
  const quickLoginProgress = quickLoginSteps.findIndex((step) => step.key === quickLoginStep);

  return (
    <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[s.scroll, desktop && s.desktopScroll, {
          paddingHorizontal: SCREEN_INSET,
          paddingTop: space.xxl,
          paddingBottom: space.huge,
        }]}
      >
        <PageHeader
          title="Settings"
          subtitle="Manage your account, data, and app preferences."
          style={s.pageHeader}
        />
        <AccountCard />
        {!user && (
          <View style={s.card}>
            <Text style={s.cardTitle}>Guest mode</Text>
            <Text style={s.note}>This guest budget exists only for this session and cannot be saved to an account.</Text>
            <Pressable
              style={s.guestLogout}
              onPress={() => confirmChange(
                "Log out of guest mode?",
                "Your temporary guest budget will be deleted when you log out.",
                "Log out",
                () => { void signOut(); }
              )}
              accessibilityRole="button"
            >
              <Ionicons name="log-out-outline" size={19} color={C.ink} />
              <Text style={s.guestLogoutText}>Log out</Text>
            </Pressable>
          </View>
        )}

        <View style={s.card}>
          <Text style={s.cardTitle}>Your data</Text>
          <Text style={s.note}>
            {entries.length} {entries.length === 1 ? "entry" : "entries"} {user ? "saved." : "in this session."} {user
              ? syncStatus === "synced"
                ? "Your budget is saved to your account."
                : syncStatus === "syncing"
                  ? "Saving your budget to your account..."
                  : syncStatus === "error"
                    ? "Couldn't save to your account. Check your connection and retry."
                    : "Your account data is stored in the cloud."
              : "Guest data is temporary and is not saved."}
          </Text>
          {user && syncStatus === "error" && (
            <Pressable
              style={s.syncAction}
              onPress={() => void retrySync()}
              accessibilityRole="button"
            >
              <Ionicons name="refresh-outline" size={18} color={C.accent} />
              <Text style={s.syncActionText}>Retry cloud save</Text>
            </Pressable>
          )}
          <Pressable
            style={s.manageRow}
            onPress={handleExport}
            accessibilityRole="button"
          >
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>Export data</Text>
              <Text style={s.note}>Copy budget JSON to clipboard.</Text>
            </View>
            <Ionicons name="share-social-outline" size={20} color={C.muted} />
          </Pressable>
          <Pressable
            style={s.manageRow}
            onPress={() => setImportOpen(true)}
            accessibilityRole="button"
          >
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>Import data</Text>
              <Text style={s.note}>Paste budget JSON to replace all data.</Text>
            </View>
            <Ionicons name="arrow-down-circle-outline" size={20} color={C.muted} />
          </Pressable>
          <Pressable
            style={s.dangerBtn}
            onPress={() =>
              confirmAction(
                "Delete all budget data",
                "This removes every entry and recurring schedule. This can't be undone.",
                "Delete all data",
                clearAll
              )
            }
          >
            <Ionicons name="trash-outline" size={18} color={C.expense} />
            <Text style={s.dangerText}>Delete all budget data</Text>
          </Pressable>
        </View>

        {user && (
          <View style={s.card}>
            <Text style={s.cardTitle}>Quick login</Text>
            <Text style={s.note}>
              Sign in faster with a 4-digit passcode or facial recognition instead of entering your email
              and password every time.
            </Text>
            {!quickLoginStateLoaded ? (
              <View style={s.manageRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Checking quick login</Text>
                  <Text style={s.note}>Loading saved passcode and biometric settings…</Text>
                </View>
                <Ionicons name="reload-outline" size={20} color={C.muted} />
              </View>
            ) : quickLoginStateError ? (
              <Pressable
                style={s.manageRow}
                onPress={() => {
                  setQuickLoginStateLoaded(false);
                  void loadQuickLoginState();
                }}
                accessibilityRole="button"
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Quick login unavailable</Text>
                  <Text style={s.note}>{quickLoginStateError}</Text>
                </View>
                <Ionicons name="refresh-outline" size={20} color={C.accent} />
              </Pressable>
            ) : quickLoginEnabled ? (
              <>
                <View style={s.manageRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>Signed in as</Text>
                    <Text style={s.note}>{quickLoginEmail}</Text>
                  </View>
                  <Ionicons name="at" size={20} color={C.muted} />
                </View>
                <Pressable
                  style={s.manageRow}
                  onPress={handleChangePin}
                  accessibilityRole="button"
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>Change passcode</Text>
                    <Text style={s.note}>
                      Your current passcode is required to set a new one.
                    </Text>
                  </View>
                  <Ionicons name="create-outline" size={20} color={C.muted} />
                </Pressable>
                {quickLoginBiometricAvailable && (
                  <Pressable
                    style={s.manageRow}
                    onPress={handleToggleBiometrics}
                    accessibilityRole="button"
                    accessibilityState={{ checked: quickLoginBiometricsEnabled }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={s.cardTitle}>Biometrics</Text>
                      <Text style={s.note}>
                        {quickLoginBiometricsEnabled ? "Enabled" : "Available"}
                      </Text>
                    </View>
                    <Ionicons
                      name={quickLoginBiometricsEnabled ? "checkbox" : "checkbox-outline"}
                      size={24}
                      color={quickLoginBiometricsEnabled ? C.accent : C.muted}
                    />
                  </Pressable>
                )}
                <Pressable
                  style={s.manageRow}
                  onPress={handleLogout}
                  accessibilityRole="button"
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>Log out</Text>
                    <Text style={s.note}>
                      Sign out of your account. Quick login keeps working on this device.
                    </Text>
                  </View>
                  <Ionicons name="log-out-outline" size={19} color={C.ink} />
                </Pressable>
                <Pressable
                  style={[s.manageRow, s.dangerBtn]}
                  onPress={handleLogoutForgetDevice}
                  accessibilityRole="button"
                >
                  <Ionicons name="trash-outline" size={18} color={C.expense} />
                  <Text style={s.dangerText}>Log out &amp; forget this device</Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                style={s.manageRow}
                onPress={openQuickLogin}
                accessibilityRole="button"
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Set up quick login</Text>
                  <Text style={s.note}>Create a passcode and optional biometric login.</Text>
                </View>
                <Ionicons name="finger-print-outline" size={20} color={C.muted} />
              </Pressable>
            )}
          </View>
        )}

        <View style={s.card}>
          <Text style={s.cardTitle}>Appearance</Text>
          <View style={s.segment}>
            {THEMES.map((t) => {
              const active = theme === t.key;
              return (
                <Pressable
                  key={t.key}
                  onPress={() => setTheme(t.key)}
                  style={[s.segBtn, active && s.segBtnActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons name={t.icon} size={18} color={active ? C.onInk : C.ink} />
                  <Text style={[s.segText, active && { color: C.onInk }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={s.card}>
          <Text style={s.cardTitle}>Currency</Text>
          <Pressable
            style={s.currencyField}
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
          >
            <Text style={s.flag}>{current.flag}</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.currencyName}>{current.name}</Text>
              <Text style={s.currencySub}>
                {current.country}, {current.code}
              </Text>
            </View>
            <Text style={s.symbol}>{current.symbol.trim()}</Text>
            <Ionicons name="chevron-down" size={20} color={C.muted} />
          </Pressable>
        </View>

        <Pressable
          style={s.manageRow}
          onPress={() => setDescriptionsOpen(true)}
          accessibilityRole="button"
        >
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>Saved descriptions</Text>
            <Text style={s.note}>
            {savedDescriptions.length} saved · Separate suggestions for income and expenses.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={C.muted} />
        </Pressable>

        <View style={s.card}>
          <View style={s.recurringHeading}>
            <Text style={s.cardTitle}>Recurring transactions</Text>
            <Pressable
              style={s.addSchedule}
              onPress={() =>
                recurringRules.length > 0
                  ? setSchedulePickerOpen(true)
                  : setEntryPickerOpen(true)
              }
              accessibilityRole="button"
              accessibilityLabel={recurringRules.length > 0 ? "Edit recurring transaction" : "Add recurring transaction"}
              disabled={recurringRules.length === 0 && entriesWithoutSchedule.length === 0}
            >
              <Ionicons
                name={recurringRules.length > 0 ? "create-outline" : "add"}
                size={18}
                color={C.onAccent}
              />
              <Text style={s.addScheduleText}>{recurringRules.length > 0 ? "Edit" : "Add"}</Text>
            </Pressable>
          </View>
          {recurringRules.length === 0 ? (
            <Text style={s.note}>No recurring transactions yet.</Text>
          ) : (
            recurringRules.map((rule) => (
              <View key={rule.id} style={s.recurringRow}>
                <View style={s.recurringInfo}>
                  <Text style={s.recurringTitle} numberOfLines={1}>
                    {rule.title.trim() ||
                      (rule.tagId ? tagMap.get(rule.tagId)?.name : undefined) ||
                      (rule.type === "income" ? "Income" : "Expense")}
                  </Text>
                  <Text style={s.recurringDetail}>
                    {money(rule.amount)} · {rule.frequency} · Next {showDate(rule.nextDate)}
                  </Text>
                </View>
                <Pressable
                  style={s.iconAction}
                  onPress={() => startEditingRule(rule)}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${rule.title || "recurring transaction"}`}
                  hitSlop={4}
                >
                  <Ionicons name="create-outline" size={20} color={C.accent} />
                </Pressable>
                <Pressable
                  style={s.iconAction}
                  onPress={() =>
                    confirmAction(
                      "Stop recurring transaction?",
                      "Future transactions will no longer be added. Existing transactions will remain.",
                      "Stop",
                      () => stopRecurringRule(rule.id)
                    )
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Stop ${rule.title || "recurring transaction"}`}
                  hitSlop={4}
                >
                  <Ionicons name="trash-outline" size={20} color={C.expense} />
                </Pressable>
              </View>
            ))
          )}
        </View>

        <Pressable
          style={s.manageRow}
          onPress={() => setNavOrderOpen(true)}
          accessibilityRole="button"
        >
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>Navigation order</Text>
            <Text style={s.note}>Choose the order of tabs on your device.</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={C.muted} />
        </Pressable>

        <Pressable
          style={s.manageRow}
          onPress={() => router.push("/about")}
          accessibilityRole="button"
        >
          <View style={s.aboutRowIcon}>
            <Ionicons name="information-circle-outline" size={22} color={C.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>About</Text>
            <Text style={s.note}>App details, links, and privacy.</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={C.muted} />
        </Pressable>
      </ScrollView>

      <Modal
        visible={navOrderOpen}
        transparent
        animationType={desktop ? "fade" : "slide"}
        onRequestClose={() => setNavOrderOpen(false)}
      >
        <Pressable style={[s.backdrop, desktop && s.desktopModalBackdrop]} onPress={() => setNavOrderOpen(false)}>
          <Pressable style={[s.entryPickerSheet, desktop && s.desktopModalSheet]} onPress={() => {}}>
            <View style={s.grabber} />
            <View style={s.sheetHead}>
              <View style={{ flex: 1 }}>
                <Text style={s.sheetTitle}>Navigation order</Text>
                <Text style={s.descriptionSubtitle}>Choose the order of tabs on your device.</Text>
              </View>
              <Pressable
                onPress={() => setNavOrderOpen(false)}
                hitSlop={12}
                accessibilityLabel="Close navigation order"
              >
                <Ionicons name="close" size={26} color={C.muted} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={s.navOrderSheetList}>
              {navOrder.map((item, index) => (
                <View key={item} style={s.navOrderRow}>
                  <Text style={s.navOrderName}>{index + 1}. {NAV_LABELS[item]}</Text>
                  <View style={s.navOrderActions}>
                    <Pressable
                      style={[s.navMoveButton, index === 0 && s.navMoveDisabled]}
                      onPress={() => moveNavItem(item, -1)}
                      disabled={index === 0}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${NAV_LABELS[item]} earlier`}
                    >
                      <Ionicons
                        name="chevron-up"
                        size={20}
                        color={index === 0 ? C.muted : C.ink}
                      />
                    </Pressable>
                    <Pressable
                      style={[
                        s.navMoveButton,
                        index === navOrder.length - 1 && s.navMoveDisabled,
                      ]}
                      onPress={() => moveNavItem(item, 1)}
                      disabled={index === navOrder.length - 1}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${NAV_LABELS[item]} later`}
                    >
                      <Ionicons
                        name="chevron-down"
                        size={20}
                        color={index === navOrder.length - 1 ? C.muted : C.ink}
                      />
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={importOpen}
        transparent
        animationType={desktop ? "fade" : "slide"}
        onRequestClose={() => {
          setImportOpen(false);
          setImportJson("");
          setImportError("");
        }}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable
            style={[s.backdrop, desktop && s.desktopModalBackdrop]}
            onPress={() => {
              setImportOpen(false);
              setImportJson("");
              setImportError("");
            }}
          >
            <Pressable style={[s.descriptionSheet, desktop && s.desktopModalSheet]} onPress={() => {}}>
              <View style={s.grabber} />
              <View style={s.sheetHead}>
                <View style={{ flex: 1 }}>
                  <Text style={s.sheetTitle}>Import data</Text>
                  <Text style={s.descriptionSubtitle}>
                    Paste a previously exported budget JSON to replace all data.
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setImportOpen(false);
                    setImportJson("");
                    setImportError("");
                  }}
                  hitSlop={12}
                  accessibilityLabel="Close import"
                >
                  <Ionicons name="close" size={26} color={C.muted} />
                </Pressable>
              </View>
              {importError && (
                <View style={s.importErrorWrap}>
                  <Text style={s.importErrorText}>{importError}</Text>
                </View>
              )}
              <TextInput
                style={s.importInput}
                value={importJson}
                onChangeText={setImportJson}
                placeholder="Paste budget JSON here..."
                placeholderTextColor={C.muted}
                keyboardAppearance={isDark ? "dark" : "light"}
                multiline
                numberOfLines={8}
                autoCorrect={false}
                autoCapitalize="none"
                spellCheck={false}
                returnKeyType="done"
                accessibilityLabel="Import JSON"
              />
              <View style={s.descriptionActions}>
                <Pressable
                  style={s.descriptionCancel}
                  onPress={() => {
                    setImportOpen(false);
                    setImportJson("");
                    setImportError("");
                  }}
                  accessibilityRole="button"
                >
                  <Text style={s.descriptionCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[s.descriptionSave, { backgroundColor: C.accent }]}
                  onPress={handleImport}
                  accessibilityRole="button"
                >
                  <Text style={s.descriptionSaveText}>Import</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {user && (
        <Modal
          visible={quickLoginOpen}
          transparent
          animationType={desktop ? "fade" : "slide"}
          onRequestClose={() => setQuickLoginOpen(false)}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={[s.quickLoginModalLayer, desktop && s.quickLoginDesktopLayer]}>
              <Pressable
                style={s.quickLoginBackdrop}
                onPress={() => setQuickLoginOpen(false)}
              />
              <View
                style={[
                  s.descriptionSheet,
                  !desktop && s.quickLoginMobileSheet,
                  desktop && s.quickLoginDesktopSheet,
                ]}
              >
                <ScrollView
                  style={s.quickLoginScroll}
                  contentContainerStyle={s.quickLoginScrollContent}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator
                >
              <View style={s.grabber} />
              <View style={[s.quickLoginHeader, !desktop && s.quickLoginCompactHeader]}>
                <Text style={s.quickLoginHeaderTitle}>
                  {quickLoginStep === "done"
                    ? "Quick login"
                    : quickLoginStep.startsWith("change")
                      ? "Change passcode"
                      : "Set up quick login"}
                </Text>
                <View
                  style={[s.quickLoginStepper, !desktop && s.quickLoginCompactStepper]}
                  accessibilityLabel={`Step ${quickLoginProgress + 1} of ${quickLoginSteps.length}`}
                >
                  {quickLoginSteps.map((step, i) => {
                    const active = i === quickLoginProgress;
                    const completed = i < quickLoginProgress;
                    return (
                      <View key={step.key} style={s.quickLoginStep}>
                        {i < quickLoginSteps.length - 1 && (
                          <View
                            style={[
                              s.quickLoginStepLine,
                              completed && s.quickLoginStepLineActive,
                            ]}
                          />
                        )}
                        <View
                          style={[
                            s.quickLoginStepCircle,
                            (active || completed) && s.quickLoginStepCircleActive,
                          ]}
                        >
                          {completed ? (
                            <Ionicons name="checkmark" size={14} color={C.onAccent} />
                          ) : active ? (
                            <Ionicons name={step.icon} size={14} color={C.onAccent} />
                          ) : (
                            <Ionicons name={step.icon} size={14} color={C.muted} />
                          )}
                        </View>
                        <Text style={[s.quickLoginStepLabel, active && s.quickLoginStepLabelActive]}>
                          {step.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                <Text style={[s.quickLoginHeaderSubtitle, !desktop && s.quickLoginCompactSubtitle]}>
                  {quickLoginStep === "done"
                    ? "Manage your passcode and biometric login."
                    : quickLoginStep.startsWith("change")
                      ? "Update your passcode."
                      : quickLoginStep === "confirm"
                        ? "Enter the same 4 digits again to confirm your passcode."
                        : quickLoginStep === "biometric"
                          ? "Choose whether to use biometrics on this device."
                          : "Create a 4-digit passcode for faster sign-in."}
                </Text>
              </View>
                {quickLoginStep === "pin" && (
                  <View style={[s.quickLoginForm, !desktop && s.quickLoginCompactForm]}>
                    <View style={[s.quickLoginCard, !desktop && s.quickLoginCompactCard]}>
                      <View style={[s.pinIconWrap, !desktop && s.quickLoginCompactPinIcon]}>
                        <Ionicons name="lock-closed" size={desktop ? 44 : 32} color={C.onAccent} />
                      </View>
                      <Text style={s.pinTitle}>Create passcode</Text>
                      <Text style={s.quickLoginInputHelper}>
                        Choose 4 digits. You’ll confirm them on the next step.
                      </Text>
                      <TextInput
                        style={[s.quickLoginInput, !desktop && s.quickLoginCompactInput]}
                        value={quickLoginPin}
                        onChangeText={(text) => {
                          const pin = text.replace(/\D/g, "").slice(0, 4);
                          setQuickLoginPin(pin);
                          if (pin.length === 4) handleQuickLoginPinComplete(pin);
                        }}
                        placeholder="••••"
                        placeholderTextColor={C.muted}
                        keyboardType="numeric"
                        secureTextEntry
                        maxLength={4}
                        autoCorrect={false}
                        autoCapitalize="none"
                        returnKeyType="next"
                        accessibilityLabel="Passcode"
                        onSubmitEditing={() => handleQuickLoginPinComplete()}
                      />
                      <View style={[s.quickLoginDigitRow, !desktop && s.quickLoginCompactDigitRow]}>
                        {[0, 1, 2, 3].map((i) => (
                          <View
                            key={i}
                            style={[
                              s.quickLoginDigit,
                              !desktop && s.quickLoginCompactDigit,
                              i < quickLoginPin.length && s.quickLoginDigitFilled,
                            ]}
                          />
                        ))}
                      </View>
                    </View>
                    {!!quickLoginError && (
                      <View style={s.errorBanner}>
                        <Ionicons name="alert-circle-outline" size={18} color={C.expense} />
                        <Text style={s.errorText}>{quickLoginError}</Text>
                      </View>
                    )}
                    <View style={s.quickLoginActions}>
                      <Pressable
                        style={s.quickLoginSecondary}
                        onPress={() => setQuickLoginOpen(false)}
                        accessibilityRole="button"
                      >
                        <Text style={s.quickLoginSecondaryText}>Cancel</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
                {quickLoginStep === "confirm" && (
                  <View style={[s.quickLoginForm, !desktop && s.quickLoginCompactForm]}>
                    <View style={[s.quickLoginCard, !desktop && s.quickLoginCompactCard]}>
                      <View style={[s.pinIconWrap, !desktop && s.quickLoginCompactPinIcon]}>
                        <Ionicons name="lock-closed" size={desktop ? 44 : 32} color={C.onAccent} />
                      </View>
                      <Text style={s.pinTitle}>Confirm passcode</Text>
                      <Text style={s.quickLoginInputHelper}>
                        Enter it again to confirm.
                      </Text>
                      <TextInput
                        style={[s.quickLoginInput, !desktop && s.quickLoginCompactInput]}
                        value={quickLoginConfirmPin}
                        onChangeText={(text) =>
                          {
                            const pin = text.replace(/\D/g, "").slice(0, 4);
                            setQuickLoginConfirmPin(pin);
                            if (pin.length === 4) handleQuickLoginConfirm(pin);
                          }
                        }
                        placeholder="••••"
                        placeholderTextColor={C.muted}
                        keyboardType="numeric"
                        secureTextEntry
                        maxLength={4}
                        autoCorrect={false}
                        autoCapitalize="none"
                        returnKeyType="done"
                        accessibilityLabel="Confirm passcode"
                        onSubmitEditing={() => handleQuickLoginConfirm()}
                      />
                      <View style={[s.quickLoginDigitRow, !desktop && s.quickLoginCompactDigitRow]}>
                        {[0, 1, 2, 3].map((i) => (
                          <View
                            key={i}
                            style={[
                              s.quickLoginDigit,
                              !desktop && s.quickLoginCompactDigit,
                              i < quickLoginConfirmPin.length && s.quickLoginDigitFilled,
                            ]}
                          />
                        ))}
                      </View>
                    </View>
                    {!!quickLoginError && (
                      <View style={s.errorBanner}>
                        <Ionicons name="alert-circle-outline" size={18} color={C.expense} />
                        <Text style={s.errorText}>{quickLoginError}</Text>
                      </View>
                    )}
                    <View style={s.quickLoginActions}>
                      <Pressable
                        style={s.quickLoginSecondary}
                        onPress={() => setQuickLoginStep("pin")}
                        accessibilityRole="button"
                      >
                        <Text style={s.quickLoginSecondaryText}>Back</Text>
                      </Pressable>
                      <Pressable
                        style={[
                          s.quickLoginPrimary,
                          (quickLoginConfirmPin.length < 4 || quickLoginLoading) && s.quickLoginPrimaryDisabled,
                        ]}
                        onPress={() => handleQuickLoginConfirm()}
                        accessibilityRole="button"
                        disabled={quickLoginConfirmPin.length < 4 || quickLoginLoading}
                      >
                        <Text style={s.descriptionSaveText}>Confirm</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
                {quickLoginStep === "biometric" && (
                  <View style={[s.quickLoginForm, !desktop && s.quickLoginCompactForm]}>
                    <View style={[s.quickLoginCard, !desktop && s.quickLoginCompactCard]}>
                      <View style={[s.pinIconWrap, !desktop && s.quickLoginCompactPinIcon]}>
                        <Ionicons name="finger-print" size={desktop ? 44 : 32} color={C.onAccent} />
                      </View>
                      <Text style={s.pinTitle}>
                        {quickLoginBiometricAvailable ? "Add biometrics?" : "Passcode-only sign-in"}
                      </Text>
                      <Text style={s.quickLoginInputHelper}>
                        {quickLoginBiometricAvailable
                          ? "Biometrics are optional. Use face or fingerprint instead of entering your passcode."
                          : "Biometrics aren't available on this device. You can still sign in with your passcode."}
                      </Text>
                      {quickLoginBiometricAvailable && (
                        <Pressable
                          style={[s.quickLoginToggle, quickLoginEnableBiometric && s.quickLoginToggleActive]}
                          onPress={() => setQuickLoginEnableBiometric((v) => !v)}
                          accessibilityRole="button"
                          accessibilityState={{ checked: quickLoginEnableBiometric }}
                        >
                          <View style={[s.biometricToggleThumb, { backgroundColor: quickLoginEnableBiometric ? C.onAccent : C.canvas }]} />
                          <View style={{ flex: 1 }}>
                            <Text style={s.quickLoginToggleText}>
                              {quickLoginEnableBiometric ? "Enable biometrics" : "Skip biometrics"}
                            </Text>
                            <Text style={s.quickLoginToggleSub}>
                              {quickLoginEnableBiometric
                                ? "Face ID / fingerprint will unlock your account"
                                : "Passcode only"}
                            </Text>
                          </View>
                        </Pressable>
                      )}
                    </View>
                    {!!quickLoginError && (
                      <View style={s.errorBanner}>
                        <Ionicons name="alert-circle-outline" size={18} color={C.expense} />
                        <Text style={s.errorText}>{quickLoginError}</Text>
                      </View>
                    )}
                    <View style={s.quickLoginActions}>
                      <Pressable
                        style={s.quickLoginSecondary}
                        onPress={() => setQuickLoginStep("confirm")}
                        accessibilityRole="button"
                      >
                        <Text style={s.quickLoginSecondaryText}>Back</Text>
                      </Pressable>
                      <Pressable
                        style={[s.quickLoginPrimary, quickLoginLoading && s.quickLoginPrimaryDisabled]}
                        onPress={handleSetupQuickLogin}
                        accessibilityRole="button"
                        disabled={quickLoginLoading}
                      >
                        {quickLoginLoading ? (
                          <Ionicons name="reload-circle" size={18} color={C.onAccent} style={s.saveLoader} />
                        ) : (
                          <Text style={s.descriptionSaveText}>
                            {quickLoginEnableBiometric ? "Enable & finish" : "Finish setup"}
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                )}
                {quickLoginStep === "change-current" && (
                  <View style={[s.quickLoginForm, !desktop && s.quickLoginCompactForm]}>
                    <View style={[s.quickLoginCard, !desktop && s.quickLoginCompactCard]}>
                      <View style={[s.pinIconWrap, !desktop && s.quickLoginCompactPinIcon]}>
                        <Ionicons name="lock-closed" size={desktop ? 44 : 32} color={C.onAccent} />
                      </View>
                      <Text style={s.pinTitle}>Change passcode</Text>
                      <Text style={s.quickLoginInputHelper}>
                        Enter your current passcode.
                      </Text>
                      <TextInput
                        style={[s.quickLoginInput, !desktop && s.quickLoginCompactInput]}
                        value={quickLoginCurrentPin}
                        onChangeText={(text) =>
                          setQuickLoginCurrentPin(text.replace(/\D/g, "").slice(0, 4))
                        }
                        placeholder="••••"
                        placeholderTextColor={C.muted}
                        keyboardType="numeric"
                        secureTextEntry
                        maxLength={4}
                        autoCorrect={false}
                        autoCapitalize="none"
                        returnKeyType="done"
                        accessibilityLabel="Current passcode"
                        onSubmitEditing={() => void handleChangeCurrentPin()}
                      />
                      <View style={[s.quickLoginDigitRow, !desktop && s.quickLoginCompactDigitRow]}>
                        {[0, 1, 2, 3].map((i) => (
                          <View
                            key={i}
                            style={[
                              s.quickLoginDigit,
                              !desktop && s.quickLoginCompactDigit,
                              i < quickLoginCurrentPin.length && s.quickLoginDigitFilled,
                            ]}
                          />
                        ))}
                      </View>
                    </View>
                    {!!quickLoginError && (
                      <View style={s.errorBanner}>
                        <Ionicons name="alert-circle-outline" size={18} color={C.expense} />
                        <Text style={s.errorText}>{quickLoginError}</Text>
                      </View>
                    )}
                    <View style={s.quickLoginActions}>
                      <Pressable
                        style={s.quickLoginSecondary}
                        onPress={() => setQuickLoginStep("done")}
                        accessibilityRole="button"
                      >
                        <Text style={s.quickLoginSecondaryText}>Back</Text>
                      </Pressable>
                      <Pressable
                        style={[
                          s.quickLoginPrimary,
                          (quickLoginCurrentPin.length < 4 || quickLoginLoading) && s.quickLoginPrimaryDisabled,
                        ]}
                        onPress={handleChangeCurrentPin}
                        accessibilityRole="button"
                        disabled={quickLoginCurrentPin.length < 4 || quickLoginLoading}
                      >
                        {quickLoginLoading ? (
                          <Ionicons name="reload-circle" size={18} color={C.onAccent} style={s.saveLoader} />
                        ) : (
                          <Text style={s.descriptionSaveText}>Next</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                )}
                {quickLoginStep === "change-new" && (
                  <View style={[s.quickLoginForm, !desktop && s.quickLoginCompactForm]}>
                    <View style={[s.quickLoginCard, !desktop && s.quickLoginCompactCard]}>
                      <View style={[s.pinIconWrap, !desktop && s.quickLoginCompactPinIcon]}>
                        <Ionicons name="lock-closed" size={desktop ? 44 : 32} color={C.onAccent} />
                      </View>
                      <Text style={s.pinTitle}>Create passcode</Text>
                      <Text style={s.quickLoginInputHelper}>
                        Choose 4 new digits.
                      </Text>
                      <TextInput
                        style={[s.quickLoginInput, !desktop && s.quickLoginCompactInput]}
                        value={quickLoginNewPin}
                        onChangeText={(text) => setQuickLoginNewPin(text.replace(/\D/g, "").slice(0, 4))}
                        placeholder="••••"
                        placeholderTextColor={C.muted}
                        keyboardType="numeric"
                        secureTextEntry
                        maxLength={4}
                        autoCorrect={false}
                        autoCapitalize="none"
                        returnKeyType="done"
                        accessibilityLabel="New passcode"
                        onSubmitEditing={handleChangeNewPin}
                      />
                      <View style={[s.quickLoginDigitRow, !desktop && s.quickLoginCompactDigitRow]}>
                        {[0, 1, 2, 3].map((i) => (
                          <View
                            key={i}
                            style={[
                              s.quickLoginDigit,
                              !desktop && s.quickLoginCompactDigit,
                              i < quickLoginNewPin.length && s.quickLoginDigitFilled,
                            ]}
                          />
                        ))}
                      </View>
                    </View>
                    {!!quickLoginError && (
                      <View style={s.errorBanner}>
                        <Ionicons name="alert-circle-outline" size={18} color={C.expense} />
                        <Text style={s.errorText}>{quickLoginError}</Text>
                      </View>
                    )}
                    <View style={s.quickLoginActions}>
                      <Pressable
                        style={s.quickLoginSecondary}
                        onPress={() => setQuickLoginStep("change-current")}
                        accessibilityRole="button"
                      >
                        <Text style={s.quickLoginSecondaryText}>Back</Text>
                      </Pressable>
                      <Pressable
                        style={[
                          s.quickLoginPrimary,
                          (quickLoginNewPin.length < 4 || quickLoginLoading) && s.quickLoginPrimaryDisabled,
                        ]}
                        onPress={handleChangeNewPin}
                        accessibilityRole="button"
                        disabled={quickLoginNewPin.length < 4 || quickLoginLoading}
                      >
                        {quickLoginLoading ? (
                          <Ionicons name="reload-circle" size={18} color={C.onAccent} style={s.saveLoader} />
                        ) : (
                          <Text style={s.descriptionSaveText}>Next</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                )}

                {quickLoginStep === "change-confirm" && (
                  <View style={[s.quickLoginForm, !desktop && s.quickLoginCompactForm]}>
                    <View style={[s.quickLoginCard, !desktop && s.quickLoginCompactCard]}>
                      <View style={[s.pinIconWrap, !desktop && s.quickLoginCompactPinIcon]}>
                        <Ionicons name="lock-closed" size={desktop ? 44 : 32} color={C.onAccent} />
                      </View>
                      <Text style={s.pinTitle}>Confirm passcode</Text>
                      <Text style={s.quickLoginInputHelper}>
                        Enter it once more.
                      </Text>
                      <TextInput
                        style={[s.quickLoginInput, !desktop && s.quickLoginCompactInput]}
                        value={quickLoginConfirmPin}
                        onChangeText={(text) =>
                          setQuickLoginConfirmPin(text.replace(/\D/g, "").slice(0, 4))
                        }
                        placeholder="••••"
                        placeholderTextColor={C.muted}
                        keyboardType="numeric"
                        secureTextEntry
                        maxLength={4}
                        autoCorrect={false}
                        autoCapitalize="none"
                        returnKeyType="done"
                        accessibilityLabel="Confirm passcode"
                        onSubmitEditing={() => void handleChangeConfirmPin()}
                      />
                      <View style={[s.quickLoginDigitRow, !desktop && s.quickLoginCompactDigitRow]}>
                        {[0, 1, 2, 3].map((i) => (
                          <View
                            key={i}
                            style={[
                              s.quickLoginDigit,
                              !desktop && s.quickLoginCompactDigit,
                              i < quickLoginConfirmPin.length && s.quickLoginDigitFilled,
                            ]}
                          />
                        ))}
                      </View>
                    </View>
                    {!!quickLoginError && (
                      <View style={s.errorBanner}>
                        <Ionicons name="alert-circle-outline" size={18} color={C.expense} />
                        <Text style={s.errorText}>{quickLoginError}</Text>
                      </View>
                    )}
                    <View style={s.quickLoginActions}>
                      <Pressable
                        style={s.quickLoginSecondary}
                        onPress={() => setQuickLoginStep("change-new")}
                        accessibilityRole="button"
                      >
                        <Text style={s.quickLoginSecondaryText}>Back</Text>
                      </Pressable>
                      <Pressable
                        style={[
                          s.quickLoginPrimary,
                          (quickLoginConfirmPin.length < 4 || quickLoginLoading) && s.quickLoginPrimaryDisabled,
                        ]}
                        onPress={handleChangeConfirmPin}
                        accessibilityRole="button"
                        disabled={quickLoginConfirmPin.length < 4 || quickLoginLoading}
                      >
                        {quickLoginLoading ? (
                          <Ionicons name="reload-circle" size={18} color={C.onAccent} style={s.saveLoader} />
                        ) : (
                          <Text style={s.quickLoginDoneButtonText}>Done</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                )}
                {quickLoginStep === "done" && (
                  <View style={s.quickLoginDone}>
                    <View style={s.doneIconWrap}>
                      <Ionicons name="checkmark-circle" size={64} color={C.income} />
                    </View>
                    <Text style={s.doneTitle}>Quick login is active</Text>
                    <Text style={s.doneSub}>
                      Sign in with your passcode or biometrics instead of your email and password.
                    </Text>
                    <View style={s.doneCard}>
                      <View style={s.doneCardRow}>
                        <View style={s.doneCardIcon}>
                          <Ionicons name="person" size={20} color={C.accent} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={s.doneCardLabel}>Signed in as</Text>
                          <Text style={s.doneCardValue}>{quickLoginEmail}</Text>
                        </View>
                        <Ionicons name="create-outline" size={18} color={C.muted} />
                      </View>
                    </View>
                    <View style={s.doneActions}>
                      <Pressable
                        style={[s.manageRow, s.quickLoginManageRow]}
                        onPress={handleChangePin}
                        accessibilityRole="button"
                      >
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={s.manageRowTitle} numberOfLines={1} ellipsizeMode="tail">
                            Change passcode
                          </Text>
                          <Text style={s.manageRowSub} numberOfLines={2} ellipsizeMode="tail">
                            Your current passcode is required to set a new one.
                          </Text>
                        </View>
                        <Ionicons name="create-outline" size={20} color={C.muted} />
                      </Pressable>
                      {quickLoginBiometricAvailable && (
                        <Pressable
                          style={[s.manageRow, s.quickLoginManageRow]}
                          onPress={handleToggleBiometrics}
                          accessibilityRole="button"
                          accessibilityState={{ checked: quickLoginBiometricsEnabled }}
                        >
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={s.manageRowTitle} numberOfLines={1} ellipsizeMode="tail">
                              Biometrics
                            </Text>
                            <Text style={s.manageRowSub} numberOfLines={2} ellipsizeMode="tail">
                              {quickLoginBiometricsEnabled ? "Enabled" : "Available"}
                            </Text>
                          </View>
                          <Ionicons
                            name={quickLoginBiometricsEnabled ? "checkbox" : "checkbox-outline"}
                            size={24}
                            color={quickLoginBiometricsEnabled ? C.accent : C.muted}
                          />
                        </Pressable>
                      )}
                      <Pressable
                        style={[s.dangerBtn, { width: "100%" }]}
                        onPress={() => {
                          setQuickLoginOpen(false);
                          confirmAction(
                            "Remove quick login?",
                            "You will need to sign in with email and password again.",
                            "Remove",
                            handleRemoveQuickLogin
                          );
                        }}
                      >
                        <Ionicons name="trash-outline" size={18} color={C.expense} />
                        <Text style={s.dangerText}>Remove quick login</Text>
                      </Pressable>
                    </View>
                    {!!quickLoginError && (
                      <View style={s.errorBanner}>
                        <Ionicons name="alert-circle-outline" size={18} color={C.expense} />
                        <Text style={s.errorText}>{quickLoginError}</Text>
                      </View>
                    )}
                    <Pressable
                      style={s.quickLoginDoneButton}
                      onPress={() => setQuickLoginOpen(false)}
                      accessibilityRole="button"
                    >
                      <Text style={s.descriptionSaveText}>Done</Text>
                    </Pressable>
              </View>
            )}
                </ScrollView>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      <Modal
        visible={pickerOpen}
        transparent
        animationType={desktop ? "fade" : "slide"}
        onRequestClose={closePicker}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable style={[s.backdrop, desktop && s.desktopModalBackdrop]} onPress={closePicker}>
            <Pressable style={[s.sheet, desktop && s.desktopModalSheet]} onPress={() => {}}>
              <View style={s.grabber} />
              <View style={s.sheetHead}>
                <Text style={s.sheetTitle}>Choose currency</Text>
                <Pressable onPress={closePicker} hitSlop={12} accessibilityLabel="Close">
                  <Ionicons name="close" size={26} color={C.muted} />
                </Pressable>
              </View>

              <View style={s.search}>
                <Ionicons name="search" size={20} color={C.muted} />
                <TextInput
                  style={s.searchInput}
                  placeholder="Search currency, country, or code"
                  placeholderTextColor={C.muted}
                  keyboardAppearance={isDark ? "dark" : "light"}
                  value={query}
                  onChangeText={setQuery}
                  autoCorrect={false}
                  autoCapitalize="none"
                  returnKeyType="search"
                />
                {query.length > 0 && (
                  <Pressable onPress={() => setQuery("")} hitSlop={10} accessibilityLabel="Clear search">
                    <Ionicons name="close-circle" size={20} color={C.muted} />
                  </Pressable>
                )}
              </View>

              <FlatList
                style={{ flex: 1 }}
                showsVerticalScrollIndicator={false}
                data={results}
                keyExtractor={(c) => c.code}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                ListEmptyComponent={
                  <View style={s.emptyWrap}>
                    <Ionicons name="search-outline" size={36} color={C.muted} />
                    <Text style={s.emptyText}>No currency found for “{query.trim()}”.</Text>
                  </View>
                }
                renderItem={({ item }) => {
                  const active = item.code === currency;
                  return (
                    <Pressable
                      onPress={() => pickCurrency(item.code)}
                      style={[s.currencyRow, active && { backgroundColor: C.highlight }]}
                    >
                      <Text style={s.flag}>{item.flag}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={s.currencyName}>{item.name}</Text>
                        <Text style={s.currencySub}>
                          {item.country}, {item.code}
                        </Text>
                      </View>
                      <Text style={s.symbol}>{item.symbol.trim()}</Text>
                      {active && (
                        <Ionicons name="checkmark-circle" size={24} color={C.income} />
                      )}
                    </Pressable>
                  );
                }}
              />
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
      <Modal
        visible={descriptionsOpen}
        transparent
        animationType={desktop ? "fade" : "slide"}
        onRequestClose={() => {
          setDescriptionsOpen(false);
          cancelDescriptionEdit();
        }}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable
            style={[s.backdrop, desktop && s.desktopModalBackdrop]}
            onPress={() => {
              setDescriptionsOpen(false);
              cancelDescriptionEdit();
            }}
          >
            <Pressable style={[s.descriptionSheet, desktop && s.desktopModalSheet]} onPress={() => {}}>
              <View style={s.grabber} />
              <View style={s.sheetHead}>
                <View style={{ flex: 1 }}>
                  <Text style={s.sheetTitle}>Saved descriptions</Text>
                  <Text style={s.descriptionSubtitle}>
                    Reusable suggestions for new transactions.
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setDescriptionsOpen(false);
                    cancelDescriptionEdit();
                  }}
                  hitSlop={12}
                  accessibilityLabel="Close saved descriptions"
                >
                  <Ionicons name="close" size={26} color={C.muted} />
                </Pressable>
              </View>
              {editingDescription ? (
                <View style={s.descriptionEditor}>
                  <Text style={s.descriptionEditorTitle}>
                    {editingDescription.id ? "Edit description" : "New description"}
                  </Text>
                  <View style={s.segment}>
                    {(
                      [
                        { value: "expense", label: "Expense" },
                        { value: "income", label: "Income" },
                        ...(editingDescription.id && editingDescription.type === "both"
                          ? [{ value: "both" as const, label: "Both" }]
                          : []),
                      ] as { value: SavedDescriptionType; label: string }[]
                    ).map((option) => {
                      const selected = descriptionType === option.value;
                      return (
                        <Pressable
                          key={option.value}
                          style={[s.segBtn, selected && s.segBtnActive]}
                          onPress={() => setDescriptionType(option.value)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <Text style={[s.segText, selected && { color: C.onInk }]}>
                            {option.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    style={s.descriptionInput}
                    value={descriptionName}
                    onChangeText={(value) => {
                      setDescriptionName(value);
                      setDescriptionError("");
                    }}
                    placeholder="e.g. Coffee"
                    placeholderTextColor={C.muted}
                    keyboardAppearance={isDark ? "dark" : "light"}
                    maxLength={60}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={saveDescription}
                    accessibilityLabel="Saved description"
                  />
                  {!!descriptionError && (
                    <Text style={s.descriptionError}>{descriptionError}</Text>
                  )}
                  <View style={s.descriptionActions}>
                    <Pressable
                      style={s.descriptionCancel}
                      onPress={cancelDescriptionEdit}
                      accessibilityRole="button"
                    >
                      <Text style={s.descriptionCancelText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      style={s.descriptionSave}
                      onPress={saveDescription}
                      accessibilityRole="button"
                    >
                      <Text style={s.descriptionSaveText}>Save</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  style={s.descriptionAdd}
                  onPress={beginAddDescription}
                  accessibilityRole="button"
                >
                  <Ionicons name="add" size={20} color={C.onAccent} />
                  <Text style={s.descriptionAddText}>Add description</Text>
                </Pressable>
              )}
              <View style={s.segment}>
                {(["expense", "income"] as const).map((kind) => {
                  const selected = descriptionListType === kind;
                  return (
                    <Pressable
                      key={kind}
                      style={[s.segBtn, selected && s.segBtnActive]}
                      onPress={() => {
                        setDescriptionListType(kind);
                        if (!editingDescription) setDescriptionType(kind);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Text style={[s.segText, selected && { color: C.onInk }]}>
                        {kind === "expense" ? "Expenses" : "Income"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <ScrollView
                style={s.descriptionList}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {descriptionsForType.length === 0 ? (
                  <Text style={s.descriptionEmpty}>
                    No saved {descriptionListType} descriptions yet. Add one to get started.
                  </Text>
                ) : (
                  descriptionsForType.map((description) => (
                    <View key={description.id} style={s.descriptionRow}>
                      <Text style={s.descriptionName} numberOfLines={2}>
                        {description.name}
                      </Text>
                      <Pressable
                        style={s.descriptionIcon}
                        onPress={() => beginEditDescription(description)}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${description.name}`}
                      >
                        <Ionicons name="create-outline" size={20} color={C.accent} />
                      </Pressable>
                      <Pressable
                        style={s.descriptionIcon}
                        onPress={() =>
                          confirmAction(
                            "Delete saved description?",
                            `“${description.name}” will no longer appear as a suggestion. Existing transactions won't change.`,
                            "Delete",
                            () => deleteSavedDescription(description.id)
                          )
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${description.name}`}
                      >
                        <Ionicons name="trash-outline" size={20} color={C.expense} />
                      </Pressable>
                    </View>
                    ))
                )}
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
      <Modal
        visible={schedulePickerOpen}
        transparent
        animationType={desktop ? "fade" : "slide"}
        onRequestClose={() => setSchedulePickerOpen(false)}
      >
        <Pressable
          style={[s.entryPickerBackdrop, desktop && s.desktopModalBackdrop]}
          onPress={() => setSchedulePickerOpen(false)}
        >
          <Pressable style={[s.entryPickerSheet, desktop && s.desktopModalSheet]} onPress={() => {}}>
            <View style={s.grabber} />
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle}>Choose a schedule to edit</Text>
              <Pressable
                onPress={() => setSchedulePickerOpen(false)}
                hitSlop={12}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={26} color={C.muted} />
              </Pressable>
            </View>
            <ScrollView>
              {recurringRules.map((rule) => (
                <Pressable
                  key={rule.id}
                  style={s.entryChoice}
                  onPress={() => {
                    setSchedulePickerOpen(false);
                    startEditingRule(rule);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${rule.title || "recurring transaction"}`}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.recurringTitle} numberOfLines={1}>
                      {rule.title.trim() ||
                        (rule.tagId ? tagMap.get(rule.tagId)?.name : undefined) ||
                        (rule.type === "income" ? "Income" : "Expense")}
                    </Text>
                    <Text style={s.recurringDetail}>
                      {rule.frequency} · Next {showDate(rule.nextDate)}
                    </Text>
                  </View>
                  <Text style={s.entryAmount}>{money(rule.amount)}</Text>
                </Pressable>
              ))}
            </ScrollView>
            {entriesWithoutSchedule.length > 0 && (
              <Pressable
                style={s.addAnotherSchedule}
                onPress={() => {
                  setSchedulePickerOpen(false);
                  setEntryPickerOpen(true);
                }}
                accessibilityRole="button"
              >
                <Ionicons name="add" size={18} color={C.accent} />
                <Text style={s.addAnotherScheduleText}>Add another recurring transaction</Text>
              </Pressable>
            )}
          </Pressable>
        </Pressable>
      </Modal>
      <Modal
        visible={entryPickerOpen}
        transparent
        animationType={desktop ? "fade" : "slide"}
        onRequestClose={() => setEntryPickerOpen(false)}
      >
        <Pressable
          style={[s.entryPickerBackdrop, desktop && s.desktopModalBackdrop]}
          onPress={() => setEntryPickerOpen(false)}
        >
          <Pressable style={[s.entryPickerSheet, desktop && s.desktopModalSheet]} onPress={() => {}}>
            <View style={s.grabber} />
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle}>Choose a transaction</Text>
              <Pressable
                onPress={() => setEntryPickerOpen(false)}
                hitSlop={12}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={26} color={C.muted} />
              </Pressable>
            </View>
            <Text style={s.note}>Choose an existing transaction to repeat.</Text>
            <ScrollView>
              {entriesWithoutSchedule.map((entry) => (
                <Pressable
                  key={entry.id}
                  style={s.entryChoice}
                  onPress={() => {
                    setRecurringEntry(entry);
                    setEditingRule(null);
                    setEntryPickerOpen(false);
                  }}
                  accessibilityRole="button"
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.recurringTitle} numberOfLines={1}>
                      {entryLabel(entry, tagMap)}
                    </Text>
                    <Text style={s.recurringDetail}>{showDate(entryDate(entry))}</Text>
                  </View>
                  <Text style={s.entryAmount}>{money(entry.amount)}</Text>
                </Pressable>
              ))}
              {entriesWithoutSchedule.length === 0 && (
                <Text style={s.note}>
                  Add a transaction first, then you can create a recurring schedule for it.
                </Text>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
      {recurringEntry && (
        <RecurringEntrySheet
          key={editingRule?.id ?? `new-${recurringEntry.id}`}
          visible
          entry={recurringEntry}
          initialFrequency={editingRule?.frequency}
          initialEndDate={editingRule?.endDate}
          title={editingRule ? "Edit recurring schedule" : undefined}
          saveLabel={editingRule ? "Save changes" : undefined}
          onClose={closeRecurringSheet}
          onSave={saveRecurringRule}
        />
      )}
    </SafeAreaView>
  );
}

const makeStyles = (C: Palette) => {
  const shadow = {
    shadowColor: "#101B26",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  };
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    scroll: { width: "100%" },
    desktopScroll: { maxWidth: layout.contentMaxWidth, alignSelf: "center" },
    pageHeader: { marginBottom: space.xxl },
    card: {
      backgroundColor: C.card,
      borderRadius: 20,
      padding: space.lg,
      gap: space.md,
      marginBottom: space.lg,
      borderWidth: 1,
      borderColor: C.line,
      ...shadow,
    },
    cardTitle: { fontSize: 17, fontWeight: "700", color: C.ink },
    note: { fontSize: 15, color: C.muted, lineHeight: 22 },
    guestLogout: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: space.sm,
      borderRadius: 14,
      backgroundColor: C.highlight,
    },
    guestLogoutText: { color: C.ink, fontSize: 15, fontWeight: "700" },
    manageRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      backgroundColor: C.card,
      borderRadius: 20,
      padding: space.lg,
      marginBottom: space.lg,
      borderWidth: 1,
      borderColor: C.line,
      ...shadow,
    },
    aboutRowIcon: {
      width: 40,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 12,
      backgroundColor: C.highlight,
    },
    navOrderRow: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: C.line,
    },
    navOrderSheetList: { paddingHorizontal: 20, paddingBottom: 16 },
    navOrderName: { flex: 1, fontSize: 15, color: C.ink, fontWeight: "500" },
    navOrderActions: { flexDirection: "row", gap: 4 },
    navMoveButton: {
      width: 40,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 10,
      backgroundColor: C.bg,
    },
    navMoveDisabled: { opacity: 0.45 },
    recurringHeading: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: space.md,
    },
    addSchedule: {
      minHeight: 40,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: C.accent,
    },
    addScheduleText: { color: C.onAccent, fontSize: 14, fontWeight: "600" },
    recurringRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: C.line,
    },
    recurringInfo: { flex: 1, gap: 3 },
    recurringTitle: { fontSize: 15, fontWeight: "600", color: C.ink },
    recurringDetail: { fontSize: 13, lineHeight: 18, color: C.muted },
    iconAction: {
      width: 40,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    quickLoginCompactPinIcon: { width: 52, height: 52, borderRadius: 26 },
    entryPickerBackdrop: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0,0,0,0.6)",
    },
    entryPickerSheet: {
      height: "70%",
      backgroundColor: C.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: C.line,
      paddingHorizontal: space.xl,
      paddingBottom: space.xl,
    },
    entryChoice: {
      minHeight: 60,
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      borderTopWidth: 1,
      borderTopColor: C.line,
    },
    addAnotherSchedule: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: space.sm,
      marginTop: space.sm,
      borderTopWidth: 1,
      borderTopColor: C.line,
    },
    addAnotherScheduleText: { fontSize: 14, fontWeight: "600", color: C.accent },
    entryAmount: { fontSize: 15, fontWeight: "600", color: C.ink },
    syncAction: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.line,
    },
    syncActionText: { fontSize: 15, fontWeight: "600", color: C.accent },
    segment: {
      flexDirection: "row",
      backgroundColor: C.bg,
      borderRadius: 14,
      padding: space.xs,
      gap: space.xs,
      borderWidth: 1,
      borderColor: C.line,
    },
    segBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: space.sm,
      paddingVertical: space.md,
      borderRadius: 10,
    },
    segBtnActive: { backgroundColor: C.ink },
    segText: { fontSize: 15, fontWeight: "700", color: C.ink },
    currencyField: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: C.bg,
      borderWidth: 1,
      borderColor: C.line,
      borderRadius: 14,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    currencyRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      paddingVertical: space.md,
      paddingHorizontal: space.xl,
      borderTopWidth: 1,
      borderTopColor: C.line,
    },
    flag: { fontSize: 28 },
    currencyName: { fontSize: 17, fontWeight: "600", color: C.ink },
    currencySub: { fontSize: 13, color: C.muted, marginTop: space.xs },
    symbol: { fontSize: 19, fontWeight: "700", color: C.ink, minWidth: 34, textAlign: "right" },
    dangerBtn: {
      flexDirection: "row",
      gap: space.sm,
      paddingVertical: space.md,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: C.expense,
      alignItems: "center",
      justifyContent: "center",
    },
    dangerText: { color: C.expense, fontWeight: "700", fontSize: 16 },
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
    desktopModalBackdrop: { justifyContent: "center", alignItems: "center", padding: space.xxl },
    quickLoginModalLayer: {
      flex: 1,
      justifyContent: "flex-end",
    },
    quickLoginDesktopLayer: {
      justifyContent: "center",
      alignItems: "center",
    },
    quickLoginBackdrop: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: "rgba(0,0,0,0.6)",
    },
    quickLoginDesktopSheet: {
      width: "100%",
      maxWidth: 480,
      maxHeight: "90%",
      height: "auto",
      alignSelf: "center",
      borderRadius: 24,
    },
    quickLoginMobileSheet: { height: "90%", paddingBottom: space.md },
    quickLoginScroll: { flex: 1 },
    quickLoginScrollContent: { flexGrow: 1, paddingBottom: space.lg },
    desktopModalSheet: {
      width: "100%",
      maxWidth: layout.dialogMaxWidth,
      maxHeight: "85%",
      alignSelf: "center",
      borderRadius: 24,
    },
    sheet: {
      height: "80%",
      backgroundColor: C.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: C.line,
      paddingBottom: space.xl,
    },
    descriptionSheet: {
      height: "72%",
      backgroundColor: C.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: C.line,
      paddingBottom: space.xl,
    },
    descriptionSubtitle: { marginTop: space.xs, fontSize: 14, color: C.textSecondary },
    descriptionAdd: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: space.sm,
      marginHorizontal: space.xl,
      marginBottom: space.md,
      borderRadius: 12,
      backgroundColor: C.accent,
    },
    descriptionAddText: { color: C.onAccent, fontSize: 14, fontWeight: "700" },
    descriptionEditor: {
      gap: space.sm,
      marginHorizontal: space.xl,
      marginBottom: space.md,
      padding: space.md,
      borderWidth: 1,
      borderColor: C.line,
      borderRadius: 14,
      backgroundColor: C.bg,
    },
    descriptionEditorTitle: { fontSize: 15, fontWeight: "700", color: C.ink },
    descriptionInput: {
      minHeight: 46,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: C.line,
      color: C.ink,
      backgroundColor: C.card,
      fontSize: 15,
    },
    descriptionError: { color: C.expense, fontSize: 13 },
    importErrorWrap: { marginHorizontal: space.md, marginBottom: space.sm },
    importErrorText: { color: C.expense, fontSize: 13 },
    importInput: {
      flex: 1,
      minHeight: 200,
      marginHorizontal: space.xl,
      marginBottom: space.md,
      padding: space.md,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: C.line,
      color: C.ink,
      backgroundColor: C.card,
      fontSize: 13,
      fontVariant: ["tabular-nums"],
      textAlignVertical: "top",
    },
    descriptionActions: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: space.md,
      paddingHorizontal: space.md,
    },
    descriptionCancel: { minHeight: 50, justifyContent: "center", paddingHorizontal: 18 },
    descriptionCancelText: { color: C.muted, fontWeight: "700", fontSize: 15 },
    descriptionSave: {
      minHeight: 50,
      justifyContent: "center",
      paddingHorizontal: 24,
      borderRadius: 12,
      backgroundColor: C.accent,
    },
    descriptionSaveText: { color: C.onAccent, fontWeight: "800", fontSize: 16 },
    descriptionList: { paddingHorizontal: space.xl },
    descriptionEmpty: { paddingVertical: space.lg, color: C.muted, fontSize: 14, textAlign: "center" },
    descriptionRow: {
      minHeight: 56,
      flexDirection: "row",
      alignItems: "center",
      gap: space.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: C.line,
    },
    quickLoginForm: {
      gap: space.lg,
      paddingHorizontal: space.xl,
    },
    quickLoginCompactForm: { gap: space.md, paddingHorizontal: space.lg },
    quickLoginCard: {
      width: "100%",
      backgroundColor: C.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: C.hairline,
      padding: space.xl,
      alignItems: "center",
      gap: space.md,
    },
    quickLoginCompactCard: { padding: space.md, gap: space.sm },
    quickLoginLabel: { fontSize: 18, fontWeight: "800", color: C.ink, marginBottom: space.xs },
    quickLoginInputHelper: {
      fontSize: 14,
      color: C.muted,
      lineHeight: 21,
      textAlign: "center",
    },
    quickLoginInput: {
      width: "100%",
      minHeight: 56,
      paddingHorizontal: space.lg,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.line,
      color: C.ink,
      backgroundColor: C.canvas,
      fontSize: 20,
      textAlign: "center",
      fontVariant: ["tabular-nums"],
    },
    quickLoginCompactInput: { minHeight: 48, paddingHorizontal: space.md, fontSize: 18 },
    quickLoginDigitRow: {
      flexDirection: "row",
      justifyContent: "center",
      gap: 10,
    },
    quickLoginCompactDigitRow: { gap: space.sm },
    quickLoginDigit: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.canvas,
    },
    quickLoginCompactDigit: { width: 12, height: 12, borderRadius: 6 },
    quickLoginDigitFilled: {
      borderColor: C.accent,
      backgroundColor: C.accentSoft,
    },
    quickLoginToggle: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      width: "100%",
      padding: space.md,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.bg,
    },
    quickLoginToggleActive: {
      borderColor: C.accent,
      backgroundColor: C.accentSoft,
    },
    pinIconWrap: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: C.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    pinTitle: { fontSize: 20, fontWeight: "800", color: C.ink, textAlign: "center" },
    quickLoginToggleText: { fontSize: 16, fontWeight: "700", color: C.ink },
    quickLoginToggleSub: { fontSize: 13, color: C.muted },
    biometricToggleThumb: {
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: C.canvas,
    },
    descriptionName: { flex: 1, fontSize: 15, fontWeight: "500", color: C.ink },
    descriptionIcon: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
    grabber: {
      alignSelf: "center",
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: C.muted,
      opacity: 0.6,
      marginTop: 10,
    },
    quickLoginHeader: {
      alignItems: "center",
      paddingHorizontal: space.xl,
      paddingTop: space.xl,
      paddingBottom: space.md,
    },
    quickLoginCompactHeader: {
      paddingHorizontal: space.lg,
      paddingTop: space.md,
      paddingBottom: space.xs,
    },
    quickLoginHeaderTitle: {
      fontSize: 20,
      fontWeight: "800",
      color: C.ink,
      letterSpacing: -0.5,
      textAlign: "center",
    },
    quickLoginHeaderSubtitle: {
      marginTop: space.md,
      fontSize: 14,
      lineHeight: 20,
      color: C.textSecondary,
      textAlign: "center",
    },
    quickLoginCompactSubtitle: { marginTop: space.sm, lineHeight: 18 },
    sheetHead: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.md,
    },
    sheetTitle: { fontSize: 20, fontWeight: "800", color: C.ink, letterSpacing: -0.5 },
    search: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.sm,
      backgroundColor: C.bg,
      borderWidth: 1,
      borderColor: C.line,
      borderRadius: 14,
      marginHorizontal: space.xl,
      marginBottom: space.md,
      paddingHorizontal: space.md,
      height: 48,
    },
    searchInput: { flex: 1, fontSize: 17, color: C.ink, height: 48 },
    emptyWrap: { alignItems: "center", gap: space.md, paddingVertical: space.xl, paddingHorizontal: space.xl },
    emptyText: { fontSize: 15, color: C.muted, textAlign: "center" },
    quickLoginStepper: {
      flexDirection: "row",
      alignItems: "center",
      width: "100%",
      marginTop: space.lg,
      paddingHorizontal: space.md,
    },
    quickLoginCompactStepper: { marginTop: space.sm, paddingHorizontal: 0 },
    quickLoginStep: {
      flex: 1,
      position: "relative",
      alignItems: "center",
      gap: space.sm,
    },
    quickLoginStepCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.card,
      alignItems: "center",
      justifyContent: "center",
      zIndex: 1,
    },
    quickLoginStepCircleActive: {
      borderColor: C.accent,
      backgroundColor: C.accent,
    },
    quickLoginStepLine: {
      position: "absolute",
      top: 14,
      left: "50%",
      width: "100%",
      height: 2,
      backgroundColor: C.line,
    },
    quickLoginStepLineActive: {
      backgroundColor: C.accent,
    },
    quickLoginStepText: {
      fontSize: 14,
      fontWeight: "800",
      color: C.muted,
    },
    quickLoginStepLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: C.textTertiary,
      textAlign: "center",
    },
    quickLoginStepLabelActive: {
      color: C.accent,
    },
    quickLoginActions: {
      flexDirection: "row",
      gap: space.md,
      width: "100%",
    },
    quickLoginSecondary: {
      flex: 1,
      minHeight: 50,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: space.md,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.bg,
    },
    quickLoginSecondaryText: {
      color: C.muted,
      fontWeight: "700",
      fontSize: 15,
    },
    quickLoginPrimary: {
      flex: 1,
      minHeight: 50,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: space.md,
      borderRadius: 12,
      backgroundColor: C.accent,
    },
    quickLoginPrimaryDisabled: {
      opacity: 0.5,
    },
    errorBanner: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "stretch",
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: C.expenseSoft ?? C.expense,
    },
    errorText: {
      fontSize: 13,
      fontWeight: "700",
      color: C.expense,
    },
    saveLoader: {
      animationIterationCount: "infinite",
    },
    quickLoginDone: {
      alignItems: "center",
      gap: space.md,
      marginTop: space.md,
      paddingBottom: space.lg,
      paddingHorizontal: space.xl,
    },
    doneIconWrap: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: C.incomeSoft ?? C.income,
      alignItems: "center",
      justifyContent: "center",
    },
    doneTitle: {
      fontSize: 22,
      fontWeight: "800",
      color: C.ink,
      textAlign: "center",
    },
    doneSub: {
      fontSize: 16,
      color: C.textSecondary,
      textAlign: "center",
      lineHeight: 24,
      width: "100%",
    },
    doneCard: {
      backgroundColor: C.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: C.line,
      padding: space.lg,
      width: "100%",
      marginTop: 0,
      alignItems: "center",
    },
    doneCardRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      width: "100%",
    },
    doneCardIcon: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: C.incomeSoft ?? C.income,
      alignItems: "center",
      justifyContent: "center",
    },
    doneCardLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: C.textTertiary,
    },
    doneCardValue: {
      fontSize: 16,
      fontWeight: "700",
      color: C.ink,
    },
    doneActions: {
      width: "100%",
      gap: space.sm,
    },
    quickLoginManageRow: {
      marginBottom: 0,
      padding: space.md,
      borderRadius: 14,
    },
    quickLoginDoneButton: {
      width: "100%",
      minHeight: 50,
      marginTop: 0,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: space.md,
      borderRadius: 12,
      backgroundColor: C.accent,
    },
    quickLoginDoneButtonText: {
      fontSize: 15,
      fontWeight: "700",
      color: C.onAccent,
    },
    cardRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    cardLabel: {
      fontSize: 13,
      color: C.textTertiary,
      fontWeight: "600",
    },
    cardValue: {
      fontSize: 15,
      fontWeight: "700",
      color: C.ink,
    },
    manageRowTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: C.ink,
    },
    manageRowSub: {
      fontSize: 13,
      color: C.muted,
    },
  });
};
