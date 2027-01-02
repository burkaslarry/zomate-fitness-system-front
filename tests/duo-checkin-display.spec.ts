/** [F002][S003][F003][S001] Linked partner shows the selected primary member's shared balance without submitting attendance. */
import { test, expect } from "@playwright/test";

test.use({ channel: "chrome", video: "off", serviceWorkers: "block" });
test("zero-personal-credit partner sees primary name and shared package credits", async ({ page }) => {
  const writes: string[] = [];
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") { writes.push(path); return route.fulfill({ status: 405, json: {} }); }
    if (path === "/api/public/student-search") return route.fulfill({ json: [{ id: 404, full_name: "Partner Fixture", phone: "91234567", lesson_balance: 0, has_shared_package: true, shared_primary_names: ["Primary Fixture"] }] });
    if (path === "/api/public/student-today-lessons") return route.fulfill({ json: [{ course_id: 51, title: "新1:2", coach_name: "Coach Fixture", scheduled_start: "2027-01-03T09:00:00+08:00", scheduled_end: "2027-01-03T10:00:00+08:00", remaining_lessons: 20, shared_package: true, primary_student_name: "Primary Fixture" }] });
    return route.fulfill({ json: [] });
  });
  await page.goto("/student/checkin?from=qr");
  await page.getByPlaceholder("91234567（8 位手機）").fill("91234567");
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await expect(page.getByText(/1:2 共用堂數（Primary Fixture），請以下方所選套餐為準/)).toBeVisible();
  await page.getByRole("button", { name: /Partner Fixture/ }).click();
  await expect(page.getByText("1:2 共用餘堂（跟主學生：Primary Fixture）：20 堂", { exact: true })).toBeVisible();
  await expect(page.getByText(/目前餘額 0 堂/)).toHaveCount(0);
  expect(writes).toEqual([]);
});
