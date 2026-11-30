/** [F003][S003] Coach portal「其他事項」supports 全天 + 跨日 end date. */
import { test, expect } from "@playwright/test";

test.use({
  channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL,
  video: "off",
  timezoneId: "Asia/Hong_Kong"
});

test("personal block sheet can set all-day cross-day range", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-10-23T07:05:00Z"));
  await page.addInitScript(() =>
    localStorage.setItem(
      "zomate_auth_session",
      JSON.stringify({ token: "offline", role: "COACH", username: "qa" })
    )
  );

  let created: Record<string, unknown> | null = null;
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === "/api/coach/me") {
      return route.fulfill({ json: { id: 7, full_name: "QA Coach", phone: "90000000", branch_name: "QA" } });
    }
    if (path === "/api/auth/me") {
      return route.fulfill({ json: { role: "COACH", username: "qa" } });
    }
    if (path === "/api/coach/personal-blocks" && req.method() === "POST") {
      created = req.postDataJSON() as Record<string, unknown>;
      return route.fulfill({
        json: {
          id: 99,
          coach_id: 7,
          title: "其他事項",
          notes: null,
          kind: "personal",
          student_phone: null,
          start_at: "2026-10-25T00:00:00",
          end_at: "2026-10-29T00:00:00",
          all_day: true,
          created_at: "2026-10-23T07:05:00"
        }
      });
    }
    if (path === "/api/coach/personal-blocks") {
      return route.fulfill({
        json: created
          ? [
              {
                id: 99,
                coach_id: 7,
                title: "其他事項",
                kind: "personal",
                start_at: "2026-10-25T00:00:00",
                end_at: "2026-10-29T00:00:00",
                all_day: true,
                created_at: "2026-10-23T07:05:00"
              }
            ]
          : []
      });
    }
    if (path === "/api/coach/sessions") return route.fulfill({ json: [] });
    return route.fulfill({ json: [] });
  });

  await page.goto("/coach-portal");
  await page.getByRole("button", { name: "新增學員上堂時間" }).click();
  await page.getByRole("button", { name: /其他事項/ }).click();
  await expect(page.getByRole("heading", { name: "加入其他事項" })).toBeVisible();
  await page.getByLabel("全天").check();
  // Advance end date a few days via the 結束日期 stepper (second 「下一日」).
  await page.getByLabel("下一日").nth(1).click();
  await page.getByLabel("下一日").nth(1).click();
  await page.getByLabel("下一日").nth(1).click();
  await page.getByRole("button", { name: "加入其他事項", exact: true }).click();
  await expect.poll(() => created).not.toBeNull();
  expect(created).toMatchObject({
    all_day: true,
    day: "2026-10-23",
    end_day: expect.any(String)
  });
  expect(String(created!.end_day) > String(created!.day)).toBe(true);
});
