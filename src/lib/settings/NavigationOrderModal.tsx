import { Ionicons } from "@expo/vector-icons";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { NavItem, useNavigationPreferences } from "../navigationPreferences";
import { Palette, useBudget } from "../budget";
import { layout } from "../theme";

const NAV_LABELS: Record<NavItem, string> = {
  index: "Home",
  transactions: "Transactions",
  summary: "Spending summary",
  add: "Add transaction",
  savings: "Savings",
};

interface Props {
  visible: boolean;
  onClose: () => void;
}

export default function NavigationOrderModal({ visible, onClose }: Props) {
  const { colors: C } = useBudget();
  const { order: navOrder, move: moveNavItem } = useNavigationPreferences();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= layout.desktopBreakpoint;
  const s = useStyles(C, desktop);

  return (
    <Modal
      visible={visible}
      transparent
      animationType={desktop ? "fade" : "slide"}
      onRequestClose={onClose}
    >
      <Pressable style={[s.backdrop, desktop && s.desktopModalBackdrop]} onPress={onClose}>
        <Pressable style={[s.entryPickerSheet, desktop && s.desktopModalSheet]} onPress={() => {}}>
          <View style={s.grabber} />
          <View style={s.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={s.sheetTitle}>Navigation order</Text>
              <Text style={s.descriptionSubtitle}>Choose the order of tabs on your device.</Text>
            </View>
            <Pressable
              onPress={onClose}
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
  );
}

const useStyles = (C: Palette, desktop: boolean) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
    desktopModalBackdrop: { justifyContent: "center", alignItems: "center", padding: 24 },
    entryPickerSheet: {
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
    descriptionSubtitle: { marginTop: 3, fontSize: 13, color: C.muted },
    navOrderSheetList: { paddingHorizontal: 20, paddingBottom: 16 },
    navOrderRow: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: C.line,
    },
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
  });
