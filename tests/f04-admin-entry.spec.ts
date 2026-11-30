/**
 * [F006][S005]
 * Feature: Shared API client (Next.js to FastAPI)
 * Step: (see Logic)
 * Logic: Playwright feature specs for smoke paths.
 */

import { expect, test } from "@playwright/test";

test.describe("F04/F015 admin entry smoke", () => {
  test("login page shows blank inputs without demo credentials", async ({ page }) => {
    await page.goto("/login");

    await expect(page.getByRole("heading", { name: "後台登入" })).toBeVisible();
    await expect(page.getByText("masterzoe")).toHaveCount(0);
    await expect(page.getByText("12345678")).toHaveCount(0);
    await expect(page.getByLabel("帳號")).toHaveValue("");
    await expect(page.getByLabel("密碼")).toHaveValue("");
    await expect(page.getByRole("button", { name: "登入" })).toBeVisible();
  });

  test("protected finance route redirects unauthenticated user", async ({ page }) => {
    await page.goto("/admin/finance/sales");
    await expect(page).toHaveURL(/\/login/);
  });
});
