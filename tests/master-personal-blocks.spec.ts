/** [F003][S003] Master day/month views include coach private busy periods. */
import { test, expect } from "@playwright/test";

for (const path of ["/coach", "/coach/calendar"]) {
  test(`Master sees private time on ${path}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-06T04:00:00Z"));
    await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "ADMIN", username: "qa" })));
    await page.route("**/api/**", route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
      if (url.pathname === "/api/admin/coaches") return route.fulfill({ json: [{ id: 7, full_name: "QA Coach", phone: "90000000" }] });
      if (url.pathname === "/api/coach/personal-blocks") return route.fulfill({ json: [{
        id: 1, coach_id: 7, title: "私人事項 QA", notes: null, kind: "personal",
        start_at: "2026-12-06T14:00:00", end_at: "2026-12-06T15:00:00",
      }] });
      return route.fulfill({ json: [] });
    });
    await page.goto(path);
    await expect(page.getByText(/其他事項/).first()).toBeVisible();
  });
}
