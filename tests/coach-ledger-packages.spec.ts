/** [F008][S005] Isolated package-review regression; no production data is accessed. */
import { test, expect } from "@playwright/test";

test.use({ video: "off", serviceWorkers: "block" });

test("current and completed package counts and details stay separate", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "COACH", username: "qa" })));
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith("/api/")) {
      return ["localhost", "127.0.0.1"].includes(url.hostname) ? route.continue() : route.abort();
    }
    if (url.pathname === "/api/coach/me") return route.fulfill({ json: { id: 7, full_name: "QA Coach" } });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { role: "COACH", username: "qa" } });
    if (url.pathname.includes("attendance-ledger")) return route.fulfill({ json: {
      month: "2026-12", from_date: "2026-12-01", to_date: "2026-12-31", rows: [],
      summary: { month_checkins: 2, cumulative_checkins: 4, month_lessons: 10 },
      packages: [
        { enrollment_id: 1, student_name: "Current Student", course_title: "Active Package", total_lessons: 10, used_lessons: 9.5, remaining_lessons: 0.5 },
        { enrollment_id: 2, student_name: "Completed Student", course_title: "Completed Package", total_lessons: 10, used_lessons: 10, remaining_lessons: 0 },
        { enrollment_id: 3, student_name: "Overused Student", course_title: "Overused Package", total_lessons: 10, used_lessons: 11, remaining_lessons: -1 }
      ]
    } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/coach-portal/report");
  await expect(page.getByRole("button", { name: "現有 Package（1）", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Current Student", { exact: true })).toBeVisible();
  await expect(page.getByText("Completed Student", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "已完成 Package（2）", exact: true }).click();
  await expect(page.getByText("Completed Student", { exact: true })).toBeVisible();
  await expect(page.getByText("Overused Student", { exact: true })).toBeVisible();
  await expect(page.getByText("Current Student", { exact: true })).toHaveCount(0);
});
