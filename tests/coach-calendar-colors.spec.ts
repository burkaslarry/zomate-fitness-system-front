/** [F003][S003] Coach month cards show names/private text, uniform lessons and red trials. */
import { test, expect } from "@playwright/test";

test("mobile month prioritizes names and event colours", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-14T04:00:00Z"));
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "COACH", username: "qa" })));
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ json: { role: "COACH", username: "qa" } });
    if (path === "/api/coach/me") return route.fulfill({ json: { id: 7, full_name: "QA", phone: "90000000" } });
    if (path === "/api/coach/sessions") return route.fulfill({ json: [1, 2].map(id => ({ enrollment_id: id, student_id: id, student_name: `Student ${id}`, student_phone: "90000001", session_date: "2026-12-14", start_time: `${9 + id}:00`, end_time: `${10 + id}:00`, course_title: "Yoga", attendance_status: "未簽到", coach_time_confirmed: true, branch_name: "QA", lesson_ordinal: 4, total_lessons: 10 })) });
    if (path === "/api/coach/personal-blocks") return route.fulfill({ json: [
      { id: 3, title: "私人會議", kind: "personal", color: "purple", start_at: "2026-12-15T12:00:00", end_at: "2026-12-15T13:00:00" },
      { id: 4, title: "Trial QA", kind: "trial", color: "green", start_at: "2026-12-16T12:00:00", end_at: "2026-12-16T13:00:00" },
    ] });
    return route.fulfill({ json: [] });
  });
  await page.goto("/coach-portal?tab=schedule");
  const calendar = page.getByLabel("教練排程日曆");
  await calendar.getByRole("button", { name: "月", exact: true }).click();
  for (const name of ["Student 1", "Student 2"]) {
    const card = calendar.getByRole("button").filter({ hasText: name }).filter({ visible: true }).first();
    await expect(card).toContainText(name);
    await expect(card).toHaveClass(/bg-blue-700/);
    await expect(card).not.toContainText("第 4");
  }
  await expect(calendar.getByRole("button").filter({ hasText: "私人會議" }).filter({ visible: true }).first()).toHaveClass(/bg-violet-700/);
  await expect(calendar.getByRole("button").filter({ hasText: "Trial QA" }).filter({ visible: true }).first()).toHaveClass(/bg-red-600/);
});
