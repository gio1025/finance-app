import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SectionList,
  SectionListRenderItem,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import EntryActionsSheet from "../../lib/EntryActionsSheet";
import EntryRow from "../../lib/EntryRow";
import RecurringEntrySheet from "../../lib/RecurringEntrySheet";
import ActivityFilters from "../../lib/ActivityFilters";
import type { DatePreset } from "../../lib/ActivityFilters";
import { Entry, Palette, entryDate, toDateStr, useBudget } from "../../lib/budget";
import { layout, SCREEN_INSET, space } from "../../lib/theme";
import {
  EmptyState,
  PageHeader,
  SectionHeader,
  groupByDay,
  useSpokenMoney,
} from "../../lib/ui";

type Section = { key: string; title: string; data: Entry[]; net: number; count: number };

const keyExtractor = (e: Entry) => e.id;

type DaySectionHeaderProps = {
  title: string;
  count: number;
  net: number;
  money: (n: number) => string;
  spoken: (n: number) => string;
  s: ReturnType<typeof makeStyles>;
};

const DaySectionHeader = memo(function DaySectionHeader({
  title,
  count,
  net,
  money,
  spoken,
  s,
}: DaySectionHeaderProps) {
  return (
    <View style={s.dayWrap}>
      <Text style={s.dayLabel} accessibilityRole="header" numberOfLines={1}>
        {title} ({count} {count === 1 ? "transaction" : "transactions"})
      </Text>
      <Text
        style={s.dayTotal}
        accessibilityLabel={`Net ${net >= 0 ? "plus" : "minus"} ${spoken(Math.abs(net))}`}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {net >= 0 ? "+" : "−"}
        {money(Math.abs(net))}
      </Text>
    </View>
  );
});

