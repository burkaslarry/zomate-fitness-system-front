/** [F008][S005] Dashboard summary relocation preserves monthly attendance and full roster totals. */
import { test, expect } from "@playwright/test";

test("monthly attendance replaces students and pending shortcut is hidden", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-19T04:00:00Z"));
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "COACH", username: "qa" })));
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ json: { role: "COACH", username: "qa" } });
    if (path === "/api/coach/me") return route.fulfill({ json: { id: 7, full_name: "QA", phone: "90000000" } });
    if (path === "/api/coach/attendance-ledger") return route.fulfill({ json: { summary: { month_checkins: 22 } } });
    if (path === "/api/coach/students") return route.fulfill({ json: [1, 2].map(id => ({ id, full_name: `Student ${id}`, phone: `9000000${id}`, packages: [] })) });
    return route.fulfill({ json: [] });
  });
  await page.goto("/coach-portal");
  const summary = page.getByRole("region", { name: "教練課堂摘要" });
  await expect(summary.getByRole("link")).toHaveCount(4);
  const monthly = summary.getByRole("link", { name: /本月簽到/ });
  await expect(monthly).toContainText("22");
  await expect(monthly).toHaveAttribute("href", "/coach-portal/report");
  await expect(summary.getByRole("link").nth(3)).toContainText("本月簽到");
  await expect(page.getByText("本月簽到", { exact: true })).toHaveCount(1);
  await expect(page.getByText("待排程", { exact: true })).toHaveCount(0);
  await expect(page.getByText("我的學生", { exact: true })).toHaveCount(0);
  await page.goto("/coach-portal?tab=students");
  const total = page.getByLabel("我的學生總數");
  await expect(total).toContainText("2 位學生");
  await page.getByRole("searchbox").fill("Student 1");
  await expect(total).toContainText("2 位學生");
  await page.getByRole("button", { name: "快上完", exact: true }).click();
  await expect(total).toContainText("2 位學生");
});
