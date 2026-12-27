import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../lib/auth/AuthContext";
import { parseAmount, useBudget } from "../../lib/budget";
import type { Palette } from "../../lib/budget";
import { SavingsGoal, useSavings } from "../../lib/savings";
import { layout, SCREEN_INSET, space, type } from "../../lib/theme";
import { EmptyState, PageHeader, ProgressTrack, SectionHeader } from "../../lib/ui";

const pesoFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const amountInputFormatter = new Intl.NumberFormat("en-PH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const MAX_AMOUNT = 9_999_999_999.99;

function peso(amount: number) {
  return pesoFormatter.format(amount);
}

function parseMoneyInput(input: string) {
  const parsed = parseAmount(input);
  return Number.isFinite(parsed) ? Math.round((parsed + Number.EPSILON) * 100) / 100 : NaN;
}

function groupMoneyInput(input: string) {
  const normalized = input.replace(/[^\d.]/g, "");
  const decimalPosition = normalized.indexOf(".");
  const whole = decimalPosition === -1 ? normalized : normalized.slice(0, decimalPosition);
  const fraction = decimalPosition === -1 ? "" : normalized.slice(decimalPosition + 1).replace(/\./g, "").slice(0, 2);
  const groupedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decimalPosition === -1 ? groupedWhole : `${groupedWhole}.${fraction}`;
}

function formatMoneyInput(input: string) {
  const parsed = parseMoneyInput(input);
  return Number.isFinite(parsed) ? amountInputFormatter.format(parsed) : input;
}

type FormMode =
  | { kind: "goal"; goal: SavingsGoal | null }
  | { kind: "movement"; goal: SavingsGoal; direction: "add" | "withdraw" };

export default function Savings() {
  const { colors: C } = useBudget();
  const { user } = useAuth();
  const {
    goals,
    loaded,
    error,
    availableBalance,
    refresh,
    createGoal,
    updateGoal,
    moveMoney,
    deleteGoal,
  } = useSavings();
  const s = useMemo(() => makeStyles(C), [C]);
  const [formMode, setFormMode] = useState<FormMode | null>(null);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const totalSaved =
    goals.reduce((sum, goal) => sum + Math.round(goal.savedAmount * 100), 0) / 100;

  const openGoalForm = (goal: SavingsGoal | null) => {
    setName(goal?.name ?? "");
    setTarget(goal?.target === null || goal?.target === undefined ? "" : String(goal.target));
    setAmount("");
    setFormError("");
    setFormMode({ kind: "goal", goal });
  };

  const openMovementForm = (goal: SavingsGoal, direction: "add" | "withdraw") => {
    setAmount("");
    setFormError("");
    setFormMode({ kind: "movement", goal, direction });
  };

  const saveForm = async () => {
    if (!formMode) return;
    setFormError("");

    if (formMode.kind === "goal") {
      const cleanName = name.trim();
      const targetAmount = target.trim() ? parseMoneyInput(target) : null;
      if (!cleanName) {
        setFormError("Enter a name for this goal.");
        return;
      }
      if (
        targetAmount !== null &&
        (!Number.isFinite(targetAmount) || targetAmount <= 0 || targetAmount > MAX_AMOUNT)
      ) {
        setFormError("Enter a target greater than zero, or leave it blank.");
        return;
      }

      setBusy(true);
      try {
        const input = { name: cleanName, target: targetAmount };
        if (formMode.goal) await updateGoal(formMode.goal.id, input);
        else await createGoal(input);
        setFormMode(null);
      } catch (saveError) {
        setFormError(saveError instanceof Error ? saveError.message : "Couldn't save this goal.");
      } finally {
        setBusy(false);
      }
      return;
    }

    const parsedAmount = parseMoneyInput(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > MAX_AMOUNT) {
      setFormError("Enter an amount greater than zero.");
      return;
    }
    if (formMode.direction === "add" && parsedAmount > availableBalance) {
      setFormError(`You can add up to ${peso(Math.max(0, availableBalance))}.`);
      return;
    }
    if (formMode.direction === "withdraw" && parsedAmount > formMode.goal.savedAmount) {
      setFormError(`This goal holds ${peso(formMode.goal.savedAmount)}.`);
      return;
    }

    setBusy(true);
    try {
      await moveMoney(
        formMode.goal.id,
        formMode.direction === "add" ? parsedAmount : -parsedAmount
      );
      setFormMode(null);
    } catch (moveError) {
      setFormError(moveError instanceof Error ? moveError.message : "Couldn't move this money.");
    } finally {
      setBusy(false);
    }
  };

  const removeGoal = (goal: SavingsGoal) => {
    const message = `Deleting “${goal.name}” will return ${peso(goal.savedAmount)} to your available balance and permanently remove its movement history.`;
    const confirmed = () => {
      setDeletingId(goal.id);
      void deleteGoal(goal.id)
        .then((released) => {
          if (Platform.OS === "web" && typeof window !== "undefined") {
            window.alert(`${peso(released)} returned to your available balance.`);
          } else {
            Alert.alert("Goal deleted", `${peso(released)} returned to your available balance.`);
          }
        })
        .catch((deleteError: unknown) => {
          const text = deleteError instanceof Error ? deleteError.message : "Couldn't delete this goal.";
          if (Platform.OS === "web" && typeof window !== "undefined") window.alert(text);
          else Alert.alert("Couldn't delete goal", text);
        })
        .finally(() => setDeletingId(null));
    };

    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (window.confirm(message)) confirmed();
      return;
    }
    Alert.alert("Delete savings goal?", message, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete goal", style: "destructive", onPress: confirmed },
    ]);
  };

  const signedOut = !user;

  return (
    <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <PageHeader
          title="Savings"
          style={s.header}
          action={
            <Pressable
              style={[s.addGoalButton, signedOut && s.disabled]}
              onPress={() => openGoalForm(null)}
              disabled={signedOut}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={18} color={C.onAccent} />
              <Text style={s.addGoalText}>New goal</Text>
            </Pressable>
          }
        />

        <View style={s.summaryCard}>
          <View style={s.summaryIcon}>
            <Ionicons name="wallet-outline" size={23} color={C.accent} />
          </View>
          <View style={s.summaryText}>
            <Text style={s.summaryLabel}>Total saved</Text>
            <Text style={s.summaryAmount}>{peso(totalSaved)}</Text>
            <Text style={s.availableLabel}>
              {loaded
                ? `Available balance · ${peso(availableBalance)}`
                : error ? "Available balance · Unavailable" : "Available balance · Loading"}
            </Text>
          </View>
        </View>

        {signedOut ? (
          <EmptyState
            icon="lock-closed-outline"
            text="Sign in to create and sync savings goals across your devices."
          />
        ) : error ? (
          <View style={s.errorCard}>
            <Ionicons name="alert-circle-outline" size={24} color={C.negative} />
            <Text style={s.errorText}>{error}</Text>
            <Pressable onPress={() => void refresh()} style={s.retryButton} accessibilityRole="button">
              <Text style={s.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : !loaded ? (
          <View style={s.status}>
            <ActivityIndicator size="large" color={C.accent} />
            <Text style={s.statusText}>Loading savings goals…</Text>
          </View>
        ) : goals.length === 0 ? (
          <EmptyState
            icon="wallet-outline"
            text="No savings goals yet."
            actionLabel="Create your first goal"
            onAction={() => openGoalForm(null)}
          />
        ) : (
          <View style={s.goalsSection}>
            <SectionHeader title="Your goals" meta={`${goals.length} ${goals.length === 1 ? "goal" : "goals"}`} />
            {goals.map((goal) => {
              const progress = goal.target ? goal.savedAmount / goal.target : 0;
              return (
                <View key={goal.id} style={s.goalCard}>
                  <View style={s.goalHeader}>
                    <View style={s.goalTitleWrap}>
                      <Text style={s.goalName} numberOfLines={2}>{goal.name}</Text>
                      <Text style={s.goalSaved}>{peso(goal.savedAmount)}</Text>
                    </View>
                    <View style={s.goalMenu}>
                      <Pressable
                        onPress={() => openGoalForm(goal)}
                        style={s.iconButton}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${goal.name}`}
                      >
                        <Ionicons name="create-outline" size={19} color={C.textSecondary} />
                      </Pressable>
                      <Pressable
                        onPress={() => removeGoal(goal)}
                        style={s.iconButton}
                        disabled={deletingId === goal.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${goal.name}`}
                      >
                        {deletingId === goal.id ? (
                          <ActivityIndicator size="small" color={C.negative} />
                        ) : (
                          <Ionicons name="trash-outline" size={19} color={C.negative} />
                        )}
                      </Pressable>
                    </View>
                  </View>

                  {goal.target !== null && (
                    <View style={s.progressBlock}>
                      <View style={s.targetLine}>
                        <Text style={s.targetText}>Target · {peso(goal.target)}</Text>
                        <Text style={s.targetText}>{Math.round(Math.min(progress, 1) * 100)}%</Text>
                      </View>
                      <ProgressTrack value={progress} />
                    </View>
                  )}

                  <View style={s.actions}>
                    <Pressable
                      onPress={() => openMovementForm(goal, "add")}
                      style={s.primaryAction}
                      accessibilityRole="button"
                    >
                      <Ionicons name="add" size={18} color={C.onAccent} />
                      <Text style={s.primaryActionText}>Add money</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => openMovementForm(goal, "withdraw")}
                      style={[s.secondaryAction, goal.savedAmount <= 0 && s.disabled]}
                      disabled={goal.savedAmount <= 0}
                      accessibilityRole="button"
                    >
                      <Ionicons name="arrow-undo-outline" size={17} color={C.textPrimary} />
                      <Text style={s.secondaryActionText}>Withdraw</Text>
                    </Pressable>
                  </View>

                  <View style={s.history}>
                    <Text style={s.historyTitle}>Movement history</Text>
                    {goal.movements.length === 0 ? (
                      <Text style={s.historyEmpty}>No movements yet.</Text>
                    ) : (
                      goal.movements.map((movement) => {
                        const added = movement.amount > 0;
                        const date = new Date(movement.createdAt).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        });
                        return (
                          <View key={movement.id} style={s.movementRow}>
                            <View style={[s.movementIcon, added ? s.movementAdded : s.movementWithdrawn]}>
                              <Ionicons
                                name={added ? "arrow-down-outline" : "arrow-up-outline"}
                                size={16}
                                color={added ? C.positive : C.negative}
                              />
                            </View>
                            <View style={s.movementInfo}>
                              <Text style={s.movementLabel}>{added ? "Added" : "Withdrawn"}</Text>
                              <Text style={s.movementDate}>{date}</Text>
                            </View>
                            <Text style={[s.movementAmount, added ? s.positiveText : s.negativeText]}>
                              {added ? "+" : "−"}{peso(Math.abs(movement.amount))}
                            </Text>
                          </View>
                        );
                      })
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <Modal
        visible={formMode !== null}
        transparent
        animationType={Platform.OS === "web" ? "fade" : "slide"}
        onRequestClose={() => {
          if (!busy) setFormMode(null);
        }}
      >
        <Pressable style={s.backdrop} onPress={() => !busy && setFormMode(null)}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={s.modalPosition}
          >
            <Pressable style={s.formCard} onPress={() => {}}>
              {formMode && (
                <>
                  <Text style={s.formTitle}>
                    {formMode.kind === "goal"
                      ? formMode.goal ? "Edit goal" : "New savings goal"
                      : formMode.direction === "add" ? "Add money" : "Withdraw money"}
                  </Text>
                  {formMode.kind === "goal" ? (
                    <>
                      <Text style={s.label}>Goal name</Text>
                      <TextInput
                        style={s.input}
                        value={name}
                        onChangeText={setName}
                        placeholder="e.g. Emergency fund"
                        placeholderTextColor={C.textTertiary}
                        maxLength={80}
                        returnKeyType="next"
                        accessibilityLabel="Goal name"
                      />
                      <Text style={s.label}>Target amount (optional)</Text>
                      <TextInput
                        style={s.input}
                        value={target}
                        onChangeText={(text) => setTarget(text.replace(/[^\d.,]/g, ""))}
                        placeholder="0.00"
                        placeholderTextColor={C.textTertiary}
                        keyboardType="decimal-pad"
                        maxLength={14}
                        accessibilityLabel="Target amount in Philippine pesos"
                      />
                    </>
                  ) : (
                    <>
                      <Text style={s.formDescription}>
                        {formMode.direction === "add"
                          ? `Available balance: ${peso(availableBalance)}`
                          : `Saved in this goal: ${peso(formMode.goal.savedAmount)}`}
                      </Text>
                      <Text style={s.label}>Amount (₱)</Text>
                      <TextInput
                        style={s.input}
                        value={amount}
                        onChangeText={(text) => setAmount(groupMoneyInput(text))}
                        onBlur={() => setAmount((current) => current.trim() ? formatMoneyInput(current) : "")}
                        placeholder="0.00"
                        placeholderTextColor={C.textTertiary}
                        keyboardType="decimal-pad"
                        maxLength={18}
                        accessibilityLabel="Amount in Philippine pesos"
                      />
                    </>
                  )}
                  {!!formError && <Text style={s.formError}>{formError}</Text>}
                  <View style={s.formActions}>
                    <Pressable
                      style={s.cancelButton}
                      onPress={() => setFormMode(null)}
                      disabled={busy}
                      accessibilityRole="button"
                    >
                      <Text style={s.cancelText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      style={[s.saveButton, busy && s.disabled]}
                      onPress={() => void saveForm()}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityState={{ busy }}
                    >
                      {busy ? <ActivityIndicator color={C.onAccent} /> : <Text style={s.saveText}>Save</Text>}
                    </Pressable>
                  </View>
                </>
              )}
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.canvas },
    scroll: {
      width: "100%",
      maxWidth: layout.contentMaxWidth,
      alignSelf: "center",
      paddingHorizontal: SCREEN_INSET,
      paddingTop: space.xxl,
      paddingBottom: space.huge,
      gap: space.xxl,
    },
    header: { alignItems: "center" },
    addGoalButton: {
      minHeight: 42,
      flexDirection: "row",
      alignItems: "center",
      gap: space.xs,
      paddingHorizontal: space.md,
      borderRadius: space.md,
      backgroundColor: C.accent,
    },
    addGoalText: { color: C.onAccent, fontSize: 14, fontWeight: "700" },
    summaryCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.lg,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.hairline,
      borderRadius: 20,
      padding: space.xl,
    },
    summaryIcon: {
      width: 48,
      height: 48,
      borderRadius: 16,
      backgroundColor: C.accentSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    summaryText: { flex: 1, gap: 2 },
    summaryLabel: { ...type.meta, color: C.textSecondary },
    summaryAmount: { ...type.hero, color: C.textPrimary, fontSize: 32 },
    availableLabel: { ...type.caption, color: C.textSecondary, marginTop: space.xs },
    goalsSection: { gap: space.lg },
    goalCard: {
      padding: space.lg,
      gap: space.lg,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.hairline,
      borderRadius: 18,
    },
    goalHeader: { flexDirection: "row", alignItems: "center", gap: space.sm },
    goalTitleWrap: { flex: 1, gap: space.xs },
    goalName: { ...type.section, color: C.textPrimary, fontSize: 18 },
    goalSaved: { ...type.amount, color: C.textPrimary, fontWeight: "700", fontSize: 20 },
    goalMenu: { flexDirection: "row", alignItems: "center" },
    iconButton: {
      width: 40,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 12,
    },
    progressBlock: { gap: space.sm },
    targetLine: { flexDirection: "row", justifyContent: "space-between", gap: space.sm },
    targetText: { ...type.meta, color: C.textSecondary },
    actions: { flexDirection: "row", gap: space.sm },
    primaryAction: {
      flex: 1,
      minHeight: 46,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: space.xs,
      borderRadius: 12,
      backgroundColor: C.accent,
    },
    primaryActionText: { color: C.onAccent, fontSize: 14, fontWeight: "700" },
    secondaryAction: {
      flex: 1,
      minHeight: 46,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: space.xs,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.hairline,
      backgroundColor: C.canvas,
    },
    secondaryActionText: { color: C.textPrimary, fontSize: 14, fontWeight: "600" },
    history: { gap: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.hairline, paddingTop: space.md },
    historyTitle: { ...type.meta, color: C.textSecondary, fontWeight: "700" },
    historyEmpty: { ...type.meta, color: C.textTertiary },
    movementRow: { flexDirection: "row", alignItems: "center", gap: space.md },
    movementIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 12 },
    movementAdded: { backgroundColor: C.incomeSoft },
    movementWithdrawn: { backgroundColor: C.expenseSoft },
    movementInfo: { flex: 1, gap: 2 },
    movementLabel: { fontSize: 14, fontWeight: "600", color: C.textPrimary },
    movementDate: { ...type.caption, color: C.textSecondary },
    movementAmount: { fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
    positiveText: { color: C.positive },
    negativeText: { color: C.negative },
    status: { alignItems: "center", gap: space.md, paddingVertical: space.huge },
    statusText: { ...type.body, color: C.textSecondary },
    errorCard: {
      alignItems: "center",
      gap: space.md,
      padding: space.xl,
      borderWidth: 1,
      borderColor: C.hairline,
      borderRadius: 16,
      backgroundColor: C.surface,
    },
    errorText: { ...type.meta, color: C.negative, textAlign: "center" },
    retryButton: { padding: space.sm },
    retryText: { color: C.accent, fontWeight: "700" },
    disabled: { opacity: 0.45 },
    backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
    modalPosition: { width: "100%", alignItems: "center" },
    formCard: {
      width: "100%",
      maxWidth: layout.dialogMaxWidth,
      gap: space.md,
      padding: space.xl,
      paddingBottom: space.xxl,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      backgroundColor: C.surface,
    },
    formTitle: { ...type.section, color: C.textPrimary, marginBottom: space.xs },
    formDescription: { ...type.meta, color: C.textSecondary },
    label: { ...type.meta, color: C.textPrimary, fontWeight: "600", marginTop: space.xs },
    input: {
      minHeight: 48,
      paddingHorizontal: space.md,
      borderWidth: 1,
      borderColor: C.hairline,
      borderRadius: 12,
      color: C.textPrimary,
      backgroundColor: C.canvas,
      fontSize: 16,
    },
    formError: { ...type.meta, color: C.negative },
    formActions: { flexDirection: "row", justifyContent: "flex-end", gap: space.sm, marginTop: space.sm },
    cancelButton: { minHeight: 46, justifyContent: "center", paddingHorizontal: space.lg },
    cancelText: { color: C.textSecondary, fontWeight: "600" },
    saveButton: {
      minWidth: 110,
      minHeight: 46,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: space.xl,
      borderRadius: 12,
      backgroundColor: C.accent,
    },
    saveText: { color: C.onAccent, fontWeight: "700" },
  });
