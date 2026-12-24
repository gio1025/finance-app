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

  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page.getByRole("progressbar", { name: "Loading screen" })).toHaveCount(0);
  await expect(page.getByText("Guest mode", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Transactions" }).click();
  await expect(page.getByRole("progressbar", { name: "Loading screen" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
});
