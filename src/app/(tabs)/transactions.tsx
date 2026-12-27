import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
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
import { layout, SCREEN_INSET, space, type } from "../../lib/theme";
import {
  EmptyState,
  groupByDay,
} from "../../lib/ui";

type Section = { key: string; title: string; data: Entry[]; net: number; count: number };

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
const typedDescriptionValue = (type: Entry["type"], name: string) => JSON.stringify({ kind: "typed-description", type, name });
const parseTypedDescription = (value: string): { type: Entry["type"]; name: string } | null => {
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      typeof parsed === "object" && parsed !== null &&
      "kind" in parsed && parsed.kind === "typed-description" &&
      "type" in parsed && (parsed.type === "income" || parsed.type === "expense") &&
      "name" in parsed && typeof parsed.name === "string"
    ) return { type: parsed.type, name: parsed.name };
  } catch {}
  return null;
};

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
        style={[s.dayTotal, net >= 0 ? s.dayTotalPositive : s.dayTotalNegative]}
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

export default function TransactionsRoute() {
  const params = useLocalSearchParams<{ categoryId?: string; period?: string }>();
  const categoryId = Array.isArray(params.categoryId) ? params.categoryId[0] : params.categoryId;
  const periodParam = Array.isArray(params.period) ? params.period[0] : params.period;
  const period: DatePreset = periodParam === "thisMonth" || periodParam === "lastMonth" || periodParam === "all"
    ? periodParam
    : "all";
  return <Transactions key={`${categoryId ?? "all"}-${period}`} initialCategoryId={categoryId ?? null} initialPeriod={period} />;
}

