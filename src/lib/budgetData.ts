import type { Entry, RecurringRule, SavedDescription, Tag } from "./budget";
import { isSupabaseConfigured, supabase } from "./supabase";

export type BudgetSnapshot = {
  entries: Entry[];
  recurringRules: RecurringRule[];
  tags: Tag[];
  savedDescriptions: SavedDescription[];
  currency: string;
};

function requireSupabase() {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error("Supabase isn't configured.");
  }
  return supabase;
}

async function replaceRows(
  userId: string,
  table: "budget_entries" | "budget_tags" | "budget_recurring" | "budget_descriptions",
  rows: Record<string, string | number | null>[]
) {
  const client = requireSupabase();
  const { data: existing, error: readError } = await client
    .from(table)
    .select("id")
    .eq("user_id", userId);
  if (readError) throw readError;

  const ids = new Set(rows.map((row) => row.id as string));
  const staleIds = (existing ?? [])
    .map((row) => row.id)
    .filter((id) => !ids.has(id));

  if (staleIds.length) {
    const { error } = await client.from(table).delete().eq("user_id", userId).in("id", staleIds);
    if (error) throw error;
  }
  if (rows.length) {
    const { error } = await client.from(table).upsert(rows, { onConflict: "user_id,id" });
    if (error) throw error;
  }
}

async function writeRows(userId: string, snapshot: BudgetSnapshot) {
  await replaceRows(
    userId,
    "budget_entries",
    snapshot.entries.map((entry) => ({
      id: entry.id,
      user_id: userId,
      type: entry.type,
      title: entry.title,
      amount: entry.amount,
      created_at: entry.createdAt,
      date: entry.date ?? new Date(entry.createdAt).toISOString().slice(0, 10),
      time: entry.time ?? null,
      tag_id: entry.tagId ?? null,
      recurring_id: entry.recurringId ?? null,
    }))
  );
  await replaceRows(
    userId,
    "budget_recurring",
    snapshot.recurringRules.map((rule) => ({
      id: rule.id,
      user_id: userId,
      source_entry_id: rule.sourceEntryId,
      type: rule.type,
      title: rule.title,
      amount: rule.amount,
      tag_id: rule.tagId ?? null,
      time: rule.time,
      frequency: rule.frequency,
      start_date: rule.startDate,
      next_date: rule.nextDate,
      end_date: rule.endDate ?? null,
    }))
  );
  await replaceRows(
    userId,
    "budget_tags",
    snapshot.tags.map((tag) => ({
      id: tag.id,
      user_id: userId,
      name: tag.name,
      color: tag.color,
      kind: tag.kind,
    }))
  );
  await replaceRows(
    userId,
    "budget_descriptions",
    snapshot.savedDescriptions.map((description) => ({
      id: description.id,
      user_id: userId,
      name: description.name,
      description_type: description.type,
    }))
  );
}

function hasChanged<T extends { id: string }>(before: T, after: T) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    if ((before as Record<string, unknown>)[key] !== (after as Record<string, unknown>)[key]) {
      return true;
    }
  }
  return false;
}

async function syncChangedRows<T extends { id: string }>(
  userId: string,
  table: "budget_entries" | "budget_tags" | "budget_recurring" | "budget_descriptions",
  before: T[],
  after: T[],
  toRow: (item: T) => Record<string, string | number | null>
) {
  const client = requireSupabase();
  const afterById = new Map(after.map((item) => [item.id, item]));
  const deletedIds = before.filter((item) => !afterById.has(item.id)).map((item) => item.id);
  if (deletedIds.length) {
    const { error } = await client.from(table).delete().eq("user_id", userId).in("id", deletedIds);
    if (error) throw error;
  }

  const beforeById = new Map(before.map((item) => [item.id, item]));
  const newRows = after.filter((item) => !beforeById.has(item.id)).map(toRow);
  if (newRows.length) {
    const { error } = await client
      .from(table)
      .upsert(newRows, { onConflict: "user_id,id", ignoreDuplicates: true });
    if (error) throw error;
  }

  // Updates must never upsert. If another session deleted this row, an upsert
  // would silently recreate it from this session's stale copy.
  for (const item of after) {
    const previous = beforeById.get(item.id);
    if (!previous || !hasChanged(previous, item)) continue;
    const updates = toRow(item);
    delete updates.user_id;
    delete updates.id;
    const { error } = await client.from(table).update(updates).eq("user_id", userId).eq("id", item.id);
    if (error) throw error;
  }
}

