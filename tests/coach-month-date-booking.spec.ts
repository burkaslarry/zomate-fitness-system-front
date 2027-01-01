/** [F008][S005] Month date selection keeps booking controls available without a return trip. */
import { test, expect } from "@playwright/test";

test.use({ channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL, timezoneId: "Asia/Hong_Kong" });

for (const width of [375, 430]) {
  /** [F008][S005] Synthetic read-only fixtures exercise the phone calendar and booking form. */
  test(`month date can open booking immediately at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.setFixedTime(new Date("2027-01-01T05:00:00Z"));
    await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "COACH", username: "qa" })));
    const writes: string[] = [];
    await page.route("**/api/**", route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() !== "GET") writes.push(path);
      if (path === "/api/coach/me") return route.fulfill({ json: { id: 7, full_name: "QA Coach" } });
      if (path === "/api/auth/me") return route.fulfill({ json: { role: "COACH", username: "qa" } });
      return route.fulfill({ json: [] });
    });
    await page.goto("/coach-portal?tab=schedule&view=month");
    await page.getByLabel("完整月曆").getByRole("button", { name: "2027年1月8日週五", exact: true }).click();
    await expect(page).toHaveURL(/\/coach-portal\?tab=schedule&view=month$/);
    await expect(page.getByLabel("本週日期").getByRole("button", { pressed: true })).toContainText("8");
    if (process.env.SCHEDULE_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCHEDULE_SCREENSHOT_DIR}/schedule-date-selected-${width}.png`, fullPage: true, animations: "disabled" });
    await page.getByRole("button", { name: "新增學員上堂時間", exact: true }).click();
    await page.getByText("其他事項", { exact: true }).click();
    const booking = page.getByRole("dialog", { name: "加入其他事項" });
    await expect(booking).toBeVisible();
    await expect(booking).toContainText("2027年1月8日週五");
    await booking.getByLabel("事項內容").fill("QA 私人安排");
    await expect(booking.getByLabel("事項內容")).toHaveValue("QA 私人安排");
    if (process.env.SCHEDULE_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCHEDULE_SCREENSHOT_DIR}/schedule-date-input-${width}.png`, animations: "disabled" });
    expect(writes).toEqual([]);
  });
}
