/** [F004][S001] Homepage displays confirmation totals independently from attendance and queue counts. */
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block", video: "off" });

for (const available of [true, false]) {
  test(`mobile payment overview, summary available=${available}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "ADMIN", username: "qa" })));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith("/api/")) return ["localhost", "127.0.0.1"].includes(url.hostname) ? route.continue() : route.abort();
      if (url.pathname === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
      if (url.pathname === "/api/admin/summary") return route.fulfill({ json: available ? {
        payment_summary: { date: "2026-12-06", month: "2026-12", confirmed_today: 1234.50,
          confirmed_this_month: 98765.25, pending_amount: 600, pending_unknown_amount_count: 2, confirmed_undated_count: 1 }
      } : {} });
      return route.fulfill({ json: [] });
    });
    await page.goto("/admin");
    const overview = page.getByRole("region", { name: "收款總覽", exact: true });
    await expect(overview).toBeVisible();
    if (available) {
      await expect(overview).toContainText("98,765.25");
      await expect(overview).toContainText("1,234.50");
      await expect(overview).toContainText("600.00");
      await expect(overview).toContainText("2 筆待確認付款未填金額");
      await expect(overview).toContainText("2026-12-06");
    } else {
      await expect(overview).toContainText("收款摘要暫未載入");
      await expect(overview).not.toContainText("HKD 0.00");
    }
    await expect(overview.getByRole("link", { name: "付款紀錄 →" })).toHaveAttribute("href", "/admin/payments");
  });
}
