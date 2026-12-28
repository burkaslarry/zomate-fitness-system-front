/** [F003][S001] A public student page must not connect to the global attendance stream. */
import { test, expect } from "@playwright/test";

test("student check-in never subscribes to other students", async ({ page }) => {
  let socketCount = 0;
  page.on("websocket", socket => { if (new URL(socket.url()).pathname === "/ws/checkins") socketCount++; });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/public/student-search") return route.fulfill({ json: [{ id: 404, full_name: "Student A Fixture", phone: "91234567", lesson_balance: 4 }] });
    return route.fulfill({ json: [] });
  });
  await page.goto("/student/checkin?from=qr");
  await page.getByPlaceholder("91234567（8 位手機）").fill("91234567");
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await expect(page.getByText("Student A Fixture", { exact: false })).toBeVisible();
  await expect(page.getByText("即時回饋", { exact: true })).toHaveCount(0);
  expect(socketCount).toBe(0);
});
