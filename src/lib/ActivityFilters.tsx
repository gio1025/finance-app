import { Ionicons } from "@expo/vector-icons";
import { memo, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import type { SavedDescription } from "./budget";
import { showDate, useBudget } from "./budget";
import { DateField } from "./Pickers";
import { Chip } from "./ui";
import { layout, space } from "./theme";

export type DatePreset = "all" | "today" | "last7" | "thisMonth" | "lastMonth" | "custom";
type Props = {
  fromDate: string;
  toDate: string;
  datePreset: DatePreset;
  type: "all" | "income" | "expense";
  description: string[];
  savedDescriptions: SavedDescription[];
  allDescriptions: { value: string; name: string; type: "income" | "expense" }[];
  onDatePresetChange: (value: DatePreset) => void;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
  onTypeChange: (value: Props["type"]) => void;
  onDescriptionChange: (value: string) => void;
  onCreatedFromDateChange: (value: string) => void;
  onCreatedToDateChange: (value: string) => void;
  createdFromDate: string;
  createdToDate: string;
  onClear: () => void;
  onDescriptionsClear: () => void;
};

type Dropdown = "descriptions" | "type" | null;
const DATE_PRESET_LABELS: Record<Exclude<DatePreset, "all" | "custom">, string> = {
  today: "Today",
  last7: "Last 7 days",
  thisMonth: "This month",
  lastMonth: "Last month",
};

function ActivityFilters({
  fromDate,
  toDate,
  datePreset,
  type,
  description,
  savedDescriptions,
  allDescriptions,
  onDatePresetChange,
  onFromDateChange,
  onToDateChange,
  onTypeChange,
  onDescriptionChange,
  onCreatedFromDateChange,
  onCreatedToDateChange,
  createdFromDate,
  createdToDate,
  onClear,
  onDescriptionsClear,
}: Props) {
  const { colors: C } = useBudget();
  const s = useMemo(() => makeStyles(C), [C]);
  const { width } = useWindowDimensions();
  const stackFields = width < 360;
  const [dropdown, setDropdown] = useState<Dropdown>(null);
  const [expanded, setExpanded] = useState(false);
  const [allDescriptionsOpen, setAllDescriptionsOpen] = useState(false);
  const [allDescSearch, setAllDescSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const invalidRange = !!fromDate && !!toDate && fromDate > toDate;
  const typeName = type === "all" ? "All types" : type === "income" ? "Income" : "Expense";
  const filteredAllDescriptions = allDescriptions.filter((d) =>
    d.name.toLocaleLowerCase().includes(allDescSearch.toLocaleLowerCase())
  );
  const activeFilterCount =
    Number(datePreset !== "all") +
    Number(type !== "all") +
    description.length +
    Number(!!createdFromDate) +
    Number(!!createdToDate);
  const filterSummary = [
    datePreset === "custom" && (fromDate || toDate)
      ? `${fromDate ? showDate(fromDate) : "Any date"} – ${toDate ? showDate(toDate) : "Any date"}`
      : datePreset !== "all" && datePreset !== "custom"
        ? DATE_PRESET_LABELS[datePreset]
        : "",
    type !== "all" ? typeName : "",
    description.length > 0
      ? `Description: ${description.map((value) => {
          const option = allDescriptions.find((item) => item.value === value);
          return option ? `${option.name} (${option.type})` : value;
        }).join(", ")}`
      : "",
    (createdFromDate || createdToDate) &&
      `Added ${createdFromDate ? showDate(createdFromDate) : "Any date"} – ${createdToDate ? showDate(createdToDate) : "Any date"}`,
  ].filter(Boolean);

  const options = savedDescriptions.map((saved) => ({
    key: saved.id,
    value: saved.name,
    label: saved.name,
    kind: saved.type === "both" ? "Both" : saved.type === "income" ? "Income" : "Expense",
  }));

  const select = (value: string) => {
    if (dropdown === "descriptions") {
      onDescriptionChange(value);
      // Keep dropdown open for multi-select
    }
  };

  return (
    <View style={s.card}>
      <View style={s.searchRow}>
        <View style={[s.search, s.searchMain]}>
          <Ionicons name="search-outline" size={18} color={C.textSecondary} />
          <TextInput
            style={s.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={() => {
              if (searchQuery.trim()) {
                onDescriptionChange(searchQuery.trim());
                setSearchQuery("");
              }
            }}
            placeholder="Search"
            placeholderTextColor={C.textTertiary}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search transactions"
          />
          {description.length > 0 && (
            <Pressable onPress={onDescriptionsClear} hitSlop={8} accessibilityLabel="Clear description search">
              <Ionicons name="close-circle" size={18} color={C.textSecondary} />
            </Pressable>
          )}
        </View>
        <Pressable
          style={s.savedButton}
          onPress={() => setDropdown("descriptions")}
          disabled={savedDescriptions.length === 0}
          accessibilityRole="button"
          accessibilityState={{ disabled: savedDescriptions.length === 0 }}
          accessibilityLabel="Choose a saved description to search"
        >
          <Ionicons name="bookmark-outline" size={18} color={savedDescriptions.length ? C.accent : C.textTertiary} />
        </Pressable>
        <Pressable
          style={s.savedButton}
          onPress={() => {
            setDropdown(null);
            setAllDescriptionsOpen(true);
          }}
          disabled={allDescriptions.length === 0}
          accessibilityRole="button"
          accessibilityState={{ disabled: allDescriptions.length === 0 }}
          accessibilityLabel="Choose from all transaction descriptions"
        >
          <Ionicons name="list-outline" size={18} color={allDescriptions.length ? C.accent : C.textTertiary} />
        </Pressable>
        <Pressable
          style={[s.filterToggle, activeFilterCount > 0 && s.filterToggleActive]}
          onPress={() => setExpanded((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ expanded, disabled: false }}
          accessibilityLabel={`Advanced filters${activeFilterCount ? `, ${activeFilterCount} active` : ""}`}
        >
          <Ionicons name="options-outline" size={18} color={activeFilterCount ? C.onAccent : C.textPrimary} />
          {activeFilterCount > 0 && <Text style={s.filterBadge}>{activeFilterCount}</Text>}
        </Pressable>
      </View>

      {filterSummary.length > 0 && (
        <View style={s.summaryRow}>
          <Text style={s.summary} numberOfLines={2}>{filterSummary.join("  ·  ")}</Text>
          <Pressable onPress={onClear} accessibilityRole="button">
            <Text style={s.clear}>Clear</Text>
          </Pressable>
        </View>
      )}

      {expanded && (
        <View style={s.advanced}>
          <View style={s.field}>
            <Text style={s.label}>Transaction date</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.presets}>
              {([
                ["all", "Any time"],
                ["today", "Today"],
                ["last7", "Last 7 days"],
                ["thisMonth", "This month"],
                ["lastMonth", "Last month"],
                ["custom", "Custom range"],
              ] as const).map(([value, label]) => (
                <Chip
                  key={value}
                  label={label}
                  selected={datePreset === value}
                  onPress={() => onDatePresetChange(value)}
                />
              ))}
            </ScrollView>
            {datePreset === "custom" && (
              <View style={s.customRange}>
                <View style={[s.dateRow, stackFields && s.stackedDateFields]}>
                  <View style={[s.dateField, !stackFields && s.dateFieldWide]}>
                    <Text style={s.hint}>From</Text>
                    <View style={s.dateControl}>
                      <DateField value={fromDate} onChange={onFromDateChange} compact />
                    </View>
                  </View>
                  <View style={[s.dateField, !stackFields && s.dateFieldWide]}>
                    <Text style={s.hint}>To</Text>
                    <View style={s.dateControl}>
                      <DateField value={toDate} onChange={onToDateChange} compact />
                    </View>
                  </View>
                </View>
                {!!(fromDate || toDate) && (
                  <Pressable
                    style={s.clearRange}
                    onPress={() => {
                      onFromDateChange("");
                      onToDateChange("");
                    }}
                    accessibilityRole="button"
                  >
                    <Ionicons name="close-circle-outline" size={16} color={C.accent} />
                    <Text style={s.clearRangeText}>Clear date range</Text>
                  </Pressable>
                )}
              </View>
            )}
            {invalidRange && <Text style={s.error}>The start date must be on or before the end date.</Text>}
          </View>

          <View style={s.field}>
            <Text style={s.label}>Added on</Text>
            <View style={[s.dateRow, stackFields && s.stackedDateFields]}>
              <View style={[s.dateField, !stackFields && s.dateFieldWide]}>
                <Text style={s.hint}>From</Text>
                <View style={s.dateControl}>
                  <DateField value={createdFromDate} onChange={onCreatedFromDateChange} compact />
                </View>
              </View>
              <View style={[s.dateField, !stackFields && s.dateFieldWide]}>
                <Text style={s.hint}>To</Text>
                <View style={s.dateControl}>
                  <DateField value={createdToDate} onChange={onCreatedToDateChange} compact />
                </View>
              </View>
            </View>
            {!!(createdFromDate || createdToDate) && (
              <Pressable
                style={s.clearRange}
                onPress={() => {
                  onCreatedFromDateChange("");
                  onCreatedToDateChange("");
                }}
                accessibilityRole="button"
              >
                <Ionicons name="close-circle-outline" size={16} color={C.accent} />
                <Text style={s.clearRangeText}>Clear added date range</Text>
              </Pressable>
            )}
            {!!createdFromDate && !!createdToDate && createdFromDate > createdToDate && (
              <Text style={s.error}>The start date must be on or before the end date.</Text>
            )}
          </View>

          <View style={[s.dropdownRow, stackFields && s.stackedFields]}>
            <View style={[s.field, s.fieldFlexible, s.typeField]}>
              <Text style={s.label}>Transaction type</Text>
              <Pressable
                style={s.dropdown}
                onPress={() => setDropdown((current) => current === "type" ? null : "type")}
                accessibilityRole="button"
                accessibilityLabel={`Transaction type: ${typeName}`}
                accessibilityState={{ expanded: dropdown === "type" }}
              >
                <Text style={s.dropdownText} numberOfLines={1}>{typeName}</Text>
                <Ionicons name={dropdown === "type" ? "chevron-up" : "chevron-down"} size={18} color={C.textSecondary} />
              </Pressable>
              {dropdown === "type" && (
                <View style={s.dropdownOptions} accessibilityLabel="Transaction type options">
                  {([ ["all", "All types"], ["income", "Income"], ["expense", "Expense"] ] as const).map(([value, label]) => {
                    const selected = value === type;
                    return (
                      <Pressable
                        key={value}
                        style={s.option}
                        onPress={() => {
                          onTypeChange(value);
                          setDropdown(null);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[s.optionText, selected && s.optionSelected]}>{label}</Text>
                        {selected && <Ionicons name="checkmark" size={20} color={C.accent} />}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          </View>
        </View>
      )}

      <Modal
        visible={dropdown === "descriptions"}
        transparent
        animationType="fade"
        onRequestClose={() => setDropdown(null)}
      >
        <Pressable style={s.backdrop} onPress={() => setDropdown(null)}>
          <Pressable style={s.menu} onPress={() => {}}>
            <Text style={s.menuTitle}>Saved descriptions</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              {options.map((option) => {
                const selected = description.includes(option.value);
                return (
                  <Pressable
                    key={option.key ?? option.value}
                    style={s.option}
                    onPress={() => select(option.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <View style={s.optionLabels}>
                      <Text style={[s.optionText, selected && s.optionSelected]} numberOfLines={1}>{option.label}</Text>
                      {!!option.kind && <Text style={s.optionKind}>{option.kind}</Text>}
                    </View>
                    {selected && <Ionicons name="checkmark" size={20} color={C.accent} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={allDescriptionsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAllDescriptionsOpen(false)}
      >
        <Pressable style={s.backdrop} onPress={() => setAllDescriptionsOpen(false)}>
          <Pressable style={s.menu} onPress={() => {}}>
            <View style={s.modalHeader}>
              <Text style={s.menuTitle}>All descriptions</Text>
            </View>
            <View style={s.searchBar}>
              <Ionicons name="search-outline" size={18} color={C.textSecondary} />
              <TextInput
                style={s.searchInput}
                value={allDescSearch}
                onChangeText={setAllDescSearch}
                placeholder="Search descriptions"
                placeholderTextColor={C.textTertiary}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel="Search descriptions"
              />
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {filteredAllDescriptions.map((desc) => {
                const selected = description.includes(desc.value);
                return (
                  <Pressable
                    key={desc.value}
                    style={s.option}
                    onPress={() => onDescriptionChange(desc.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${desc.name}, ${desc.type}`}
                  >
                    <View style={s.optionLabels}>
                      <Text style={[s.optionText, selected && s.optionSelected]} numberOfLines={1}>{desc.name}</Text>
                      <Text style={s.optionKind}>{desc.type === "income" ? "Income" : "Expense"}</Text>
                    </View>
                    {selected && <Ionicons name="checkmark" size={20} color={C.accent} />}
                  </Pressable>
                );
              })}
              {filteredAllDescriptions.length === 0 && (
                <View style={s.emptyWrap}>
                  <Text style={s.emptyText}>No descriptions match.</Text>
                </View>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const makeStyles = (C: ReturnType<typeof useBudget>["colors"]) =>
  StyleSheet.create({
    card: {
      position: "relative",
      zIndex: 20,
      elevation: 20,
      padding: 8,
      marginBottom: 0,
      gap: 10,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: "#464B44",
      backgroundColor: C.surface,
    },
    searchRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    searchMain: { flex: 1 },
    modalHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: 4,
      marginBottom: 6,
    },
    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 4,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: "#464B44",
      backgroundColor: C.surface,
    },
    emptyWrap: {
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 24,
    },
    emptyText: { fontSize: 14, color: C.textSecondary },
    filterToggle: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 10,
      borderWidth: 1,
      borderColor: "#464B44",
      backgroundColor: C.canvas,
    },
    filterToggleActive: { backgroundColor: C.accent, borderColor: C.accent },
    filterBadge: {
      position: "absolute",
      top: 2,
      right: 2,
      minWidth: 15,
      height: 15,
      borderRadius: 8,
      textAlign: "center",
      lineHeight: 15,
      overflow: "hidden",
      color: C.accent,
      backgroundColor: C.onAccent,
      fontSize: 10,
      fontWeight: "700",
    },
    summaryRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    summary: { flex: 1, fontSize: 12, color: C.textSecondary },
    advanced: { gap: space.xl, paddingTop: 4 },
    title: { fontSize: 15, fontWeight: "700", color: C.textPrimary },
    clear: { fontSize: 13, fontWeight: "600", color: C.accent },
    field: { minWidth: 0, gap: 8 },
    fieldFlexible: { flex: 1 },
    label: { fontSize: 12, fontWeight: "600", color: C.textSecondary },
    hint: { fontSize: 11, color: C.textSecondary },
    dateRow: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
    customRange: {
      padding: 10,
      gap: space.md,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: "#464B44",
      backgroundColor: C.canvas,
      shadowColor: C.ink,
      shadowOffset: { width: 0, height: 5 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
    },
    stackedFields: { flexDirection: "column" },
    stackedDateFields: { flexDirection: "column", alignItems: "stretch" },
    dateField: { minWidth: 0, gap: 8 },
    dateFieldWide: { flex: 1 },
    dateControl: { width: "100%", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
    clearRange: { flexDirection: "row", alignItems: "center", alignSelf: "flex-end", gap: 4 },
    clearRangeText: { fontSize: 12, fontWeight: "600", color: C.accent },
    dropdownRow: { flexDirection: "row", gap: 8 },
    typeField: { position: "relative", zIndex: 20 },
    dropdown: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: "#464B44",
      backgroundColor: C.canvas,
    },
    dropdownText: { flex: 1, minWidth: 0, fontSize: 14, color: C.textPrimary },
    dropdownOptions: {
      position: "absolute",
      top: 70,
      left: 0,
      right: 0,
      zIndex: 30,
      elevation: 8,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: "#464B44",
      backgroundColor: C.canvas,
    },
    search: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: "#464B44",
      backgroundColor: C.canvas,
    },
    searchInput: { flex: 1, minWidth: 0, paddingVertical: 8, fontSize: 15, color: C.textPrimary },
    savedButton: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 10,
      borderWidth: 1,
      borderColor: "#464B44",
      backgroundColor: C.canvas,
    },
    presets: { flexDirection: "row", gap: 8, paddingRight: 2 },
    error: { fontSize: 12, color: C.negative },
    backdrop: {
      flex: 1,
      justifyContent: "center",
      padding: 24,
      backgroundColor: "rgba(0,0,0,0.5)",
    },
    menu: {
      maxHeight: "70%",
      width: "100%",
      maxWidth: layout.dialogMaxWidth,
      alignSelf: "center",
      padding: 16,
      borderRadius: 18,
      backgroundColor: C.surface,
    },
    menuTitle: { marginBottom: 8, fontSize: 17, fontWeight: "700", color: C.textPrimary },
    option: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: "#464B44",
    },
    optionLabels: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
    optionText: { flex: 1, minWidth: 0, fontSize: 15, color: C.textPrimary },
    optionKind: { fontSize: 12, fontWeight: "600", color: C.textSecondary },
    optionSelected: { fontWeight: "700", color: C.accent },
  });

export default memo(ActivityFilters);
