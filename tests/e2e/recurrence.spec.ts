import { expect, test } from "@playwright/test";
import type { RecurringRule } from "../../src/lib/budget/types";
import { materializeDueEntries } from "../../src/lib/budget/recurrence";

test("materializes recurring entries at their scheduled time", () => {
  const rule: RecurringRule = {
    id: "recurring-test",
    sourceEntryId: "source-test",
    type: "expense",
    title: "Scheduled expense",
    amount: 25,
    time: "13:00",
    frequency: "daily",
    startDate: "2026-12-18",
    nextDate: "2026-12-19",
  };

  const beforeDate = materializeDueEntries(
    [rule],
    [],
    new Date(2026, 11, 18, 23, 59, 59)
  );
  expect(beforeDate.entries).toHaveLength(0);
  expect(beforeDate.rules[0].nextDate).toBe("2026-12-19");

  const beforeSchedule = materializeDueEntries(
    [rule],
    [],
    new Date(2026, 11, 19, 12, 59, 59)
  );
  expect(beforeSchedule.entries).toHaveLength(0);
  expect(beforeSchedule.rules[0].nextDate).toBe("2026-12-19");

  const atSchedule = materializeDueEntries(
    [rule],
    [],
    new Date(2026, 11, 19, 13, 0)
  );
  expect(atSchedule.entries).toHaveLength(1);
  expect(atSchedule.entries[0].date).toBe("2026-12-19");
  expect(atSchedule.entries[0].createdAt).toBe(new Date(2026, 11, 19, 13, 0).getTime());

  const afterSchedule = materializeDueEntries(
    [rule],
    [],
    new Date(2026, 11, 19, 13, 0, 1)
  );
  expect(afterSchedule.entries).toHaveLength(1);
  expect(afterSchedule.entries[0].createdAt).toBe(new Date(2026, 11, 19, 13, 0).getTime());
});
