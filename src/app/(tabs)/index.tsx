import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AppIcon } from "../../lib/AppIcon";
import { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import EntryRow from "../../lib/EntryRow";
import { BrandLockup } from "../../lib/Brand";
import { Palette, entryDate, toDateStr, useBudget } from "../../lib/budget";
import { layout, SCREEN_INSET, space, type } from "../../lib/theme";
import { useSavings } from "../../lib/savings";
import {
  EmptyState,
  Hairline,
  SectionHeader,
} from "../../lib/ui";

const pesoFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const spokenPesoFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  currencyDisplay: "name",
});
const peso = (amount: number) => pesoFormatter.format(amount);
const spokenPeso = (amount: number) => spokenPesoFormatter.format(amount);

export default function Home() {
  const { sorted, tagMap, colors: C } = useBudget();
  const { availableBalance, loaded: savingsLoaded, goals } = useSavings();
  const s = useMemo(() => makeStyles(C), [C]);
  const router = useRouter();
  const [datePreset, setDatePreset] = useState<
    | "today"
    | "yesterday"
    | "thisWeek"
    | "last7"
    | "thisMonth"
    | "lastMonth"
    | "all"
    | "lastWeek"
    | "last30"
    | "last3Months"
    | "thisYear"
    | "lastYear"
  >("thisMonth");
  const [showDatePresets, setShowDatePresets] = useState(false);
  const [balanceVisible, setBalanceVisible] = useState(true);
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= layout.desktopBreakpoint;

  const dateLine = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const savedTotal = goals.reduce((sum, goal) => sum + goal.savedAmount, 0);

  const periodLabel = {
    today: "Today",
    yesterday: "Yesterday",
    thisWeek: "This week",
    last7: "Last 7 days",
    thisMonth: "This month",
    lastMonth: "Last month",
    all: "All time",
    lastWeek: "Last week",
    last30: "Last 30 days",
    last3Months: "Last 3 months",
    thisYear: "This year",
    lastYear: "Last year",
  }[datePreset];

  const periodEntries = useMemo(() => {
    const today = new Date();
    const todayStr = toDateStr(today);
    let from = "";
    let to = "";
    if (datePreset === "today") from = to = todayStr;
    if (datePreset === "yesterday") {
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      from = to = toDateStr(yesterday);
    }
    if (datePreset === "thisWeek" || datePreset === "lastWeek") {
      const startOfThisWeek = new Date(today);
      startOfThisWeek.setDate(today.getDate() - ((today.getDay() + 6) % 7));
      if (datePreset === "thisWeek") {
        from = toDateStr(startOfThisWeek);
        to = todayStr;
      } else {
        const startOfLastWeek = new Date(startOfThisWeek);
        startOfLastWeek.setDate(startOfLastWeek.getDate() - 7);
        const endOfLastWeek = new Date(startOfThisWeek);
        endOfLastWeek.setDate(endOfLastWeek.getDate() - 1);
        from = toDateStr(startOfLastWeek);
        to = toDateStr(endOfLastWeek);
      }
    }
    if (datePreset === "last7") {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      from = toDateStr(start);
      to = todayStr;
    }
    if (datePreset === "last30") {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      from = toDateStr(start);
      to = todayStr;
    }
    if (datePreset === "last3Months") {
      const targetMonth = today.getMonth() - 3;
      const firstOfTargetMonth = new Date(today.getFullYear(), targetMonth, 1);
      const lastDayOfTargetMonth = new Date(
        firstOfTargetMonth.getFullYear(),
        firstOfTargetMonth.getMonth() + 1,
        0
      ).getDate();
      const start = new Date(
        firstOfTargetMonth.getFullYear(),
        firstOfTargetMonth.getMonth(),
        Math.min(today.getDate(), lastDayOfTargetMonth)
      );
      from = toDateStr(start);
      to = todayStr;
    }
    if (datePreset === "thisMonth") {
      from = toDateStr(new Date(today.getFullYear(), today.getMonth(), 1));
      to = todayStr;
    }
    if (datePreset === "lastMonth") {
      from = toDateStr(new Date(today.getFullYear(), today.getMonth() - 1, 1));
      to = toDateStr(new Date(today.getFullYear(), today.getMonth(), 0));
    }
    if (datePreset === "thisYear") {
      from = toDateStr(new Date(today.getFullYear(), 0, 1));
      to = todayStr;
    }
    if (datePreset === "lastYear") {
      from = toDateStr(new Date(today.getFullYear() - 1, 0, 1));
      to = toDateStr(new Date(today.getFullYear(), 0, 0));
    }
    const entries = datePreset === "all" ? sorted : sorted.filter((entry) => {
      const date = entryDate(entry);
      return (!from || date >= from) && (!to || date <= to);
    });
    return { entries, from, to };
  }, [sorted, datePreset]);

  const rangeLabel = useMemo(() => {
    const { from, to } = periodEntries;
    if (datePreset === "all") return "All transactions";
    if (!from || !to) return periodLabel;
    const start = new Date(`${from}T00:00:00`);
    const end = new Date(`${to}T00:00:00`);
    const formatFullDate = new Intl.DateTimeFormat("en-US", {
      month: "long",
      day: "2-digit",
      year: "numeric",
    });
    return `${formatFullDate.format(start)} - ${formatFullDate.format(end)}`;
  }, [periodEntries, periodLabel, datePreset]);

  const period = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const e of periodEntries.entries) {
      if (e.type === "income") income += e.amount;
      else expense += e.amount;
    }
    return { income, expense };
  }, [periodEntries]);

  const spentShare =
    period.income > 0 ? Math.min(period.expense / period.income, 1) : period.expense > 0 ? 1 : 0;
  const amountOver = Math.max(period.expense - period.income, 0);
  const remainingLabel = period.income === 0
    ? period.expense > 0
      ? `${peso(period.expense)} over`
      : `No income · ${peso(0)} left over`
    : amountOver > 0
      ? `${Math.round(spentShare * 100)}% spent · ${peso(amountOver)} over`
      : `${Math.round(spentShare * 100)}% spent · ${peso(period.income - period.expense)} left over`;

  const recentEntries = periodEntries.entries.slice(0, 5);
  const goAdd = () => router.push("/add");
  const goTransactions = () => router.push("/transactions");

  return (
    <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.scroll, desktop && s.desktopScroll]}>
        <View style={s.brandHeader}>
          <BrandLockup markSize={40} />
          <View style={s.headerActions}>
            <Text style={s.headerDate}>{dateLine}</Text>
            <Pressable
              onPress={() => router.push("/(tabs)/settings")}
              style={s.settingsButton}
              accessibilityRole="button"
              accessibilityLabel="Settings"
              aria-label="Settings"
            >
              <AppIcon name="settings" size={24} color={C.textPrimary} />
            </Pressable>
          </View>
        </View>

        <View style={[s.columns, desktop && s.desktopColumns]}>
          <View style={[s.mainColumn, desktop && s.desktopColumn]}>
            <View style={[s.hero, s.heroCard]}>
              <View style={s.heroTopline}>
                <Text style={s.heroLabel}>Available balance</Text>
                <Pressable
                  nativeID="home-balance-eye"
                  onPress={() => setBalanceVisible((visible) => !visible)}
                  hitSlop={12}
                  style={s.eyeButton}
                  accessibilityRole="button"
                  accessibilityLabel={balanceVisible ? "Hide available balance" : "Show available balance"}
                >
                  <Ionicons name={balanceVisible ? "eye-outline" : "eye-off-outline"} size={21} color={C.onAccent} />
                </Pressable>
              </View>
              {savingsLoaded ? (
                balanceVisible ? (
                  <Text
                    style={s.balanceAmount}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    accessibilityLabel={`Available balance ${spokenPeso(availableBalance)}`}
                  >
                    {peso(availableBalance)}
                  </Text>
                ) : (
                  <Text style={s.hiddenBalance} accessibilityLabel="Available balance hidden">₱••••••</Text>
                )
              ) : (
                <Text style={s.heroLoading}>Loading balance...</Text>
              )}
              <Pressable style={s.savingsLink} onPress={() => router.push("/savings")} accessibilityRole="button">
                <Text style={s.savingsLinkText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {!savingsLoaded ? "Loading savings..." : balanceVisible ? `${peso(savedTotal)} in savings` : "₱•••••• in savings"}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={C.onAccent} />
              </Pressable>
            </View>

            {!desktop && <Hairline />}

            <View style={[s.block, s.summaryCard]}>
              <View style={s.periodDropdownAnchor}>
                <Pressable
                  style={s.periodTrigger}
                  onPress={() => setShowDatePresets((visible) => !visible)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showDatePresets }}
                >
                  <View style={s.periodTitleLine}>
                    <Text style={s.periodTitle}>{periodLabel}</Text>
                    <Ionicons name={showDatePresets ? "chevron-up" : "chevron-down"} size={17} color={C.textPrimary} />
                  </View>
                  <Text style={s.periodRange}>{rangeLabel}</Text>
                </Pressable>
                {showDatePresets && (
                  <ScrollView
                    style={s.periodMenu}
                    contentContainerStyle={s.periodMenuContent}
                    showsVerticalScrollIndicator
                    nestedScrollEnabled
                  >
                    {([
                      ["today", "Today"],
                      ["yesterday", "Yesterday"],
                      ["thisWeek", "This week"],
                      ["last7", "Last 7 days"],
                      ["thisMonth", "This month"],
                      ["lastMonth", "Last month"],
                      ["all", "All time"],
                      ["lastWeek", "Last week"],
                      ["last30", "Last 30 days"],
                      ["last3Months", "Last 3 months"],
                      ["thisYear", "This year"],
                      ["lastYear", "Last year"],
                    ] as const).map(([value, label]) => (
                      <Pressable
                        key={value}
                        style={[s.periodOption, datePreset === value && s.periodOptionSelected]}
                        onPress={() => { setDatePreset(value); setShowDatePresets(false); }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: datePreset === value }}
                      >
                        <Text style={[s.periodOptionText, datePreset === value && s.periodOptionTextSelected]}>{label}</Text>
                        {datePreset === value && <Ionicons name="checkmark" size={18} color={C.accent} />}
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
              </View>
              <View style={s.totals}>
                <View style={s.totalItem}>
                  <View style={s.totalLabel}>
                    <Ionicons name="arrow-down" size={15} color={C.positive} />
                    <Text style={s.lineLabel}>Money in</Text>
                  </View>
                  <Text style={[s.totalAmount, { color: C.positive }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {peso(period.income)}
                  </Text>
                </View>
                <View style={s.totalItem}>
                  <View style={s.totalLabel}>
                    <Ionicons name="arrow-up" size={15} color={C.negative} />
                    <Text style={s.lineLabel}>Money out</Text>
                  </View>
                  <Text style={[s.totalAmount, { color: C.negative }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {peso(period.expense)}
                  </Text>
                </View>
              </View>
              <View style={s.progressBlock}>
                <View
                  style={s.progressTrack}
                  accessibilityRole="progressbar"
                  accessibilityLabel="Income spent"
                  accessibilityValue={{ min: 0, max: 100, now: Math.round(spentShare * 100) }}
                >
                  <View style={[s.progressFill, { width: `${Math.round(spentShare * 100)}%` }]} />
                </View>
                <Text style={s.metaText} numberOfLines={2}>{remainingLabel}</Text>
              </View>
            </View>
          </View>

          <View style={[s.transactionsPanel, desktop && s.desktopColumn, desktop && s.desktopPanel]}>
            {!desktop && <Hairline />}
            <View style={s.block}>
              <SectionHeader title="Recent transactions" actionLabel="See all" onAction={goTransactions} />
              {recentEntries.length === 0 ? (
                <EmptyState
                  text={sorted.length === 0 ? "No transactions yet." : `No transactions for ${periodLabel.toLowerCase()}.`}
                  actionLabel={sorted.length === 0 ? "Add your first transaction" : undefined}
                  onAction={sorted.length === 0 ? goAdd : undefined}
                />
              ) : (
                recentEntries.map((item) => (
                  <EntryRow
                    key={item.id}
                    item={item}
                    tag={item.tagId ? tagMap.get(item.tagId) : undefined}
                    C={C}
                    money={peso}
                    spoken={spokenPeso}
                    compact
                  />
                ))
              )}
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.canvas },
    scroll: { paddingHorizontal: SCREEN_INSET, paddingTop: space.lg, paddingBottom: space.huge, width: "100%" },
    desktopScroll: {
      maxWidth: layout.contentMaxWidth,
      alignSelf: "center",
      paddingTop: space.xxl,
    },
    brandHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      marginBottom: space.xl,
    },
    headerActions: { flexDirection: "row", alignItems: "center", gap: space.xs, marginLeft: "auto" },
    settingsButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
    headerDate: {
      ...type.caption,
      fontWeight: "500",
      color: C.textPrimary,
      backgroundColor: C.surface,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      borderRadius: 99,
      overflow: "hidden",
    },
    hero: { padding: space.xl, gap: space.sm, borderRadius: 22 },
    heroCard: { backgroundColor: C.accent },
    heroTopline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: space.xs },
    eyeButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12 },
    balanceAmount: { ...type.hero, fontSize: 38, color: C.onAccent },
    hiddenBalance: { ...type.hero, fontSize: 36, color: C.onAccent, letterSpacing: 3 },
    savingsLink: {
      marginTop: space.sm,
      minHeight: 44,
      borderRadius: 13,
      backgroundColor: C.onAccent,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: space.md,
    },
    savingsLinkText: { ...type.meta, color: C.accent, fontWeight: "600" },
    columns: { gap: space.xxl },
    desktopColumns: { flexDirection: "row", alignItems: "flex-start" },
    mainColumn: { gap: space.lg, zIndex: 20, elevation: 5 },
    desktopColumn: { flex: 1, minWidth: 0 },
    desktopPanel: {
      backgroundColor: C.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: C.hairline,
      paddingHorizontal: space.xxl,
    },
    transactionsPanel: { zIndex: 0 },
    heroLabel: { ...type.meta, color: C.onAccent, fontWeight: "500" },
    heroLoading: { ...type.body, color: C.onAccent },
    metaText: { ...type.meta, color: C.textSecondary },
    block: { paddingVertical: space.xl, gap: space.lg },
    summaryCard: { backgroundColor: C.surface, borderRadius: 20, borderWidth: 1, borderColor: C.hairline, paddingHorizontal: space.lg, overflow: "visible", zIndex: 20 },
    periodDropdownAnchor: { position: "relative", zIndex: 30 },
    periodTrigger: { gap: space.xs, paddingVertical: space.xs },
    periodTitleLine: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: space.xs },
    periodTitle: { ...type.rowTitle, fontWeight: "600", color: C.textPrimary },
    periodRange: { ...type.caption, color: C.textTertiary },
    periodMenu: {
      position: "absolute",
      top: 54,
      left: 0,
      right: 0,
      maxHeight: 280,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: C.hairline,
      backgroundColor: C.surfaceElevated,
      zIndex: 40,
      elevation: 10,
      shadowColor: "#000000",
      shadowOpacity: 0.3,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
    },
    periodMenuContent: { padding: space.xs },
    periodOption: {
      minHeight: 44,
      paddingHorizontal: space.md,
      borderRadius: 10,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    periodOptionSelected: { backgroundColor: C.accentSoft },
    periodOptionText: { ...type.rowTitle, color: C.textPrimary },
    periodOptionTextSelected: { color: C.accent, fontWeight: "600" },
    totals: { flexDirection: "row", gap: space.md },
    totalItem: { flex: 1, minWidth: 0, minHeight: 76, gap: space.sm, padding: space.md, borderRadius: 14, backgroundColor: C.fillSubtle },
    totalLabel: { flexDirection: "row", alignItems: "center", gap: space.xs },
    totalAmount: { ...type.amount, fontWeight: "600" },
    progressBlock: { gap: space.sm },
    progressTrack: { height: 8, borderRadius: 4, backgroundColor: C.hairline, overflow: "hidden" },
    progressFill: { height: "100%", borderRadius: 4, backgroundColor: C.accent },
    line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    lineLabel: { ...type.body, color: C.textSecondary },
  });