export default function Transactions() {
  const {
    sorted,
    tagMap,
    savedDescriptions,
    money,
    recurringRules,
    addRecurringRule,
    stopRecurringRule,
    deleteEntry,
    colors: C,
  } = useBudget();
  const spoken = useSpokenMoney();
  const s = useMemo(() => makeStyles(C), [C]);
  const router = useRouter();
  const listRef = useRef<SectionList<Entry, Section>>(null);
  const [actionEntry, setActionEntry] = useState<Entry | null>(null);
  const [recurringEntry, setRecurringEntry] = useState<Entry | null>(null);
  const [showScrollToTop, setShowScrollToTop] = useState(false);
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [createdFromDate, setCreatedFromDate] = useState("");
  const [createdToDate, setCreatedToDate] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">("all");
  const [description, setDescription] = useState<string[]>([]);
  const allDescriptions = useMemo(() => {
    const savedNames = new Set(savedDescriptions.map((s) => s.name));
    const unique = new Set<string>();
    sorted.forEach((entry) => unique.add(entry.title));
    return Array.from(unique).filter((d) => !savedNames.has(d)).sort((a, b) => a.localeCompare(b));
  }, [sorted, savedDescriptions]);

  const dateRange = useMemo(() => {
    if (datePreset === "custom") return { from: fromDate, to: toDate };
    if (datePreset === "all") return { from: "", to: "" };
    const today = new Date();
    const todayStr = toDateStr(today);
    if (datePreset === "today") return { from: todayStr, to: todayStr };
    if (datePreset === "last7") {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { from: toDateStr(start), to: todayStr };
    }
    if (datePreset === "thisMonth") {
      return { from: toDateStr(new Date(today.getFullYear(), today.getMonth(), 1)), to: todayStr };
    }
    return {
      from: toDateStr(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
      to: toDateStr(new Date(today.getFullYear(), today.getMonth(), 0)),
    };
  }, [datePreset, fromDate, toDate]);
  const invalidDateRange =
    datePreset === "custom" && !!dateRange.from && !!dateRange.to && dateRange.from > dateRange.to;

  const filteredEntries = useMemo(() => {
    if (invalidDateRange) return [];
    const queries = description.map((d) => d.trim().toLocaleLowerCase()).filter(Boolean);
    const createdFromMs = createdFromDate ? new Date(createdFromDate + "T00:00:00").getTime() : null;
    const createdToMs = createdToDate ? new Date(createdToDate + "T23:59:59").getTime() : null;
    return sorted.filter((entry) => {
      const date = entryDate(entry);
      if (dateRange.from && date < dateRange.from) return false;
      if (dateRange.to && date > dateRange.to) return false;
      if (typeFilter !== "all" && entry.type !== typeFilter) return false;
      if (createdFromMs !== null && entry.createdAt < createdFromMs) return false;
      if (createdToMs !== null && entry.createdAt > createdToMs) return false;
      if (queries.length === 0) return true;
      if (queries.some((q) => entry.title.toLocaleLowerCase().includes(q))) return true;
      if (entry.tagId) {
        const tagName = tagMap.get(entry.tagId)?.name;
        if (tagName && queries.some((q) => tagName.toLocaleLowerCase().includes(q))) return true;
      }
      return false;
    });
  }, [
    sorted,
    invalidDateRange,
    dateRange,
    typeFilter,
    description,
    tagMap,
    createdFromDate,
    createdToDate,
  ]);

  const sections = useMemo(
    () =>
      groupByDay(filteredEntries).map((section) => ({
        ...section,
        net: section.data.reduce(
          (sum, entry) => sum + (entry.type === "income" ? entry.amount : -entry.amount),
          0
        ),
        count: section.data.length,
      })),
    [filteredEntries]
  );

  const count = filteredEntries.length;
  const total = useMemo(
    () =>
      filteredEntries.reduce(
        (sum, entry) => sum + (entry.type === "income" ? entry.amount : -entry.amount),
        0
      ),
    [filteredEntries]
  );
  const recurringById = useMemo(
    () => new Map(recurringRules.map((rule) => [rule.id, rule])),
    [recurringRules]
  );
  const selectedRule = actionEntry?.recurringId
    ? recurringById.get(actionEntry.recurringId)
    : undefined;

  const remove = useCallback((e: Entry) => deleteEntry(e), [deleteEntry]);
  const scrollToTop = useCallback(() => {
    listRef.current?.getScrollResponder()?.scrollTo({ x: 0, y: 0, animated: true });
  }, []);

  const renderItem: SectionListRenderItem<Entry, Section> = useCallback(
    ({ item }) => (
      <View style={s.inset}>
        <EntryRow
          item={item}
          tag={item.tagId ? tagMap.get(item.tagId) : undefined}
          recurrence={item.recurringId ? recurringById.get(item.recurringId)?.frequency : undefined}
          C={C}
          money={money}
          spoken={spoken}
          onMenu={setActionEntry}
        />
      </View>
    ),
    [C, money, spoken, tagMap, recurringById, s]
  );

  const renderSectionHeader = useCallback(
    ({ section }: { section: Section }) => (
      <DaySectionHeader
        title={section.title}
        count={section.count}
        net={section.net}
        money={money}
        spoken={spoken}
        s={s}
      />
    ),
    [money, spoken, s]
  );

  const clearFilters = useCallback(() => {
    setFromDate("");
    setToDate("");
    setCreatedFromDate("");
    setCreatedToDate("");
    setDatePreset("all");
    setTypeFilter("all");
    setDescription([]);
  }, []);

  const toggleDescription = useCallback((value: string) => {
    setDescription((prev) => (prev.includes(value) ? prev.filter((d) => d !== value) : [...prev, value]));
  }, []);

  const header = useMemo(
    () => (
      <View style={s.header}>
        <PageHeader
          title="Activity"
          subtitle="Review and filter your transactions."
          style={s.pageHeader}
          action={
            <Pressable
              style={s.addButton}
              onPress={() => router.push("/add")}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={18} color={C.onAccent} />
              <Text style={s.addButtonText}>Add</Text>
            </Pressable>
          }
        />
        <View style={s.sectionStack}>
          <View style={s.sectionHead}>
            <SectionHeader title="All activities" meta={`${count} ${count === 1 ? "entry" : "entries"}`} />
          </View>
          <View style={s.totalCard} accessibilityRole="status" accessibilityLabel={`Total ${spoken(Math.abs(total))}`}>
            <Text style={s.totalLabel}>Total balance</Text>
            <Text style={[s.totalAmount, total >= 0 ? s.totalPositive : s.totalNegative]}>
              {total >= 0 ? "+" : "−"}
              {money(Math.abs(total))}
            </Text>
          </View>
        </View>
        <ActivityFilters
          fromDate={fromDate}
          toDate={toDate}
          datePreset={datePreset}
          type={typeFilter}
          description={description}
          savedDescriptions={savedDescriptions}
          allDescriptions={allDescriptions}
          onDatePresetChange={setDatePreset}
          onFromDateChange={setFromDate}
          onToDateChange={setToDate}
          onCreatedFromDateChange={setCreatedFromDate}
          onCreatedToDateChange={setCreatedToDate}
          createdFromDate={createdFromDate}
          createdToDate={createdToDate}
          onTypeChange={setTypeFilter}
          onDescriptionChange={toggleDescription}
          onDescriptionsClear={() => setDescription([])}
          onClear={clearFilters}
        />
      </View>
    ),
    [
      s,
      router,
      C.onAccent,
      count,
      spoken,
      total,
      money,
      fromDate,
      toDate,
      createdFromDate,
      createdToDate,
      datePreset,
      typeFilter,
      description,
      savedDescriptions,
      allDescriptions,
      toggleDescription,
      clearFilters,
    ]
  );

  const emptyComponent = useMemo(
    () => (
      <View style={s.inset}>
        {sorted.length === 0 ? (
          <EmptyState
            text="No activity yet."
            actionLabel="Add your first transaction"
            onAction={() => router.push("/add")}
          />
        ) : (
          <EmptyState
            text={invalidDateRange ? "The start date is after the end date." : "No activity matches these filters."}
            actionLabel="Clear filters"
            onAction={clearFilters}
          />
        )}
      </View>
    ),
    [s.inset, sorted.length, router, invalidDateRange, clearFilters]
  );

  return (
    <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={s.listContainer}>
          <SectionList<Entry, Section>
            ref={listRef}
            style={s.list}
            showsVerticalScrollIndicator={false}
            sections={sections}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            renderSectionHeader={renderSectionHeader}
            stickySectionHeadersEnabled
            ListHeaderComponent={header}
            ListEmptyComponent={emptyComponent}
            onScroll={(event) => {
              const shouldShow = event.nativeEvent.contentOffset.y > 240;
              setShowScrollToTop((current) => current === shouldShow ? current : shouldShow);
            }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            updateCellsBatchingPeriod={50}
            windowSize={5}
            scrollEventThrottle={16}
            removeClippedSubviews={Platform.OS !== "web"}
            contentContainerStyle={{ paddingBottom: space.xxxl + space.xl }}
          />
          {showScrollToTop && (
            <Pressable
              style={({ pressed }) => [
                s.scrollToTopButton,
                pressed && s.scrollToTopButtonPressed,
              ]}
              onPress={scrollToTop}
              accessibilityRole="button"
              accessibilityLabel="Back to top"
              accessibilityHint="Scrolls to the beginning of the activity list"
            >
              <Ionicons name="arrow-up" size={18} color={C.onAccent} />
              <Text style={s.scrollToTopButtonText}>Back to top</Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
      <EntryActionsSheet
        visible={!!actionEntry}
        entry={actionEntry}
        isRecurring={!!selectedRule}
        onClose={() => setActionEntry(null)}
        onEdit={() => {
          if (actionEntry) router.push({ pathname: "/add", params: { entryId: actionEntry.id } });
          setActionEntry(null);
        }}
        onDelete={() => {
          if (actionEntry) remove(actionEntry);
          setActionEntry(null);
        }}
        onMakeRecurring={() => {
          setRecurringEntry(actionEntry);
          setActionEntry(null);
        }}
        onStopRecurring={() => {
          if (selectedRule) stopRecurringRule(selectedRule.id);
          setActionEntry(null);
        }}
      />
      {recurringEntry && (
        <RecurringEntrySheet
          key={recurringEntry.id}
          visible
          entry={recurringEntry}
          onClose={() => setRecurringEntry(null)}
          onSave={(frequency, endDate) => {
            addRecurringRule(recurringEntry, frequency, endDate);
            setRecurringEntry(null);
          }}
        />
      )}
    </SafeAreaView>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.canvas },
    listContainer: {
      flex: 1,
      width: "100%",
      maxWidth: layout.contentMaxWidth,
      alignSelf: "center",
    },
    list: { flex: 1 },
    scrollToTopButton: {
      position: "absolute",
      right: SCREEN_INSET,
      bottom: space.lg,
      minHeight: 48,
      flexDirection: "row",
      gap: space.sm,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: space.lg,
      borderRadius: 24,
      backgroundColor: C.accent,
      borderWidth: 1,
      borderColor: C.hairline,
      elevation: 4,
      shadowColor: C.ink,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.2,
      shadowRadius: 5,
      zIndex: 1,
    },
    scrollToTopButtonPressed: {
      opacity: 0.85,
      transform: [{ scale: 0.97 }],
    },
    scrollToTopButtonText: {
      color: C.onAccent,
      fontSize: 14,
      fontWeight: "700",
    },
    inset: { paddingHorizontal: SCREEN_INSET },
    header: { paddingHorizontal: SCREEN_INSET, paddingTop: space.xxl },
    pageHeader: { marginBottom: space.xxl },
    sectionStack: { gap: space.md },
    sectionHead: { marginBottom: 0 },
    totalCard: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      padding: space.lg,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: C.hairline,
      backgroundColor: C.surface,
      marginBottom: space.md,
    },
    totalLabel: { fontSize: 13, fontWeight: "600", color: C.textSecondary },
    totalAmount: {
      fontSize: 20,
      fontWeight: "800",
      fontVariant: ["tabular-nums"],
    },
    totalPositive: { color: C.income },
    totalNegative: { color: C.expense },
    addButton: {
      minHeight: space.huge,
      flexDirection: "row",
      alignItems: "center",
      gap: space.xs,
      paddingHorizontal: space.sm,
      borderRadius: space.md,
      backgroundColor: C.accent,
    },
    addButtonText: { color: C.onAccent, fontSize: 14, fontWeight: "700" },
    // Sticky day header: solid canvas so rows never show through
    dayWrap: {
      backgroundColor: C.canvas,
      paddingHorizontal: SCREEN_INSET,
      paddingTop: space.md,
      paddingBottom: space.sm,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: space.md,
    },
    dayLabel: { flex: 1, minWidth: 0, color: C.textSecondary, fontSize: 13, fontWeight: "600" },
    dayTotal: {
      flexShrink: 1,
      maxWidth: "48%",
      color: C.textSecondary,
      fontSize: 13,
      fontWeight: "700",
      textAlign: "right",
      fontVariant: ["tabular-nums"],
    },
  });
