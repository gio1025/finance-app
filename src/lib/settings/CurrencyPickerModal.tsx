import { Ionicons } from "@expo/vector-icons";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import React from "react";
import { CURRENCIES, Palette, useBudget } from "../budget";
import { layout } from "../theme";

interface Props {
  visible: boolean;
  onClose: () => void;
  onPick: (code: string) => void;
  currentCurrency: string;
}

export default function CurrencyPickerModal({ visible, onClose, onPick, currentCurrency }: Props) {
  const { colors: C, isDark } = useBudget();
  const s = useStyles(C);
  const [query, setQuery] = React.useState("");

  const results = React.useMemo(() => {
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

  return (
    <Modal
      visible={visible}
      transparent
      animationType={Platform.OS === "web" ? "fade" : "slide"}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable style={[s.backdrop, s.desktopModalBackdrop]} onPress={onClose}>
          <Pressable style={[s.sheet, s.desktopModalSheet]} onPress={() => {}}>
            <View style={s.grabber} />
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle}>Choose currency</Text>
              <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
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
                  {/* eslint-disable-next-line react/no-unescaped-entities */}
                  <Text style={s.emptyText}>No currency found for "{query.trim()}".</Text>
                </View>
              }
              renderItem={({ item }) => {
                const active = item.code === currentCurrency;
                return (
                  <Pressable
                    onPress={() => onPick(item.code)}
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
  );
}

const useStyles = (C: Palette) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
    desktopModalBackdrop: { justifyContent: "center", alignItems: "center", padding: 24 },
    sheet: {
      height: "80%",
      backgroundColor: C.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: C.line,
      paddingBottom: 20,
    },
    desktopModalSheet: {
      width: "100%",
      maxWidth: layout.dialogMaxWidth,
      maxHeight: "85%",
      alignSelf: "center",
      borderRadius: 24,
    },
    grabber: {
      alignSelf: "center",
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: C.muted,
      opacity: 0.6,
      marginTop: 10,
    },
    sheetHead: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: 20,
      paddingTop: 14,
      paddingBottom: 12,
    },
    sheetTitle: { fontSize: 19, fontWeight: "700", color: C.ink },
    search: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: C.bg,
      borderWidth: 1,
      borderColor: C.line,
      borderRadius: 14,
      marginHorizontal: 20,
      marginBottom: 12,
      paddingHorizontal: 14,
      height: 48,
    },
    searchInput: { flex: 1, fontSize: 17, color: C.ink, height: 48 },
    emptyWrap: { alignItems: "center", gap: 10, paddingVertical: 40, paddingHorizontal: 20 },
    emptyText: { fontSize: 15, color: C.muted, textAlign: "center" },
    currencyRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 14,
      paddingHorizontal: 20,
      borderTopWidth: 1,
      borderTopColor: C.line,
    },
    flag: { fontSize: 28 },
    currencyName: { fontSize: 17, fontWeight: "600", color: C.ink },
    currencySub: { fontSize: 13, color: C.muted, marginTop: 2 },
    symbol: { fontSize: 19, fontWeight: "700", color: C.ink, minWidth: 34, textAlign: "right" },
  });
