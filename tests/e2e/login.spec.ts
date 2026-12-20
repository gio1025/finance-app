import { expect, test } from "@playwright/test";

test("quick sign-in keypad fits a short mobile viewport", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile viewport regression");

  const textNodeWarnings: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("Unexpected text node")) {
      textNodeWarnings.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    if (error.message.includes("Unexpected text node")) textNodeWarnings.push(error.message);
  });

  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "quick-login-v1",
      JSON.stringify({
        version: 1,
        email: "quick-login@example.com",
        refreshToken: "test-token",
        passcodeHash: "test-hash",
        salt: "test-salt",
        failedAttempts: 0,
        lockedOutUntil: 0,
        biometricsEnabled: false,
      })
    );
  });
  await page.goto("/login");

  await expect(page.getByRole("img", { name: "KuriPot logo" })).toBeInViewport({
    timeout: 20_000,
  });
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeInViewport();
  await expect(
    page.getByText("Log in to sync your budget, or continue without an account.")
  ).toBeInViewport();
  await expect(page.getByText("Sign in as quick-login@example.com", { exact: true })).toHaveCount(1);
  await expect(page.getByText("Enter your passcode", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enter passcode" })).toHaveCount(0);
  for (const digit of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]) {
    await expect(page.getByRole("button", { name: digit, exact: true })).toBeInViewport();
  }
  await expect(page.getByRole("button", { name: "Delete last digit" })).toBeInViewport();
  const passwordLink = page.getByRole("button", { name: "Use password instead" });
  await expect(passwordLink).toBeInViewport();
  expect(textNodeWarnings).toHaveLength(0);

  await page.setViewportSize({ width: 396, height: 790 });
  await expect(page.getByRole("img", { name: "KuriPot logo" })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeInViewport();
  for (const digit of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]) {
    await expect(page.getByRole("button", { name: digit, exact: true })).toBeInViewport();
  }
  await expect(page.getByRole("button", { name: "Delete last digit" })).toBeInViewport();
  await expect(passwordLink).toBeInViewport();

  await passwordLink.click();
  await expect(page.getByRole("img", { name: "KuriPot logo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await page.getByRole("button", { name: "Sign in with passcode" }).click();
  await expect(page.getByText("Enter your passcode", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use password instead" })).toBeInViewport();
});

test("quick sign-in replaces the keypad while verification is pending", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile quick-login state regression");

  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/login");
  const passcodeHash = await page.evaluate(async () => {
    const digest = await window.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("test-salt:1234")
    );
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  });
  await page.evaluate((hash) => {
    window.localStorage.setItem(
      "quick-login-v1",
      JSON.stringify({
        version: 1,
        email: "quick-login@example.com",
        refreshToken: "test-token",
        passcodeHash: hash,
        salt: "test-salt",
        failedAttempts: 0,
        lockedOutUntil: 0,
        biometricsEnabled: false,
      })
    );
  }, passcodeHash);

  let releaseRequest: (() => void) | undefined;
  let markRequestPending: () => void = () => {};
  const requestPending = new Promise<void>((resolve) => {
    markRequestPending = resolve;
  });
  await page.route(
    (url) =>
      url.pathname.endsWith("/auth/v1/token") &&
      url.searchParams.get("grant_type") === "refresh_token",
    async (route) => {
      markRequestPending();
      await new Promise<void>((resolve) => {
        releaseRequest = resolve;
      });
      await route.abort();
    }
  );
  await page.reload();

  for (const digit of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }
  await expect(page.getByRole("progressbar", { name: "Signing in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "1", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Use password instead" })).toHaveCount(0);
  await requestPending;
  releaseRequest?.();
});

test("expired quick sign-in shows a warning on the password form", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile quick-login expiration regression");

  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/login");
  const passcodeHash = await page.evaluate(async () => {
    const digest = await window.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("test-salt:1234")
    );
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  });
  await page.evaluate((hash) => {
    window.localStorage.setItem(
      "quick-login-v1",
      JSON.stringify({
        version: 1,
        email: "quick-login@example.com",
        refreshToken: "expired-token",
        passcodeHash: hash,
        salt: "test-salt",
        failedAttempts: 0,
        lockedOutUntil: 0,
        biometricsEnabled: false,
      })
    );
  }, passcodeHash);
  await page.route(
    (url) =>
      url.pathname.endsWith("/auth/v1/token") &&
      url.searchParams.get("grant_type") === "refresh_token",
    (route) =>
      route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          code: "refresh_token_not_found",
          message: "Invalid Refresh Token: Already Used",
        }),
      })
  );
  await page.reload();

  for (const digit of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }

  const expirationWarning = page.getByRole("alert");
  await expect(expirationWarning).toContainText(
    "Your sign-in session has expired. Please sign in with your email and password."
  );
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(expirationWarning).toHaveCount(1);
});
