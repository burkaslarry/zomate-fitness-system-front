/** [F003][S009] Past booking correction uses isolated API fixtures and never mutates production. */
import { test, expect } from "@playwright/test";

test("staff proxy-cancels past rescheduled booking by its original date", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date("2026-12-13T08:30:00Z") });
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "ADMIN", username: "qa" })));
  let cancelled = false;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
    if (path.endsWith("/cancel")) {
      expect(path).toBe("/api/coach/enrollments/7/sessions/2026-12-01/cancel");
      expect(route.request().postDataJSON()).toEqual({ coach_id: 3 });
      cancelled = true;
      return route.fulfill({ json: { ok: true } });
    }
    if (path === "/api/coach/sessions") return route.fulfill({ json: cancelled ? [] : [{ enrollment_id: 7, coach_id: 3, student_id: 10, student_name: "Cancel QA", coach_time_confirmed: true, original_session_date: "2026-12-01", session_date: "2026-12-12", start_time: "09:30", end_time: "10:30", attendance_status: "未簽到", course_title: "QA course" }] });
    return route.fulfill({ json: {} });
  });
  await page.goto("/admin");
  await page.getByLabel("預約日期（香港）").fill("2026-12-12");
  const button = page.getByRole("button", { name: "代取消", exact: true });
  await expect(button).toBeVisible();
  // [F003][S009] Reproduce mobile browsers that suppress native confirm dialogs.
  await page.evaluate(() => { window.confirm = () => false; });
  await button.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "返回", exact: true }).click();
  expect(cancelled).toBe(false);
  await button.click();
  await page.getByRole("button", { name: "只取消今堂", exact: true }).click();
  await expect(page.getByText("已替 Cancel QA 取消這一堂。", { exact: true })).toBeVisible();
  await expect(button).toHaveCount(0);
});

/** [F003][S009] The phone month drill-down must expose past-session cancellation too. */
test("coach cancels a past lesson from the month day page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date("2026-12-13T08:30:00Z") });
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "COACH", username: "qa" })));
  let cancelled = false;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/coach/me") return route.fulfill({ json: { id: 3 } });
    if (path.endsWith("/cancel")) {
      expect(path).toBe("/api/coach/enrollments/7/sessions/2026-12-01/cancel");
      cancelled = true;
      return route.fulfill({ json: { ok: true } });
    }
    if (path === "/api/coach/sessions") return route.fulfill({ json: cancelled ? [] : [{ enrollment_id: 7, coach_id: 3, student_id: 10, student_name: "Cancel QA", coach_time_confirmed: true, original_session_date: "2026-12-01", session_date: "2026-12-12", start_time: "09:30", end_time: "10:30", attendance_status: "未簽到", course_title: "QA course" }] });
    return route.fulfill({ json: [] });
  });
  await page.goto("/coach-portal/events/2026-12-12");
  await page.getByRole("button", { name: "Cancel QA課堂選項" }).click();
  await page.getByRole("button", { name: "代取消", exact: true }).click();
  await page.getByRole("button", { name: "只取消今堂", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Cancel QA", { exact: true })).toHaveCount(0);
  expect(cancelled).toBe(true);
});
