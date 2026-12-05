/** [F001][S001] Optional English name never blocks registration readiness on mobile. */
import { test, expect } from "@playwright/test";

test.use({ channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL, viewport: { width: 390, height: 844 }, serviceWorkers: "block", video: "off" });

test("Next remains enabled with optional English name empty or filled", async ({ page }) => {
  // [F001][S001] All APIs are synthetic; never register or message a real student.
  await page.route("**/api/**", route => route.fulfill({ json: route.request().url().includes("duplicate-check") ? { blocked: false } : [] }));
  await page.goto("/register");
  await page.locator('input[name="chinese_name"]').fill("測試會員");
  await page.locator('input[name="full_name"]').fill("Chan Tai Man");
  await page.locator('input[name="hkid"]').fill("A123");
  await page.getByPlaceholder("12345678").fill("90000001");
  await page.locator('input[type="date"]').fill("1991-04-21");
  await page.locator('input[name="emergency_contact_name"]').fill("QA Contact");
  await page.locator('input[name="emergency_contact_relationship"]').fill("家人");
  await page.getByPlaceholder("87654321").fill("90000002");
  const next = page.getByRole("button", { name: "下一步", exact: true });
  await expect(next).toBeEnabled();
  await page.locator('input[name="nickname"]').fill("Alan");
  await expect(next).toBeEnabled();
  await page.locator('input[name="nickname"]').fill(" ");
  await expect(next).toBeEnabled();
  await page.locator('input[name="nickname"]').fill("Alan Chan");
  await expect(next).toBeEnabled();
  await page.locator('input[name="nickname"]').fill("");
  await next.click();
  await expect(page.getByText("醫生曾說你有心臟問題，只宜於醫生建議下運動？")).toBeVisible();
});
