import { expect, test } from "@playwright/test";

test("guest can open the overview and navigate to transactions, savings, and settings", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.clear());
  await page.goto("/");

  await page.getByRole("button", { name: "Continue without an account" }).click();
  await expect(page.getByRole("img", { name: "KuriPot logo" })).toBeVisible();
  await expect(page.getByText("Available balance", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Transactions" }).click();
  await expect(page.getByRole("progressbar", { name: "Loading screen" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Savings" }).click();
  await expect(page.getByRole("progressbar", { name: "Loading screen" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Savings", exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Home" }).click();
  await expect(page.getByRole("progressbar", { name: "Loading screen" })).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("progressbar", { name: "Loading screen" })).toHaveCount(0);
  await expect(page.getByText("Guest mode", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Transactions" }).click();
  await expect(page.getByRole("progressbar", { name: "Loading screen" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
});

test("bottom navigation items have equal widths", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => window.localStorage.clear());
  await page.goto("/");

  await page.getByRole("button", { name: "Continue without an account" }).click();
  await expect(page.getByRole("img", { name: "KuriPot logo" })).toBeVisible();

  const tabWidths = await page.getByRole("tab").evaluateAll((tabs) =>
    tabs.map((tab) => {
      const parent = tab.parentElement;
      return parent?.getBoundingClientRect().width ?? 0;
    }),
  );

  expect(tabWidths).toHaveLength(5);
  for (const width of tabWidths) {
    expect(Math.abs(width - tabWidths[0])).toBeLessThanOrEqual(1);
  }
});