function Transactions({ initialCategoryId, initialPeriod }: { initialCategoryId: string | null; initialPeriod: DatePreset }) {
  const {
    sorted,
    tagMap,
    savedDescriptions,
    recurringRules,
    addRecurringRule,
    stopRecurringRule,
    deleteEntry,
    colors: C,
  } = useBudget();
  const s = useMemo(() => makeStyles(C), [C]);
  const router = useRouter();
  const listRef = useRef<SectionList<Entry, Section>>(null);
  const [actionEntry, setActionEntry] = useState<Entry | null>(null);
  const [recurringEntry, setRecurringEntry] = useState<Entry | null>(null);
  const [showScrollToTop, setShowScrollToTop] = useState(false);
  const [datePreset, setDatePreset] = useState<DatePreset>(initialPeriod);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [createdFromDate, setCreatedFromDate] = useState("");
  const [createdToDate, setCreatedToDate] = useState("");
  const [description, setDescription] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(initialCategoryId);
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">(initialCategoryId ? "expense" : "all");
  const allDescriptions = useMemo(() => {
    const savedNames = new Set(savedDescriptions.map((s) => s.name));
    const kinds = new Map<string, Set<Entry["type"]>>();
    sorted.forEach((entry) => {
      const name = entry.title.trim();
      if (!name) return;
      const current = kinds.get(name) ?? new Set<Entry["type"]>();
      current.add(entry.type);
      kinds.set(name, current);
    });
    return Array.from(kinds)
      .filter(([name]) => !savedNames.has(name))
      .flatMap(([name, types]) => Array.from(types).map((type) => ({ value: typedDescriptionValue(type, name), name, type })))
      .sort((a, b) => a.name.localeCompare(b.name) || a.type.localeCompare(b.type));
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
    const typedQueries = description.map(parseTypedDescription).filter((query): query is { type: Entry["type"]; name: string } => query !== null);
    const textQueries = description.filter((query) => !parseTypedDescription(query)).map((query) => query.trim().toLocaleLowerCase()).filter(Boolean);
    const createdFromMs = createdFromDate ? new Date(createdFromDate + "T00:00:00").getTime() : null;
    const createdToMs = createdToDate ? new Date(createdToDate + "T23:59:59.999").getTime() : null;
    return sorted.filter((entry) => {
      const date = entryDate(entry);
      if (dateRange.from && date < dateRange.from) return false;
      if (dateRange.to && date > dateRange.to) return false;
      if (typeFilter !== "all" && entry.type !== typeFilter) return false;
      if (categoryFilter === "uncategorized" && entry.tagId) return false;
      if (categoryFilter && categoryFilter !== "uncategorized" && entry.tagId !== categoryFilter) return false;
      if (createdFromMs !== null && entry.createdAt < createdFromMs) return false;
      if (createdToMs !== null && entry.createdAt > createdToMs) return false;
      if (typedQueries.length === 0 && textQueries.length === 0) return true;
      const tagName = entry.tagId ? tagMap.get(entry.tagId)?.name?.toLocaleLowerCase() : undefined;
      const matches = (query: string) => entry.title.toLocaleLowerCase().includes(query) || !!tagName?.includes(query);
      return typedQueries.some((query) => entry.type === query.type && matches(query.name.toLocaleLowerCase())) || textQueries.some(matches);
    });
  }, [
    sorted,
    invalidDateRange,
    dateRange,
    typeFilter,
    categoryFilter,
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
    ({ item, index, section }) => {
      const isLast = index === section.data.length - 1;
      return (
      <View style={[s.dayRow, isLast && s.dayRowLast]}>
        <EntryRow
          item={item}
          tag={item.tagId ? tagMap.get(item.tagId) : undefined}
          recurrence={item.recurringId ? recurringById.get(item.recurringId)?.frequency : undefined}
          C={C}
          money={peso}
          spoken={spokenPeso}
          onMenu={setActionEntry}
          transaction
          hideDivider={isLast}
        />
      </View>
      );
    },
    [C, tagMap, recurringById, s]
  );

  const renderSectionHeader = useCallback(
    ({ section }: { section: Section }) => (
      <DaySectionHeader
        title={section.title}
        count={section.count}
        net={section.net}
        money={peso}
        spoken={spokenPeso}
        s={s}
      />
    ),
    [s]
  );

  const clearFilters = useCallback(() => {
    setFromDate("");
    setToDate("");
    setCreatedFromDate("");
    setCreatedToDate("");
    setDatePreset("all");
    setTypeFilter("all");
    setDescription([]);
    setCategoryFilter(null);
  }, []);

  const toggleDescription = useCallback((value: string) => {
    setDescription((prev) => (prev.includes(value) ? prev.filter((d) => d !== value) : [...prev, value]));
  }, []);

  const header = useMemo(
    () => (
      <View style={s.header}>
        <View style={s.titleRow}>
          <Text style={s.title} accessibilityRole="header">Transactions</Text>
          <Text style={s.entryCount}>{count} {count === 1 ? "entry" : "entries"}</Text>
        </View>
        <View
          style={s.totalCard}
          accessibilityRole="status"
          accessibilityLabel={`Total ${spokenPeso(Math.abs(total))}`}
        >
          <Text style={s.totalLabel}>Filtered total</Text>
          <Text style={[s.totalAmount, total >= 0 ? s.totalPositive : s.totalNegative]} numberOfLines={1} adjustsFontSizeToFit>
            {total >= 0 ? "+" : "-"}{peso(Math.abs(total))}
          </Text>
        </View>
        {!!categoryFilter && (
          <Pressable style={s.categoryNotice} onPress={() => setCategoryFilter(null)} accessibilityRole="button" accessibilityLabel="Clear category filter">
            <Text style={s.categoryNoticeText}>{categoryFilter === "uncategorized" ? "Uncategorized expenses" : `${tagMap.get(categoryFilter)?.name ?? "Category"} expenses`}</Text>
            <Text style={s.categoryNoticeAction}>Clear</Text>
          </Pressable>
        )}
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
      count,
      total,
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
      categoryFilter,
      tagMap,
    ]
  );

  const emptyComponent = useMemo(
    () => (
      <View style={s.inset}>
        {sorted.length === 0 ? (
          <EmptyState
            text="No transactions yet."
            actionLabel="Add your first transaction"
            onAction={() => router.push("/add")}
          />
        ) : (
          <EmptyState
            text={invalidDateRange ? "The start date is after the end date." : "No transactions match these filters."}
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
            nativeID="transactions-scroll"
            style={s.list}
            showsVerticalScrollIndicator={false}
            sections={sections}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            renderSectionHeader={renderSectionHeader}
            stickySectionHeadersEnabled
            ListHeaderComponent={header}
            ListHeaderComponentStyle={{ zIndex: 30, elevation: 30 }}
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
              accessibilityHint="Scrolls to the beginning of the transactions list"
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
    inset: { paddingHorizontal: space.lg },
    header: { position: "relative", zIndex: 20, paddingHorizontal: space.lg, paddingTop: space.lg, gap: space.md },
    titleRow: {
      minHeight: 36,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: space.md,
    },
    title: { ...type.title, color: C.textPrimary },
    entryCount: { fontSize: 13, fontWeight: "600", color: C.textSecondary },
    totalCard: {
      minHeight: 72,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      gap: space.md,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: "#464B44",
      backgroundColor: C.surface,
    },
    totalLabel: { fontSize: 14, fontWeight: "600", color: C.textSecondary },
    totalAmount: {
      maxWidth: "68%",
      fontSize: 25,
      lineHeight: 31,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
    totalPositive: { color: C.income },
    totalNegative: { color: C.expense },
    categoryNotice: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.md, borderRadius: 12, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.surface },
    categoryNoticeText: { fontSize: 13, fontWeight: "600", color: C.textPrimary },
    categoryNoticeAction: { fontSize: 13, fontWeight: "600", color: C.accent },
    // Sticky day header: solid canvas so rows never show through
    dayWrap: {
      backgroundColor: C.canvas,
      paddingHorizontal: space.xl,
      paddingTop: space.md,
      paddingBottom: space.sm,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: space.md,
    },
    dayLabel: { flex: 1, minWidth: 0, color: C.textPrimary, fontSize: 14, fontWeight: "600" },
    dayTotal: {
      flexShrink: 1,
      maxWidth: "48%",
      fontSize: 14,
      fontWeight: "700",
      textAlign: "right",
      fontVariant: ["tabular-nums"],
    },
    dayTotalPositive: { color: C.income },
    dayTotalNegative: { color: C.expense },
    dayRow: { paddingHorizontal: space.xl },
    dayRowLast: { marginBottom: space.md },
  });
