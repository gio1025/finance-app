import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Entry, Palette, RecurringFrequency, Tag, showCreatedAt, showDate } from "./budget";
import { type } from "./theme";

// Styles are built once per palette, not once per row
const cache = new WeakMap<Palette, ReturnType<typeof makeStyles>>();
const getStyles = (C: Palette) => {
  let s = cache.get(C);
  if (!s) {
    s = makeStyles(C);
    cache.set(C, s);
  }
  return s;
};

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const timeCache = new Map<string, string>();
const showTime = (time: string) => {
  let v = timeCache.get(time);
  if (!v) {
    v = timeFmt.format(new Date(2000, 0, 1, +time.slice(0, 2), +time.slice(3, 5)));
    timeCache.set(time, v);
  }
  return v;
};

type Props = {
  item: Entry;
  tag?: Tag;
  C: Palette;
  money: (n: number) => string;
  spoken: (n: number) => string;
  recurrence?: RecurringFrequency;
  onMenu?: (e: Entry) => void;
  compact?: boolean;
  transaction?: boolean;
  hideDivider?: boolean;
};

const TILE = 32;
const activityDateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const activityTimeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

function EntryRow({
  item,
  tag,
  C,
  money,
  spoken,
  recurrence,
  onMenu,
  compact = false,
  transaction = false,
  hideDivider = false,
}: Props) {
  const s = getStyles(C);
  const isIncome = item.type === "income";
  const hasTitle = item.title.trim().length > 0;
  const label = hasTitle
    ? [item.title.trim(), tag?.name].filter(Boolean).join(" · ")
    : tag?.name ?? (isIncome ? "Income" : "Expense");
  const legacySub = [
    item.time ? showTime(item.time) : null,
    recurrence ? `Repeats ${recurrence}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const sign = isIncome ? "+" : "−";

  const compactDate = item.date ? new Date(`${item.date}T00:00:00`) : new Date(item.createdAt);
  const transactionSub = [
    item.time ? showTime(item.time) : null,
    recurrence ? `${recurrence[0].toLocaleUpperCase()}${recurrence.slice(1)}` : null,
  ].filter(Boolean).join(" · ");
  const createdLabel = transaction
    ? `${activityDateFmt.format(new Date(item.createdAt))}, ${activityTimeFmt.format(new Date(item.createdAt))}`
    : showCreatedAt(item.createdAt);
  const compactSub = [
    activityDateFmt.format(compactDate),
    item.time ? showTime(item.time) : activityTimeFmt.format(new Date(item.createdAt)),
  ].join(" · ");
  const sub = compact ? compactSub : transaction ? transactionSub : legacySub;

  return (
    <View>
      <View style={[s.row, transaction && s.transactionRow]}>
        <View
          style={[s.content, transaction && s.transactionContent]}
          accessible
          accessibilityLabel={`${isIncome ? "Income" : "Expense"}, ${label}, ${
            isIncome ? "plus" : "minus"
          } ${spoken(item.amount)}${sub ? `, ${sub}` : ""}`}
        >
          <View
            style={[
              s.tile,
              transaction && s.transactionTile,
              { backgroundColor: transaction
                ? isIncome ? "#3C4D40" : "#50463F"
                : isIncome ? C.incomeSoft : C.expenseSoft },
            ]}
          >
            <Ionicons
              name={isIncome ? "wallet-outline" : "receipt-outline"}
              size={transaction ? 20 : 18}
              color={isIncome ? C.positive : C.negative}
            />
          </View>
          <View style={s.text}>
            <Text style={[s.title, transaction && s.transactionTitle]} numberOfLines={compact || transaction ? 1 : 2}>
              {label}
            </Text>
            {!!sub && <Text style={[s.meta, transaction && s.transactionMeta]}>{sub}</Text>}
            {!compact && !transaction && !!item.date && (
              <Text style={s.meta}>On {showDate(item.date)}</Text>
            )}
            {!compact && !!item.createdAt && (
              <Text style={[s.meta, transaction && s.transactionAddedMeta]} numberOfLines={1}>
                Added {createdLabel}
              </Text>
            )}
          </View>
          <Text style={[s.amount, transaction && s.transactionAmount, { color: isIncome ? C.positive : C.negative }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {sign}
            {money(item.amount)}
          </Text>
        </View>
        {onMenu && (
          <Pressable
            onPress={() => onMenu(item)}
            style={[s.menuButton, transaction && s.transactionMenuButton]}
            accessibilityRole="button"
            accessibilityLabel={`Actions for ${label}`}
          >
            <Ionicons name="ellipsis-vertical" size={20} color={C.textSecondary} />
          </Pressable>
        )}
      </View>
      {!hideDivider && <View style={[s.divider, transaction && s.transactionDivider]} />}
    </View>
  );
}

export default memo(EntryRow);

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", minHeight: 60 },
    content: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 60,
      paddingVertical: 12,
    },
    transactionRow: { minHeight: 88, alignItems: "center" },
    transactionContent: { minHeight: 88, paddingVertical: 14, gap: 8 },
    menuButton: {
      width: 40,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    transactionMenuButton: { width: 40, height: 44 },
    tile: {
      width: TILE,
      height: TILE,
      borderRadius: 8,
      backgroundColor: C.surfaceElevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: C.hairline,
      alignItems: "center",
      justifyContent: "center",
    },
    transactionTile: { width: 40, height: 40, borderRadius: 13, borderWidth: 0 },
    text: { flex: 1 },
    title: { ...type.rowTitle, color: C.textPrimary },
    meta: { ...type.meta, color: C.textSecondary, marginTop: 2 },
    transactionTitle: { fontSize: 15, fontWeight: "600" },
    transactionMeta: { fontSize: 12 },
    transactionAddedMeta: { fontSize: 11 },
    amount: { ...type.amount, color: C.textPrimary },
    transactionAmount: { fontSize: 15, fontWeight: "700" },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: C.hairline,
      marginLeft: TILE + 12,
    },
    transactionDivider: { marginLeft: 60 },
  });