export async function syncBudgetData(
  userId: string,
  previous: BudgetSnapshot,
  snapshot: BudgetSnapshot
) {
  const client = requireSupabase();
  const currencySync =
    previous.currency !== snapshot.currency
      ? client
          .from("user_settings")
          .upsert({ user_id: userId, currency: snapshot.currency }, { onConflict: "user_id" })
          .then(({ error }) => {
            if (error) throw error;
          })
      : Promise.resolve();
  const entriesSync = syncChangedRows(userId, "budget_entries", previous.entries, snapshot.entries, (entry) => ({
    id: entry.id,
    user_id: userId,
    type: entry.type,
    title: entry.title,
    amount: entry.amount,
    created_at: entry.createdAt,
    date: entry.date ?? new Date(entry.createdAt).toISOString().slice(0, 10),
    time: entry.time ?? null,
    tag_id: entry.tagId ?? null,
    recurring_id: entry.recurringId ?? null,
  }));
  const recurringSync = entriesSync.then(() =>
    syncChangedRows(
      userId,
      "budget_recurring",
      previous.recurringRules,
      snapshot.recurringRules,
      (rule) => ({
        id: rule.id,
        user_id: userId,
        source_entry_id: rule.sourceEntryId,
        type: rule.type,
        title: rule.title,
        amount: rule.amount,
        tag_id: rule.tagId ?? null,
        time: rule.time,
        frequency: rule.frequency,
        start_date: rule.startDate,
        next_date: rule.nextDate,
        end_date: rule.endDate ?? null,
      })
    )
  );
  const tagsSync = syncChangedRows(userId, "budget_tags", previous.tags, snapshot.tags, (tag) => ({
    id: tag.id,
    user_id: userId,
    name: tag.name,
    color: tag.color,
    kind: tag.kind,
  }));
  const descriptionsSync = syncChangedRows(
    userId,
    "budget_descriptions",
    previous.savedDescriptions,
    snapshot.savedDescriptions,
    (description) => ({
      id: description.id,
      user_id: userId,
      name: description.name,
      description_type: description.type,
    })
  );
  const results = await Promise.allSettled([
    currencySync,
    recurringSync,
    tagsSync,
    descriptionsSync,
  ]);
  const failed = results.find((result) => result.status === "rejected");
  if (failed?.status === "rejected") throw failed.reason;
}

export async function loadBudgetData(
  userId: string,
  localSnapshot: BudgetSnapshot
): Promise<BudgetSnapshot> {
  const client = requireSupabase();
  const { data: settings, error: settingsError } = await client
    .from("user_settings")
    .select("currency")
    .eq("user_id", userId)
    .maybeSingle();
  if (settingsError) throw settingsError;

  if (!settings) {
    await writeRows(userId, localSnapshot);
    const { error: createError } = await client
      .from("user_settings")
      .upsert(
        { user_id: userId, currency: localSnapshot.currency },
        { onConflict: "user_id" }
      );
    if (createError) throw createError;
    return localSnapshot;
  }

  const entryRows: BudgetSnapshot["entries"] = [];
  const entryPageSize = 1000;
  for (let from = 0; ; from += entryPageSize) {
    const { data, error } = await client
      .from("budget_entries")
      .select("id,type,title,amount,created_at,date,time,tag_id,recurring_id")
      .eq("user_id", userId)
      .order("id")
      .range(from, from + entryPageSize - 1);
    if (error) throw error;
    entryRows.push(...(data ?? []).map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title ?? "",
      amount: Number(row.amount),
      createdAt: Number(row.created_at),
      date: row.date,
      time: row.time ?? undefined,
      tagId: row.tag_id ?? undefined,
      recurringId: row.recurring_id ?? undefined,
    })));
    if (!data || data.length < entryPageSize) break;
  }

  const [tagResult, recurringResult, descriptionResult] = await Promise.all([
    client.from("budget_tags").select("id,name,color,kind").eq("user_id", userId),
    client
      .from("budget_recurring")
      .select(
        "id,source_entry_id,type,title,amount,tag_id,time,frequency,start_date,next_date,end_date"
      )
      .eq("user_id", userId),
    client
      .from("budget_descriptions")
      .select("id,name,description_type")
      .eq("user_id", userId),
  ]);
  if (tagResult.error) throw tagResult.error;
  if (recurringResult.error) throw recurringResult.error;
  if (descriptionResult.error) throw descriptionResult.error;

  return {
    currency: settings.currency,
    entries: entryRows,
    recurringRules: (recurringResult.data ?? []).map((row) => ({
      id: row.id,
      sourceEntryId: row.source_entry_id,
      type: row.type,
      title: row.title ?? "",
      amount: Number(row.amount),
      tagId: row.tag_id ?? undefined,
      time: row.time,
      frequency: row.frequency,
      startDate: row.start_date,
      nextDate: row.next_date,
      endDate: row.end_date ?? undefined,
    })),
    tags: (tagResult.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color,
      kind: row.kind,
    })),
    savedDescriptions: (descriptionResult.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      type: row.description_type ?? "both",
    })),
  };
}
