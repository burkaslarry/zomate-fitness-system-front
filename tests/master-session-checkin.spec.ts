/** [F003][S010] Master-only proxy check-in visibility and booking-bound submission. */
import { test, expect } from "@playwright/test";

for (const master of [true, false]) {
  test(`proxy check-in ${master ? "submits for Master" : "is hidden for clerk"}`, async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-09T08:30:00Z") });
    const user = { role: master ? "ADMIN" : "CLERK", username: master ? "masterfung" : "worker", is_master_admin: master };
    await page.addInitScript(user => localStorage.setItem("zomate_auth_session", JSON.stringify({ ...user, token: "isolated-qa", isMasterAdmin: user.is_master_admin })), user);
    let attended = false;
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") return route.fulfill({ json: user });
      if (path.endsWith("/master-checkin")) {
        expect(route.request().postDataJSON()).toEqual({ session_date: "2026-12-09" });
        attended = true;
        return route.fulfill({ json: { ok: true } });
      }
      if (path === "/api/coach/sessions") return route.fulfill({ json: [{ enrollment_id: 7, student_id: 10, student_name: "QA Student", coach_time_confirmed: true, session_date: "2026-12-09", start_time: "09:30", end_time: "10:30", attendance_status: attended ? "已簽到" : "未簽到", category_name: "Yoga", course_title: "QA course" }] });
      return route.fulfill({ json: {} });
    });
    await page.goto("/admin");
    await expect(page.getByText("QA Student", { exact: true })).toBeVisible();
    const button = page.getByRole("button", { name: "代簽到（Master）" });
    if (master) {
      page.once("dialog", dialog => dialog.accept());
      await button.click();
      await expect(page.getByText("已替 QA Student 簽到。", { exact: true })).toBeVisible();
      await expect(button).toHaveCount(0);
    } else {
      await expect(button).toHaveCount(0);
    }
  });
}
