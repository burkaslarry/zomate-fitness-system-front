/** [F004][S002] Current/history separation and authenticated, read-only lesson drilldown. */
import { test, expect } from "@playwright/test";

test.use({ channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL, video: "off", serviceWorkers: "block" });

test("current and completed courses separate; lesson details stay scoped and read-only", async ({ page }) => {
  /** [F007][S005] All API reads are synthetic; unexpected writes are rejected. */
  const writes: string[] = [];
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "isolated-history", username: "qa", role: "ADMIN" })));
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") { writes.push(path); return route.fulfill({ status: 405, json: {} }); }
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { username: "qa", role: "ADMIN" } });
    if (path === "/api/members/by-id/404/full") return route.fulfill({ json: {
      profile: { id: 404, full_name: "Course QA", phone: "90000000", lesson_balance: 8 },
      packages: [], receipts: [], activity_log: [], category_enrollments: [
        { id: 71, course_category_id: 1, category_name: "Current paper course", status: "active", total_lessons: 10, lessons_already_taken: 0, remaining_from_paper: 10, started_at: "2026-12-01" },
        { id: 72, course_category_id: 2, category_name: "Completed paper course", status: "active", total_lessons: 10, lessons_already_taken: 10, remaining_from_paper: 0, started_at: "2026-11-01" },
      ],
      course_checkin_pins: [
        { course_id: 51, course_title: "Current Yoga", total_lessons: 10, lessons_attended: 2, branch_name: "TST", checkin_pin: "12345" },
        { course_id: 52, course_title: "Completed Fitness", total_lessons: 10, lessons_attended: 10, branch_name: "SW", checkin_pin: "23456" },
      ],
    } });
    if (path === "/api/admin/students/404/courses/51/lessons") {
      expect(request.headers().authorization).toBe("Bearer isolated-history");
      return route.fulfill({ json: { lessons: [
        { date: "2026-12-01", start_time: "10:00", end_time: "11:00", status: "已簽到", attended_at: "2026-12-01T10:01:00+08:00" },
        { date: "2026-12-08", start_time: "10:00", end_time: "11:00", status: "未簽到", attended_at: null },
      ] } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/admin/students/404");
  await page.getByRole("button", { name: "現有課程", exact: true }).click();
  await expect(page.getByRole("button", { name: "Current Yoga · 查看逐堂記錄" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Completed Fitness/ })).toHaveCount(0);
  await page.getByText("課程帳面及分期管理", { exact: true }).click();
  await expect(page.getByText("Current paper course", { exact: true })).toBeVisible();
  await expect(page.getByText("Completed paper course", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Current Yoga · 查看逐堂記錄" }).click();
  const history = page.getByRole("region", { name: "逐堂簽到記錄" });
  await expect(history).toContainText("2026-12-01");
  await expect(history).toContainText("已簽到");
  await expect(history).toContainText("未簽到");
  await expect(history).toContainText("待排課：8 堂");
  await page.getByRole("button", { name: "過往課程記錄", exact: true }).click();
  await expect(page.getByRole("button", { name: /Completed Fitness/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Current Yoga/ })).toHaveCount(0);
  await expect(page.getByText("Completed paper course", { exact: true })).toBeVisible();
  await expect(page.getByText("Current paper course", { exact: true })).toHaveCount(0);
  await expect(page.getByText("顯示已移除課程（Visible  Removed Courses）", { exact: true })).toBeVisible();
  expect(writes).toEqual([]);
});
