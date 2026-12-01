/** [F008][S007] Homepage bookings follow Hong Kong's date and ignore obsolete responses. */
import { test, expect } from "@playwright/test";

test.use({ timezoneId: "America/Los_Angeles", serviceWorkers: "block", video: "off" });

/** [F008][S007] A device overseas still defaults to Hong Kong today and supports other dates. */
test("homepage defaults to HKT and filters confirmed bookings for the selected date", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T17:00:00Z") });
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "isolated-home-qa", role: "ADMIN", username: "qa" })));
  const reads: string[] = [];
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (route.request().method() !== "GET") return route.fulfill({ status: 405 });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
    if (url.pathname === "/api/coach/sessions") {
      const day = url.searchParams.get("day")!;
      reads.push(day);
      const row = { enrollment_id: 1, student_id: 10, student_name: `Booked ${day}`, student_phone: "90000001", coach_id: 7, coach_name: "QA Coach", category_id: 1, category_name: "Yoga", session_date: day, start_time: "18:00", end_time: "19:00", branch_name: "SW", checkin_pin: "", coach_time_confirmed: true, attendance_status: "未簽到", course_title: "QA course" };
      return route.fulfill({ json: [row, { ...row, student_id: 11, student_name: "Unconfirmed QA", coach_time_confirmed: false }, { ...row, student_id: 12, student_name: "Wrong date QA", session_date: "2020-01-01" }] });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto("/admin");
  const section = page.getByRole("region", { name: "已預約學生排程" });
  await expect(section.getByLabel("預約日期（香港）")).toHaveValue("2026-12-02");
  await expect(section.getByText("Booked 2026-12-02", { exact: true })).toBeVisible();
  await expect(section.getByText("Unconfirmed QA")).toHaveCount(0);
  await expect(section.getByText("Wrong date QA")).toHaveCount(0);
  await section.getByLabel("預約日期（香港）").fill("2026-12-04");
  await expect(section.getByText("Booked 2026-12-04", { exact: true })).toBeVisible();
  await expect(section.getByText("Booked 2026-12-02", { exact: true })).toHaveCount(0);
  await section.getByRole("button", { name: "重新整理", exact: true }).click();
  await expect.poll(() => reads.filter(day => day === "2026-12-04").length).toBe(2);
  await section.getByRole("button", { name: "今日", exact: true }).click();
  await expect(section.getByText("Booked 2026-12-02", { exact: true })).toBeVisible();
});
