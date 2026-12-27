import { Ionicons } from "@expo/vector-icons";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { entryDate, toDateStr, useBudget } from "../../lib/budget";
import { layout, SCREEN_INSET, space, type } from "../../lib/theme";

const compactNumberFmt = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const compactCount = (count: number) => compactNumberFmt.format(count);
type Period = "thisMonth" | "lastMonth" | "all" | `month:${string}`;
type SortBy = "highest" | "lowest" | "description" | "transactions" | "recent" | "average";
type ChartSlice = { key: string; name: string; amount: number; count: number; color: string };
type DescriptionSummary = ChartSlice & { latestDate: string; averageAmount: number };
type BarDatum = { key: string; amount: number; label: string; detail: string };
type CumulativeSeries = { name: string; values: number[]; xLabels: [string, string, string] };

const descriptionOf = (title: string, tagName?: string) => title.trim().replace(/\s+/g, " ") || tagName?.trim().replace(/\s+/g, " ") || "Expense";
const descriptionKey = (name: string) => descriptionOf(name).toLocaleLowerCase();
const colorForIndex = (index: number) => {
  const hue = (index * 137.508 + 148) % 360;
  const toHex = (value: number) => Math.round(value * 255).toString(16).padStart(2, "0");
  const saturation = 0.42;
  const lightness = 0.62;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
  const m = lightness - chroma / 2;
  const [r, g, b] = hue < 60 ? [chroma, x, 0] : hue < 120 ? [x, chroma, 0] : hue < 180 ? [0, chroma, x] : hue < 240 ? [0, x, chroma] : hue < 300 ? [x, 0, chroma] : [chroma, 0, x];
  return `#${toHex(r + m)}${toHex(g + m)}${toHex(b + m)}`;
};
const formatPercent = (value: number) => value > 0 && value < 0.05 ? "<0.1%" : `${value.toFixed(1)}%`;
const donutSegmentPath = (startAngle: number, endAngle: number) => {
  const center = 95;
  const outerRadius = 79;
  const innerRadius = 55;
  const point = (radius: number, angle: number) => {
    const radians = angle * Math.PI / 180;
    return { x: center + radius * Math.cos(radians), y: center + radius * Math.sin(radians) };
  };
  const outerStart = point(outerRadius, startAngle);
  const outerEnd = point(outerRadius, endAngle);
  const innerEnd = point(innerRadius, endAngle);
  const innerStart = point(innerRadius, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${outerStart.x} ${outerStart.y} A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y} L ${innerEnd.x} ${innerEnd.y} A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y} Z`;
};

export default function SpendingSummary() {
  const { sorted, tagMap, colors: C, loaded, syncStatus, retrySync, money, symbol } = useBudget();
  const compactMoney = useCallback((amount: number) => `${symbol}${compactCount(amount)}`, [symbol]);
  const s = useMemo(() => makeStyles(C), [C]);
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [period, setPeriod] = useState<Period>("thisMonth");
  const [selectedDescriptions, setSelectedDescriptions] = useState<Set<string>>(() => new Set());
  const [sortBy, setSortBy] = useState<SortBy>("highest");
  const [query, setQuery] = useState("");
  const [selectedBarKey, setSelectedBarKey] = useState<string | null>(null);
  const [chartSlide, setChartSlide] = useState(0);
  const [centerScale] = useState(() => new Animated.Value(1));
  const [chartMotion] = useState(() => new Animated.Value(1));
  const selectedCenterSlice = useRef<string | null>(null);
  const previousChartSlide = useRef(chartSlide);
  const chartWidth = Math.max(200, Math.min(720, screenWidth - SCREEN_INSET * 2 - space.xxl - 4));
  const availablePastMonths = useMemo(() => {
    const now = new Date();
    const latestPresetMonth = toDateStr(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);
    return Array.from(new Set(sorted
      .filter((entry) => entry.type === "expense")
      .map((entry) => entryDate(entry).slice(0, 7))))
      .filter((month) => month < latestPresetMonth)
      .sort((a, b) => b.localeCompare(a));
  }, [sorted]);

  const range = useMemo(() => {
    if (period === "all") return { from: "", to: "" };
    const now = new Date();
    if (period === "thisMonth") return { from: toDateStr(new Date(now.getFullYear(), now.getMonth(), 1)), to: toDateStr(now) };
    if (period.startsWith("month:")) {
      const [year, month] = period.slice(6).split("-").map(Number);
      return {
        from: toDateStr(new Date(year, month - 1, 1)),
        to: toDateStr(new Date(year, month, 0)),
      };
    }
    return {
      from: toDateStr(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      to: toDateStr(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
  }, [period]);
  const periodLabel = period === "thisMonth" ? "This month" : period === "lastMonth" ? "Last month" : period === "all" ? "All time" : new Date(`${period.slice(6)}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const periodExpenses = useMemo(
    () => sorted.filter((entry) => {
      const date = entryDate(entry);
      return entry.type === "expense" && (!range.from || date >= range.from) && (!range.to || date <= range.to);
    }),
    [sorted, range]
  );
  const periodTransactions = useMemo(() => sorted.filter((entry) => {
    const date = entryDate(entry);
    return (!range.from || date >= range.from) && (!range.to || date <= range.to);
  }), [sorted, range]);
  const incomeExpenseTotals = useMemo(() => periodTransactions.reduce(
    (totals, entry) => {
      if (entry.type === "income") totals.income += entry.amount;
      else totals.expenses += entry.amount;
      return totals;
    },
    { income: 0, expenses: 0 }
  ), [periodTransactions]);
  const total = useMemo(() => periodExpenses.reduce((sum, entry) => sum + entry.amount, 0), [periodExpenses]);
  const descriptionTotals = useMemo<DescriptionSummary[]>(() => {
    const totals = new Map<string, { name: string; amount: number; count: number; latestDate: string }>();
    for (const entry of periodExpenses) {
      const name = descriptionOf(entry.title, entry.tagId ? tagMap.get(entry.tagId)?.name : undefined);
      const key = descriptionKey(name);
      const date = entryDate(entry);
      const current = totals.get(key) ?? { name, amount: 0, count: 0, latestDate: date };
      current.amount += entry.amount;
      current.count += 1;
      if (date > current.latestDate) current.latestDate = date;
      totals.set(key, current);
    }
    return Array.from(totals, ([key, item], index) => ({
      key,
      ...item,
      averageAmount: item.count > 0 ? item.amount / item.count : 0,
      color: colorForIndex(index),
    }))
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
      .map((item, index) => ({ ...item, color: colorForIndex(index) }));
  }, [periodExpenses, tagMap]);
  const chartSlices = descriptionTotals;
  const selectedSlices = chartSlices.filter((slice) => selectedDescriptions.has(slice.key));
  const selectedAmount = selectedSlices.reduce((sum, slice) => sum + slice.amount, 0);
  const selectionKey = selectedSlices.map((slice) => slice.key).join("|");
  const sliceAngles = useMemo(() => {
    if (!total || chartSlices.length === 0) return [];
    const minAngle = Math.min(1.25, 360 / chartSlices.length * 0.6);
    const minTotal = minAngle * chartSlices.length;
    const remaining = Math.max(0, 360 - minTotal);
    return chartSlices.map((slice) => minAngle + remaining * slice.amount / total);
  }, [chartSlices, total]);

  useEffect(() => {
    const current = selectionKey;
    if (current === selectedCenterSlice.current) return;
    selectedCenterSlice.current = current;
    Animated.sequence([
      Animated.timing(centerScale, { toValue: 0.96, duration: 90, useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(centerScale, { toValue: 1, duration: 130, useNativeDriver: Platform.OS !== "web" }),
    ]).start();
  }, [centerScale, selectionKey]);

  useEffect(() => {
    if (previousChartSlide.current === chartSlide) return;
    previousChartSlide.current = chartSlide;
    chartMotion.setValue(0.97);
    Animated.timing(chartMotion, { toValue: 1, duration: 160, useNativeDriver: Platform.OS !== "web" }).start();
  }, [chartMotion, chartSlide]);

  const barData = useMemo<BarDatum[]>(() => {
    const totals = new Map<string, number>();
    for (const entry of periodExpenses) {
      const key = period === "all" ? entryDate(entry).slice(0, 7) : entryDate(entry);
      totals.set(key, (totals.get(key) ?? 0) + entry.amount);
    }
    if (period === "all") {
      const keys = Array.from(totals.keys()).sort();
      if (keys.length === 0) return [];
      const cursor = new Date(`${keys[0]}-01T00:00:00`);
      const last = keys[keys.length - 1];
      const months: BarDatum[] = [];
      while (toDateStr(cursor).slice(0, 7) <= last) {
        const key = toDateStr(cursor).slice(0, 7);
        months.push({
          key,
          amount: totals.get(key) ?? 0,
          label: cursor.toLocaleDateString(undefined, { month: "short" }),
          detail: cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
        });
        cursor.setMonth(cursor.getMonth() + 1);
      }
      return months;
    }
    if (!range.from || !range.to) return [];
    const cursor = new Date(`${range.from}T00:00:00`);
    const days: BarDatum[] = [];
    while (toDateStr(cursor) <= range.to) {
      const key = toDateStr(cursor);
      days.push({
        key,
        amount: totals.get(key) ?? 0,
        label: String(cursor.getDate()),
        detail: cursor.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }, [period, periodExpenses, range]);
  const countData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of periodExpenses) {
      const key = period === "all" ? entryDate(entry).slice(0, 7) : entryDate(entry);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return barData.map((item) => ({ ...item, amount: counts.get(item.key) ?? 0 }));
  }, [barData, period, periodExpenses]);
  const averageData = useMemo(() => {
    const totals = new Map<string, { amount: number; count: number }>();
    for (const entry of periodExpenses) {
      const key = period === "all" ? entryDate(entry).slice(0, 7) : entryDate(entry);
      const value = totals.get(key) ?? { amount: 0, count: 0 };
      value.amount += entry.amount;
      value.count += 1;
      totals.set(key, value);
    }
    return barData.map((item) => {
      const value = totals.get(item.key);
      return { ...item, amount: value ? value.amount / value.count : 0 };
    });
  }, [barData, period, periodExpenses]);
  const weekdayData = useMemo(() => {
    const totals = Array.from({ length: 7 }, () => 0);
    for (const entry of periodExpenses) {
      const weekday = (new Date(`${entryDate(entry)}T00:00:00`).getDay() + 6) % 7;
      totals[weekday] += entry.amount;
    }
    return ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
      .map((day, index) => ({ day, amount: totals[index] }));
  }, [periodExpenses]);
  const chartBarData = chartSlide === 5 ? countData : chartSlide === 6 ? averageData : barData;
  const selectedBar = selectedBarKey && [2, 5, 6].includes(chartSlide)
    ? chartBarData.find((item) => item.key === selectedBarKey)
    : undefined;

  const cumulativeSeries = useMemo<CumulativeSeries[]>(() => {
    const totalsByDate = (entries: typeof periodExpenses) => {
      const totals = new Map<string, number>();
      for (const entry of entries) {
        const date = entryDate(entry);
        totals.set(date, (totals.get(date) ?? 0) + entry.amount);
      }
      return totals;
    };
    const dailySeries = (name: string, first: Date, dayCount: number, totals: Map<string, number>): CumulativeSeries => {
      let running = 0;
      const values = Array.from({ length: dayCount }, (_, index) => {
        const date = new Date(first.getFullYear(), first.getMonth(), index + 1);
        running += totals.get(toDateStr(date)) ?? 0;
        return running;
      });
      const middleDay = Math.max(1, Math.ceil(dayCount / 2));
      return { name, values, xLabels: [`Day 1`, `Day ${middleDay}`, `Day ${dayCount}`] };
    };

    if (period === "thisMonth") {
      const now = new Date();
      const currentMonthEntries = periodExpenses;
      const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastMonthDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
      const comparisonDays = Math.min(now.getDate(), lastMonthDays);
      const lastMonthEntries = sorted.filter((entry) => {
        const date = entryDate(entry);
        return entry.type === "expense" && date >= toDateStr(lastMonthStart) && date <= toDateStr(new Date(lastMonthStart.getFullYear(), lastMonthStart.getMonth(), comparisonDays));
      });
      return [
        dailySeries("This month", new Date(now.getFullYear(), now.getMonth(), 1), now.getDate(), totalsByDate(currentMonthEntries)),
        dailySeries("Last month", lastMonthStart, comparisonDays, totalsByDate(lastMonthEntries)),
      ].filter((series) => series.values.some((value) => value > 0));
    }

    if (period !== "all") {
      const start = new Date(`${range.from}T00:00:00`);
      const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
      return [dailySeries(periodLabel, start, days, totalsByDate(periodExpenses))]
        .filter((series) => series.values.some((value) => value > 0));
    }

    const monthlyTotals = new Map<string, number>();
    for (const entry of periodExpenses) {
      const key = entryDate(entry).slice(0, 7);
      monthlyTotals.set(key, (monthlyTotals.get(key) ?? 0) + entry.amount);
    }
    const months = Array.from(monthlyTotals.keys()).sort();
    if (months.length === 0) return [];
    const firstMonth = new Date(`${months[0]}-01T00:00:00`);
    const lastMonth = months[months.length - 1];
    const values: number[] = [];
    const monthKeys: string[] = [];
    let running = 0;
    while (toDateStr(firstMonth).slice(0, 7) <= lastMonth) {
      const key = toDateStr(firstMonth).slice(0, 7);
      monthKeys.push(key);
      running += monthlyTotals.get(key) ?? 0;
      values.push(running);
      firstMonth.setMonth(firstMonth.getMonth() + 1);
    }
    const monthLabel = (key: string) => new Date(`${key}-01T00:00:00`).toLocaleDateString(undefined, { month: "short", year: "2-digit" });
    return [{
      name: "All time",
      values,
      xLabels: [monthLabel(monthKeys[0]), monthLabel(monthKeys[Math.floor((monthKeys.length - 1) / 2)]), monthLabel(monthKeys[monthKeys.length - 1])],
    }];
  }, [period, periodExpenses, periodLabel, range, sorted]);

  const filteredDescriptions = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    const result = descriptionTotals.filter((item) => {
      return !search || item.name.toLocaleLowerCase().includes(search);
    });
    return result.sort((a, b) => {
      if (sortBy === "lowest") return a.amount - b.amount || a.name.localeCompare(b.name);
      if (sortBy === "description") return a.name.localeCompare(b.name);
      if (sortBy === "transactions") return b.count - a.count || b.amount - a.amount || a.name.localeCompare(b.name);
      if (sortBy === "recent") return b.latestDate.localeCompare(a.latestDate) || b.amount - a.amount || a.name.localeCompare(b.name);
      if (sortBy === "average") return b.averageAmount - a.averageAmount || b.amount - a.amount || a.name.localeCompare(b.name);
      return b.amount - a.amount || a.name.localeCompare(b.name);
    });
  }, [descriptionTotals, query, sortBy]);

  const toggleChartFilter = (key: string) => {
    setSelectedDescriptions((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const sliceInteraction = (key: string) => Platform.OS === "web"
    ? { onClick: () => { toggleChartFilter(key); return {}; } }
    : { onPress: () => toggleChartFilter(key) };
  const chartTitles = ["Spending by description", "Cumulative", "Daily totals", "Spending by weekday", "Income vs. expenses", "Transaction count", "Average per transaction"];
  const chartSubtitles = [
    "Tap a slice to highlight a description",
    period === "thisMonth" ? "Compared with last month" : period === "all" ? "Running total across all months" : `Running total for ${periodLabel.toLocaleLowerCase()}`,
    period === "all" ? "Tap a month to view its total" : "Tap a day to view its total",
    "See which days carry the most spending",
    "Actual amounts in the selected period",
    period === "all" ? "Expense transactions per month" : "Expense transactions per day",
    period === "all" ? "Monthly average expense" : "Daily average expense",
  ];
  const chartIcons = ["pie-chart-outline", "trending-up-outline", "bar-chart-outline", "calendar-outline", "swap-vertical-outline", "receipt-outline", "stats-chart-outline"] as const;

  const header = (
    <View style={s.header}>
      <View style={s.titleRow}>
        <Text style={s.title} accessibilityRole="header">Spending Summary</Text>
        <Ionicons name="pie-chart-outline" size={26} color={C.accent} />
      </View>

      {syncStatus === "error" && (
        <View style={s.syncError}>
          <Text style={s.syncErrorText}>Couldn’t refresh your latest transactions.</Text>
          <Pressable onPress={() => void retrySync()} accessibilityRole="button"><Text style={s.retryText}>Try again</Text></Pressable>
        </View>
      )}

      <View style={s.totalCard}>
        <Text style={s.totalLabel}>{periodLabel} expenses</Text>
        <Text style={s.total} numberOfLines={1} adjustsFontSizeToFit>{money(total)}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.periods}>
          {([["thisMonth", "This month"], ["lastMonth", "Last month"], ["all", "All time"]] as const).map(([value, label]) => (
            <Pressable key={value} onPress={() => { setPeriod(value); setSelectedDescriptions(new Set()); setSelectedBarKey(null); }} style={[s.period, period === value && s.periodActive]} accessibilityRole="button" accessibilityState={{ selected: period === value }}>
              <Text style={[s.periodText, period === value && s.periodTextActive]}>{label}</Text>
            </Pressable>
          ))}
          {availablePastMonths.map((month) => {
            const value: Period = `month:${month}`;
            const label = new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: "short", year: "numeric" });
            return (
              <Pressable key={value} onPress={() => { setPeriod(value); setSelectedDescriptions(new Set()); setSelectedBarKey(null); }} style={[s.period, period === value && s.periodActive]} accessibilityRole="button" accessibilityState={{ selected: period === value }}>
                <Text style={[s.periodText, period === value && s.periodTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={s.chartCard}>
        <View style={s.chartCardHeading}>
          <View style={s.chartHeadingMain}>
            <View style={s.chartIconBadge}><Ionicons name={chartIcons[chartSlide]} size={18} color={C.accent} /></View>
            <View style={s.chartHeadingText}>
              <Text style={s.chartTitle} numberOfLines={1}>{chartTitles[chartSlide]}</Text>
              <Text style={s.chartSubtitle} numberOfLines={1}>{chartSubtitles[chartSlide]}</Text>
            </View>
          </View>
          <View style={s.chartPagePill}><Text style={s.chartPage}>{chartSlide + 1} of {chartTitles.length}</Text></View>
        </View>
        <View style={s.chartNavigation}>
          <Pressable onPress={() => setChartSlide((current) => (current + chartTitles.length - 1) % chartTitles.length)} style={s.chartNavButton} hitSlop={4} accessibilityRole="button" accessibilityLabel="Previous chart">
            <Ionicons name="chevron-back" size={16} color={C.textSecondary} />
          </Pressable>
          <View style={s.chartDots} accessibilityLabel={`Chart ${chartSlide + 1} of ${chartTitles.length}`}>
            {chartTitles.map((title, index) => (
              <Pressable key={title} onPress={() => setChartSlide(index)} style={[s.chartDotTarget, chartSlide === index && s.chartDotTargetActive]} accessibilityRole="button" accessibilityLabel={`Show ${title} chart`} accessibilityState={{ selected: chartSlide === index }}>
                <View style={[s.chartDot, chartSlide === index && s.chartDotActive]} />
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => setChartSlide((current) => (current + 1) % chartTitles.length)} style={s.chartNavButton} hitSlop={4} accessibilityRole="button" accessibilityLabel="Next chart">
            <Ionicons name="chevron-forward" size={16} color={C.textSecondary} />
          </Pressable>
        </View>
        <View style={s.chartBody}>
          <Animated.View style={[s.chartStage, { opacity: chartMotion, transform: [{ scale: chartMotion }] }]}>
          {chartSlide === 0 ? (
            periodExpenses.length === 0 ? <ChartEmpty C={C} /> : (
              <View style={s.donutWrap}>
                <View style={s.donutTouch}>
                  <Svg width={190} height={190} viewBox="0 0 190 190">
                    <Circle cx={95} cy={95} r={67} fill="none" stroke={C.hairline} strokeWidth={24} />
                    {(() => {
                      let startAngle = -90;
                      return chartSlices.map((slice, index) => {
                        const angle = sliceAngles[index] ?? 0;
                        const endAngle = startAngle + angle;
                        const opacity = selectedDescriptions.size > 0 && !selectedDescriptions.has(slice.key) ? 0.28 : 1;
                        const segment = chartSlices.length === 1 ? (
                          <Circle
                            key={slice.key}
                            cx={95}
                            cy={95}
                            r={67}
                            fill="none"
                            stroke={slice.color}
                            strokeWidth={24}
                            opacity={opacity}
                            {...sliceInteraction(slice.key)}
                          />
                        ) : (
                          <Path
                            key={slice.key}
                            d={donutSegmentPath(startAngle, endAngle)}
                            fill={slice.color}
                            stroke={C.canvas}
                            strokeWidth={2}
                            strokeLinejoin="round"
                            opacity={opacity}
                            {...sliceInteraction(slice.key)}
                          />
                        );
                        startAngle = endAngle;
                        return segment;
                      });
                    })()}
                  </Svg>
                  <Animated.View pointerEvents="none" style={[s.donutCenter, selectedSlices.length > 0 && s.donutCenterSelected, { opacity: centerScale, transform: [{ scale: centerScale }] }]}>
                    <Text style={s.centerName} numberOfLines={2} ellipsizeMode="tail">
                      {selectedSlices.length === 0 ? "TOTAL" : selectedSlices.length === 1 ? selectedSlices[0].name : `${selectedSlices.length} selected`}
                    </Text>
                    <Text style={s.centerAmount} numberOfLines={1} adjustsFontSizeToFit>{money(selectedSlices.length > 0 ? selectedAmount : total)}</Text>
                    {selectedSlices.length > 0 && <Text style={s.centerPercent}>{formatPercent(selectedAmount / total * 100)} of spending</Text>}
                  </Animated.View>
                </View>
              </View>
            )
          ) : chartSlide === 1 ? (
            cumulativeSeries.length === 0 ? <ChartEmpty C={C} /> : <CumulativeChart series={cumulativeSeries} width={chartWidth} C={C} money={money} compactMoney={compactMoney} />
          ) : chartSlide === 3 ? (
            periodExpenses.length === 0 ? <ChartEmpty C={C} /> : <WeekdayChart data={weekdayData} C={C} money={money} />
          ) : chartSlide === 4 ? (
            periodTransactions.length === 0 ? <ChartEmpty C={C} /> : <IncomeExpenseChart income={incomeExpenseTotals.income} expenses={incomeExpenseTotals.expenses} C={C} money={money} />
          ) : (
            periodExpenses.length === 0 ? <ChartEmpty C={C} /> : (
              <View style={s.dailyChartBody}>
                <View style={s.barDetail} accessibilityLiveRegion="polite">
                  <Text style={s.barDetailDate}>{selectedBar?.detail ?? "Tap a bar to see details"}</Text>
                  {selectedBar && <Text style={s.barDetailAmount}>{chartSlide === 5 ? `${selectedBar.amount} ${selectedBar.amount === 1 ? "transaction" : "transactions"}` : money(selectedBar.amount)}</Text>}
                </View>
                <BarChart
                  data={chartBarData}
                  width={chartWidth}
                  selectedKey={selectedBarKey}
                  onSelect={setSelectedBarKey}
                  C={C}
                  period={period}
                  formatValue={chartSlide === 5 ? (value) => `${value} ${value === 1 ? "transaction" : "transactions"}` : money}
                  formatAxis={chartSlide === 5 ? compactCount : compactMoney}
                />
              </View>
            )
          )}
          </Animated.View>
        </View>
      </View>

      <View style={s.filtersCard}>
        <View style={s.searchBox}>
          <Ionicons name="search-outline" size={18} color={C.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search descriptions"
            placeholderTextColor={C.textTertiary}
            style={s.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search descriptions"
          />
          {!!query && <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={18} color={C.textSecondary} /></Pressable>}
        </View>

        <View style={s.sortHeading}>
          <Text style={s.filterLabel}>Sort by</Text>
          <Text style={s.resultCount}>{filteredDescriptions.length} {filteredDescriptions.length === 1 ? "description" : "descriptions"}</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.sortOptions}>
          {([["highest", "Highest amount"], ["lowest", "Lowest amount"], ["transactions", "Most transactions"], ["recent", "Recent activity"], ["average", "Avg. expense"], ["description", "A to Z"]] as const).map(([value, label]) => (
            <Pressable key={value} onPress={() => setSortBy(value)} style={[s.sortChip, sortBy === value && s.sortChipSelected]} accessibilityRole="button" accessibilityState={{ selected: sortBy === value }}>
              <Text style={[s.sortChipText, sortBy === value && s.sortChipTextSelected]}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {selectedSlices.length > 0 && (
          <View style={s.selectionSummary}>
            <View style={s.selectionSummaryText}>
              <Text style={s.selectionSummaryLabel}>Selected total</Text>
              <Text style={s.selectionSummaryAmount} numberOfLines={1}>{money(selectedAmount)} · {selectedSlices.length} {selectedSlices.length === 1 ? "description" : "descriptions"}</Text>
            </View>
            <Pressable onPress={() => setSelectedDescriptions(new Set())} accessibilityRole="button" accessibilityLabel="Clear selected descriptions" style={s.clearSelection}>
              <Text style={s.clearSelectionText}>Clear</Text>
            </Pressable>
          </View>
        )}
      </View>
      <Text style={s.sectionTitle}>Descriptions</Text>
    </View>
  );

  return (
    <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
      {!loaded ? (
        <View style={s.loading}><ActivityIndicator size="small" color={C.accent} /><Text style={s.emptyText}>Loading spending summary...</Text></View>
      ) : <FlatList<DescriptionSummary>
        style={s.list}
        contentContainerStyle={[s.content, { paddingBottom: 64 + Math.max(insets.bottom, 8) + space.xl }]}
        data={filteredDescriptions}
        keyExtractor={(item) => item.key}
        ListHeaderComponent={header}
        ListEmptyComponent={(
          <View style={s.empty}>
            <Ionicons name="receipt-outline" size={24} color={C.textTertiary} />
            <Text style={s.emptyText}>{periodExpenses.length === 0 ? "No expenses in this period yet." : "No descriptions match these filters."}</Text>
          </View>
        )}
        renderItem={({ item }) => <DescriptionRow item={item} total={total} selected={selectedDescriptions.has(item.key)} onPress={() => toggleChartFilter(item.key)} C={C} money={money} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={5}
        contentInsetAdjustmentBehavior="automatic"
      />}
    </SafeAreaView>
  );
}

function ChartEmpty({ C }: { C: ReturnType<typeof useBudget>["colors"] }) {
  const s = useMemo(() => makeStyles(C), [C]);
  return <Text style={s.chartEmpty}>No expenses in this period yet.</Text>;
}

function WeekdayChart({ data, C, money }: {
  data: { day: string; amount: number }[];
  C: ReturnType<typeof useBudget>["colors"];
  money: (n: number) => string;
}) {
  const s = useMemo(() => makeStyles(C), [C]);
  const maxAmount = Math.max(...data.map((item) => item.amount), 1);
  const peak = data.reduce((best, item) => item.amount > best.amount ? item : best, data[0]);
  return (
    <View style={s.weekdayChart}>
      {peak?.amount > 0 && <Text style={s.weekdayInsight}>Highest spend: {peak.day} · {money(peak.amount)}</Text>}
      {data.map((item) => {
        const isPeak = item.day === peak?.day && item.amount > 0;
        return (
          <View key={item.day} style={[s.weekdayRow, isPeak && s.weekdayRowPeak]}>
            <Text style={[s.weekdayName, isPeak && s.weekdayNamePeak]}>{item.day}</Text>
            <View style={s.weekdayTrack}>
              <View style={[s.weekdayFill, { width: `${item.amount > 0 ? Math.max(2, item.amount / maxAmount * 100) : 0}%`, backgroundColor: isPeak ? C.positive : C.accent }]} />
            </View>
            <Text style={[s.weekdayAmount, isPeak && s.weekdayAmountPeak]} numberOfLines={1}>{money(item.amount)}</Text>
          </View>
        );
      })}
    </View>
  );
}

function IncomeExpenseChart({ income, expenses, C, money }: {
  income: number;
  expenses: number;
  C: ReturnType<typeof useBudget>["colors"];
  money: (n: number) => string;
}) {
  const s = useMemo(() => makeStyles(C), [C]);
  const maxAmount = Math.max(income, expenses, 1);
  const combined = income + expenses;
  const net = income - expenses;
  return (
    <View style={s.cashFlowChart}>
      <View style={s.cashFlowInsight}>
        <Ionicons name={net === 0 ? "remove-outline" : net > 0 ? "trending-up-outline" : "trending-down-outline"} size={16} color={net === 0 ? C.textSecondary : net > 0 ? C.positive : C.negative} />
        <Text style={[s.cashFlowInsightText, { color: net === 0 ? C.textSecondary : net > 0 ? C.positive : C.negative }]} numberOfLines={2}>
          {net === 0 ? "Income and expenses are even" : net > 0 ? `Income exceeds expenses by ${money(net)}` : `Expenses exceed income by ${money(Math.abs(net))}`}
        </Text>
      </View>
      {([
        { name: "Income", amount: income, color: C.positive },
        { name: "Expenses", amount: expenses, color: C.negative },
      ]).map((item) => (
        <View key={item.name} style={s.cashFlowRow}>
          <View style={s.cashFlowHeading}>
            <Text style={s.cashFlowName} numberOfLines={1}>{item.name} · {combined > 0 ? `${(item.amount / combined * 100).toFixed(0)}%` : "0%"} of flow</Text>
            <Text style={s.cashFlowAmount}>{money(item.amount)}</Text>
          </View>
          <View style={s.cashFlowTrack}>
            <View style={[s.cashFlowFill, { width: `${item.amount > 0 ? Math.max(2, item.amount / maxAmount * 100) : 0}%`, backgroundColor: item.color }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

function CumulativeChart({ series, width, C, money, compactMoney }: {
  series: CumulativeSeries[];
  width: number;
  C: ReturnType<typeof useBudget>["colors"];
  money: (n: number) => string;
  compactMoney: (n: number) => string;
}) {
  const s = useMemo(() => makeStyles(C), [C]);
  const maxValue = Math.max(...series.flatMap((item) => item.values), 1);
  const left = 48;
  const right = width - 10;
  const top = 14;
  const bottom = 138;
  const plotHeight = bottom - top;
  const xLabels = series[0]?.xLabels ?? ["", "", ""];
  return (
    <View style={s.cumulativeWrap}>
      <Svg width={width} height={174} viewBox={`0 0 ${width} 174`}>
        {[0, 1, 2, 3].map((index) => {
          const y = top + plotHeight * index / 3;
          const amount = maxValue * (1 - index / 3);
          return (
            <Fragment key={index}>
              <Line x1={left} y1={y} x2={right} y2={y} stroke={C.hairline} strokeWidth={1} />
              <SvgText x={left - 6} y={y + 3} textAnchor="end" fill={C.textTertiary} fontSize={8}>{compactMoney(amount)}</SvgText>
            </Fragment>
          );
        })}
        {series.map((item, seriesIndex) => {
          const color = seriesIndex === 0 ? C.accent : colorForIndex(seriesIndex + 1);
          const points = item.values.map((value, index) => {
            const x = left + (item.values.length <= 1 ? 0 : index / (item.values.length - 1)) * (right - left);
            const y = bottom - value / maxValue * plotHeight;
            return { x, y };
          });
          const path = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
          const last = points[points.length - 1];
          return (
            <Fragment key={item.name}>
              <Path d={path} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
              {last && <Circle cx={last.x} cy={last.y} r={3.5} fill={color} />}
            </Fragment>
          );
        })}
        <SvgText x={left} y={158} textAnchor="start" fill={C.textTertiary} fontSize={9}>{xLabels[0]}</SvgText>
        <SvgText x={(left + right) / 2} y={158} textAnchor="middle" fill={C.textTertiary} fontSize={9}>{xLabels[1]}</SvgText>
        <SvgText x={right} y={158} textAnchor="end" fill={C.textTertiary} fontSize={9}>{xLabels[2]}</SvgText>
      </Svg>
      <View style={s.cumulativeLegend}>
        {series.map((item, index) => (
          <View key={item.name} style={s.cumulativeLegendItem}>
            <View style={[s.legendDot, { backgroundColor: index === 0 ? C.accent : colorForIndex(index + 1) }]} />
            <Text style={s.cumulativeLegendText}>{item.name}: {money(item.values[item.values.length - 1] ?? 0)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function DescriptionRow({ item, total, selected, onPress, C, money }: {
  item: DescriptionSummary;
  total: number;
  selected: boolean;
  onPress: () => void;
  C: ReturnType<typeof useBudget>["colors"];
  money: (n: number) => string;
}) {
  const s = useMemo(() => makeStyles(C), [C]);
  const percent = total > 0 ? item.amount / total * 100 : 0;
  return (
    <Pressable
      onPress={onPress}
      style={[s.descriptionRow, selected && s.descriptionRowSelected]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${item.name}, ${item.count} ${item.count === 1 ? "transaction" : "transactions"}, ${money(item.amount)}, ${formatPercent(percent)}`}
    >
      <View style={s.descriptionRowTop}>
        <View style={[s.legendDot, { backgroundColor: item.color }]} />
        <View style={s.descriptionNameWrap}>
          <Text style={s.descriptionName} numberOfLines={1} ellipsizeMode="tail">{item.name}</Text>
          <Text style={s.descriptionCount}>{item.count} {item.count === 1 ? "transaction" : "transactions"}</Text>
        </View>
        <View style={s.descriptionAmountWrap}>
          <Text style={s.descriptionAmount} numberOfLines={1}>{money(item.amount)}</Text>
          <Text style={s.descriptionPercent}>{formatPercent(percent)}</Text>
        </View>
      </View>
      <View style={s.progressTrack}>
        <View style={[s.progressFill, { width: `${Math.max(1, percent)}%`, backgroundColor: item.color }]} />
      </View>
    </Pressable>
  );
}

function BarChart({ data, width, selectedKey, onSelect, C, period, formatValue, formatAxis }: {
  data: BarDatum[];
  width: number;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  C: ReturnType<typeof useBudget>["colors"];
  period: Period;
  formatValue: (amount: number) => string;
  formatAxis: (amount: number) => string;
}) {
  const maxAmount = Math.max(...data.map((item) => item.amount), 1);
  const left = 42;
  const right = width - 6;
  const baseline = 126;
  const top = 18;
  const slotWidth = (right - left) / Math.max(data.length, 1);
  const barWidth = Math.max(2, Math.min(14, slotWidth * 0.58));
  const labelEvery = Math.max(1, Math.ceil(data.length / (period === "all" ? 5 : 7)));

  return (
    <View style={{ alignItems: "center" }}>
      <View style={{ width, height: 158 }}>
      <Svg width={width} height={158} viewBox={`0 0 ${width} 158`} pointerEvents="none">
        { /* bar selection is handled by a transparent native press target over the SVG */ }
        {[0, 1, 2, 3].map((index) => {
          const y = top + (baseline - top) * index / 3;
          const value = maxAmount * (1 - index / 3);
          return (
            <Fragment key={index}>
              <Line x1={left} y1={y} x2={right} y2={y} stroke={C.hairline} strokeWidth={1} />
              <SvgText x={left - 5} y={y + 3} textAnchor="end" fill={C.textTertiary} fontSize={8}>{formatAxis(value)}</SvgText>
            </Fragment>
          );
        })}
        {data.map((item, index) => {
          const x = left + index * slotWidth;
          const barHeight = item.amount > 0 ? Math.max(2, (item.amount / maxAmount) * (baseline - top)) : 0;
          const showLabel = index === 0 || index === data.length - 1 || index % labelEvery === 0;
          const anchor = index === 0 ? "start" : index === data.length - 1 ? "end" : "middle";
          return (
            <Fragment key={item.key}>
              {barHeight > 0 && <Rect x={x + (slotWidth - barWidth) / 2} y={baseline - barHeight} width={barWidth} height={barHeight} rx={2} fill={selectedKey === item.key ? C.accent : colorForIndex(index)} />}
              {showLabel && <SvgText x={index === 0 ? x : index === data.length - 1 ? x + slotWidth : x + slotWidth / 2} y={149} textAnchor={anchor} fill={C.textTertiary} fontSize={9}>{item.label}</SvgText>}
            </Fragment>
          );
        })}
      </Svg>
      {data.map((item, index) => (
        <Pressable
          key={item.key}
          style={{ position: "absolute", left: left + index * slotWidth, top: 0, width: slotWidth, height: 158 }}
          onPress={() => onSelect(item.key)}
          accessibilityRole="button"
          accessibilityState={{ selected: selectedKey === item.key }}
          accessibilityLabel={`${item.detail}, ${formatValue(item.amount)}`}
        />
      ))}
      </View>
    </View>
  );
}

const makeStyles = (C: ReturnType<typeof useBudget>["colors"]) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.canvas },
  list: { flex: 1 },
  content: { width: "100%", maxWidth: layout.contentMaxWidth, alignSelf: "center", paddingHorizontal: SCREEN_INSET, paddingTop: space.lg, paddingBottom: space.xxxl },
  header: { gap: space.md, marginBottom: space.md },
  titleRow: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  title: { ...type.title, color: C.textPrimary },
  totalCard: { padding: space.lg, gap: space.sm, borderRadius: 20, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.surface },
  totalLabel: { fontSize: 13, fontWeight: "600", color: C.textSecondary },
  total: { fontSize: 28, lineHeight: 34, fontWeight: "700", color: C.expense, fontVariant: ["tabular-nums"] },
  periods: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
  period: { minHeight: 34, justifyContent: "center", paddingHorizontal: 11, borderRadius: 17, backgroundColor: C.canvas },
  periodActive: { backgroundColor: C.accent },
  periodText: { fontSize: 12, fontWeight: "600", color: C.textSecondary },
  periodTextActive: { color: C.onAccent },
  chartCard: { height: 350, padding: space.md, gap: space.sm, borderRadius: 18, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.surface },
  chartCardHeading: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  chartHeadingMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space.sm },
  chartIconBadge: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: C.accentSoft },
  chartHeadingText: { flex: 1, minWidth: 0, gap: 2 },
  chartTitle: { fontSize: 15, fontWeight: "700", color: C.textPrimary },
  chartPagePill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, backgroundColor: C.canvas },
  chartPage: { fontSize: 10, fontWeight: "700", color: C.textSecondary, fontVariant: ["tabular-nums"] },
  chartNavigation: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chartNavButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: C.canvas },
  chartDots: { flexDirection: "row", alignItems: "center", gap: 2 },
  chartDotTarget: { width: 20, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  chartDotTargetActive: { backgroundColor: C.accentSoft },
  chartDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.textTertiary },
  chartDotActive: { width: 15, backgroundColor: C.accent },
  chartBody: { flex: 1, minHeight: 0, alignItems: "stretch", justifyContent: "center" },
  chartStage: { flex: 1, minHeight: 0, width: "100%", alignItems: "center", justifyContent: "center", paddingHorizontal: 2, borderRadius: 14, backgroundColor: C.canvas },
  dailyChartBody: { width: "100%", alignItems: "center", gap: space.xs },
  weekdayChart: { width: "100%", gap: 4, paddingHorizontal: 4 },
  weekdayInsight: { marginBottom: 2, fontSize: 11, fontWeight: "600", color: C.textPrimary },
  weekdayRow: { height: 23, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 4, borderRadius: 7 },
  weekdayRowPeak: { backgroundColor: C.surface },
  weekdayName: { width: 62, fontSize: 11, color: C.textSecondary },
  weekdayNamePeak: { fontWeight: "700", color: C.textPrimary },
  weekdayTrack: { flex: 1, height: 5, overflow: "hidden", borderRadius: 3, backgroundColor: C.hairline },
  weekdayFill: { height: "100%", borderRadius: 3 },
  weekdayAmount: { width: 74, textAlign: "right", fontSize: 10, color: C.textPrimary, fontVariant: ["tabular-nums"] },
  weekdayAmountPeak: { fontWeight: "700" },
  cashFlowChart: { width: "100%", gap: space.lg, paddingHorizontal: space.sm },
  cashFlowInsight: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.sm, paddingVertical: 6, borderRadius: 11, backgroundColor: C.surface },
  cashFlowInsightText: { flex: 1, minWidth: 0, fontSize: 11, fontWeight: "600" },
  cashFlowRow: { gap: space.sm },
  cashFlowHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  cashFlowName: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: "600", color: C.textSecondary },
  cashFlowAmount: { maxWidth: "45%", fontSize: 14, fontWeight: "700", textAlign: "right", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  cashFlowTrack: { height: 10, overflow: "hidden", borderRadius: 5, backgroundColor: C.hairline },
  cashFlowFill: { height: "100%", borderRadius: 5 },
  chartSubtitle: { fontSize: 11, fontWeight: "600", color: C.textSecondary },
  donutWrap: { alignItems: "center", justifyContent: "center", minHeight: 190 },
  donutTouch: { position: "relative", width: 190, height: 190 },
  cumulativeWrap: { width: "100%", alignItems: "center", gap: space.xs },
  cumulativeLegend: { width: "100%", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space.sm },
  cumulativeLegendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  cumulativeLegendText: { fontSize: 11, color: C.textSecondary, fontVariant: ["tabular-nums"] },
  donutCenter: { position: "absolute", left: 42, top: 42, width: 106, height: 106, alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 53, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.canvas },
  donutCenterSelected: { borderColor: C.accentSoft, backgroundColor: C.surface },
  centerName: { maxWidth: "100%", fontSize: 12, lineHeight: 15, fontWeight: "600", textAlign: "center", color: C.textSecondary },
  centerAmount: { maxWidth: "100%", fontSize: 17, lineHeight: 21, fontWeight: "700", textAlign: "center", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  centerPercent: { fontSize: 10, textAlign: "center", color: C.textSecondary },
  descriptionRow: { marginBottom: space.sm, paddingHorizontal: space.md, paddingVertical: 11, gap: 9, borderRadius: 14, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.surface },
  descriptionRowSelected: { borderColor: C.accent, backgroundColor: C.surface },
  descriptionRowTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  descriptionNameWrap: { flex: 1, minWidth: 0, gap: 2 },
  descriptionName: { fontSize: 14, fontWeight: "600", color: C.textPrimary },
  descriptionCount: { fontSize: 11, color: C.textSecondary },
  descriptionAmountWrap: { maxWidth: "44%", alignItems: "flex-end", gap: 2 },
  descriptionAmount: { fontSize: 13, fontWeight: "600", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  descriptionPercent: { fontSize: 11, color: C.textSecondary, fontVariant: ["tabular-nums"] },
  progressTrack: { height: 3, overflow: "hidden", borderRadius: 2, backgroundColor: C.hairline },
  progressFill: { height: "100%", borderRadius: 2 },
  chartEmpty: { minHeight: 120, textAlign: "center", textAlignVertical: "center", fontSize: 13, color: C.textSecondary },
  barDetail: { minHeight: 28, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 },
  barDetailDate: { flex: 1, minWidth: 0, fontSize: 12, color: C.textSecondary },
  barDetailAmount: { fontSize: 13, fontWeight: "700", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  filtersCard: { padding: space.md, gap: space.sm, borderRadius: 18, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.surface },
  searchBox: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.canvas },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 8, color: C.textPrimary, fontSize: 14 },
  filterLabel: { fontSize: 12, fontWeight: "600", color: C.textSecondary },
  sortHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  resultCount: { fontSize: 12, color: C.textTertiary },
  sortOptions: { flexDirection: "row", gap: 7, paddingRight: 2 },
  selectionSummary: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, paddingHorizontal: space.sm, paddingVertical: 9, borderRadius: 11, backgroundColor: C.canvas },
  selectionSummaryText: { flex: 1, minWidth: 0, gap: 2 },
  selectionSummaryLabel: { fontSize: 11, fontWeight: "600", color: C.textSecondary },
  selectionSummaryAmount: { fontSize: 13, fontWeight: "700", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  clearSelection: { minHeight: 36, justifyContent: "center", paddingHorizontal: 10, borderRadius: 10 },
  clearSelectionText: { fontSize: 12, fontWeight: "700", color: C.accent },
  sortChip: { minHeight: 32, justifyContent: "center", paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.canvas },
  sortChipSelected: { borderColor: C.accent, backgroundColor: C.accent },
  sortChipText: { fontSize: 12, fontWeight: "600", color: C.textSecondary },
  sortChipTextSelected: { color: C.onAccent },
  sectionTitle: { marginTop: space.xs, fontSize: 16, fontWeight: "700", color: C.textPrimary },
  syncError: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, padding: space.md, borderRadius: 12, backgroundColor: C.surface },
  syncErrorText: { flex: 1, minWidth: 180, fontSize: 12, color: C.textSecondary },
  retryText: { fontSize: 12, fontWeight: "700", color: C.accent },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md, backgroundColor: C.canvas },
  empty: { minHeight: 130, alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 16, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.surface },
  emptyText: { paddingHorizontal: space.md, textAlign: "center", fontSize: 14, color: C.textSecondary },
});
