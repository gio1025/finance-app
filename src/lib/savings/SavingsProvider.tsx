import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AppState } from "react-native";
import { useBudget } from "../budget";
import { isSupabaseConfigured, supabase } from "../supabase";

export type SavingsMovement = {
  id: string;
  goalId: string;
  amount: number;
  createdAt: string;
};

export type SavingsGoal = {
  id: string;
  name: string;
  target: number | null;
  createdAt: string;
  movements: SavingsMovement[];
  savedAmount: number;
};

type GoalInput = { name: string; target: number | null };
type SavingsValue = {
  goals: SavingsGoal[];
  loaded: boolean;
  error: string | null;
  availableBalance: number;
  refresh: () => Promise<void>;
  createGoal: (input: GoalInput) => Promise<void>;
  updateGoal: (id: string, input: GoalInput) => Promise<void>;
  moveMoney: (goalId: string, amount: number) => Promise<void>;
  deleteGoal: (id: string) => Promise<number>;
};

const SavingsContext = createContext<SavingsValue | null>(null);

function requireSavingsClient(userId?: string) {
  if (!userId) throw new Error("Sign in to manage savings goals.");
  if (!isSupabaseConfigured || !supabase) {
    throw new Error("Savings goals require a Supabase connection.");
  }
  return supabase;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function sumCents(values: number[]) {
  return values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;
}

export function SavingsProvider({
  children,
  userId,
}: {
  children: ReactNode;
  userId?: string;
}) {
  const { totals } = useBudget();
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) {
      setGoals([]);
      setError(null);
      setLoaded(true);
      return;
    }

    try {
      const client = requireSavingsClient(userId);
      const [goalResult, movementResult] = await Promise.all([
        client
          .from("savings_goals")
          .select("id, name, target, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        client
          .from("savings_movements")
          .select("id, goal_id, amount, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
      ]);
      if (goalResult.error) throw goalResult.error;
      if (movementResult.error) throw movementResult.error;

      const movementsByGoal = new Map<string, SavingsMovement[]>();
      for (const row of movementResult.data ?? []) {
        const movement: SavingsMovement = {
          id: row.id,
          goalId: row.goal_id,
          amount: Number(row.amount),
          createdAt: row.created_at,
        };
        const list = movementsByGoal.get(movement.goalId) ?? [];
        list.push(movement);
        movementsByGoal.set(movement.goalId, list);
      }

      setGoals(
        (goalResult.data ?? []).map((row) => {
          const movements = movementsByGoal.get(row.id) ?? [];
          return {
            id: row.id,
            name: row.name,
            target: row.target === null ? null : Number(row.target),
            createdAt: row.created_at,
            movements,
            savedAmount: sumCents(movements.map((movement) => movement.amount)),
          };
        })
      );
      setError(null);
      setLoaded(true);
    } catch (loadError) {
      setError(errorText(loadError));
    }
  }, [userId]);

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const createGoal = useCallback(
    async ({ name, target }: GoalInput) => {
      const client = requireSavingsClient(userId);
      const { error: insertError } = await client
        .from("savings_goals")
        .insert({ user_id: userId, name, target });
      if (insertError) throw insertError;
      await refresh();
    },
    [refresh, userId]
  );

  const updateGoal = useCallback(
    async (id: string, { name, target }: GoalInput) => {
      const client = requireSavingsClient(userId);
      const { data, error: updateError } = await client
        .from("savings_goals")
        .update({ name, target })
        .eq("user_id", userId)
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (updateError) throw updateError;
      if (!data) throw new Error("Savings goal not found.");
      await refresh();
    },
    [refresh, userId]
  );

  const moveMoney = useCallback(
    async (goalId: string, amount: number) => {
      const client = requireSavingsClient(userId);
      const { error: movementError } = await client.rpc("move_savings", {
        p_goal_id: goalId,
        p_amount: amount,
      });
      if (movementError) throw movementError;
      await refresh();
    },
    [refresh, userId]
  );

  const deleteGoal = useCallback(
    async (id: string) => {
      const client = requireSavingsClient(userId);
      const { data, error: deleteError } = await client.rpc("delete_savings_goal", {
        p_goal_id: id,
      });
      if (deleteError) throw deleteError;
      await refresh();
      return Number(data);
    },
    [refresh, userId]
  );

  const totalMovements = useMemo(
    () => sumCents(goals.map((goal) => goal.savedAmount)),
    [goals]
  );
  const value = useMemo<SavingsValue>(
    () => ({
      goals,
      loaded,
      error,
      availableBalance:
        (Math.round(totals.balance * 100) - Math.round(totalMovements * 100)) / 100,
      refresh,
      createGoal,
      updateGoal,
      moveMoney,
      deleteGoal,
    }),
    [
      goals,
      loaded,
      error,
      totals.balance,
      totalMovements,
      refresh,
      createGoal,
      updateGoal,
      moveMoney,
      deleteGoal,
    ]
  );

  return <SavingsContext.Provider value={value}>{children}</SavingsContext.Provider>;
}

export function useSavings() {
  const context = useContext(SavingsContext);
  if (!context) throw new Error("useSavings must be used inside SavingsProvider");
  return context;
}
