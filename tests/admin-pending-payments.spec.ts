/** [F004][S001] Master sees pending confirmations and opens the filtered actionable queue. */
import { test, expect } from "@playwright/test";

test.use({ channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL, serviceWorkers: "block", video: "off" });

for (const count of [0, 3]) {
  test(`Master dashboard shows ${count} pending payment confirmations`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "ADMIN", username: "masterfung" })));
    await page.route("**/api/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== "GET") return route.fulfill({ status: 405 });
      if (path === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "masterfung" } });
      if (path === "/api/admin/summary") return route.fulfill({ json: { pending_payment_confirmations: count } });
      if (path === "/api/admin/payment-records") return route.fulfill({ json: { records: [] } });
      return route.fulfill({ json: [] });
    });
    await page.goto("/admin");
    const card = page.getByRole("link").filter({ hasText: "待 Admin 確認付款" });
    await expect(card).toContainText(String(count));
    await expect(card).toHaveAttribute("href", "/admin/payments?status=pending_confirmation");
    await card.click();
    await expect(page).toHaveURL(/status=pending_confirmation/);
    await expect(page.getByRole("combobox").filter({ has: page.locator('option[value="pending_confirmation"]') })).toHaveValue("pending_confirmation");
  });
}
