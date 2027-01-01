/** [F008][S005] Isolated roster loading regressions; no production data or writes. */
import { test, expect, type Page } from "@playwright/test";

test.use({ channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL, video: "off", serviceWorkers: "block" });

/** [F008][S005] Hold roster/auxiliary responses independently to reproduce slow and failed loads. */
async function fixture(page: Page, mode: "slow" | "failed" | "empty") {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "COACH", username: "qa" })));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let attempts = 0;
  const unexpected: string[] = [];
  await page.route("**/*", async route => {
    // [F008][S005] Block all external traffic and unexpected mutations.
    const request = route.request();
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/")) return ["localhost", "127.0.0.1"].includes(url.hostname) ? route.continue() : route.abort();
    if (request.method() !== "GET") { unexpected.push(request.method()); return route.abort(); }
    if (url.pathname === "/api/coach/me") return route.fulfill({ json: { id: 10, full_name: "QA Coach" } });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { role: "COACH", username: "qa" } });
    if (url.pathname === "/api/coach/students") {
      expect(url.searchParams.get("coach_id")).toBe("10");
      attempts++;
      if (mode === "slow") await gate;
      if (mode === "failed" && attempts === 1) return route.fulfill({ status: 403, json: { detail: "Roster temporarily unavailable" } });
      return route.fulfill({ json: mode === "empty" ? [] : [{ student_id: 404, full_name: "Roster QA", phone: "90000001", enrollment_count: 1, packages: [] }] });
    }
    if (url.pathname === "/api/coach/student-payments") return route.fulfill({ status: 403, json: { detail: "Payment fixture failure" } });
    if (url.pathname === "/api/coach/pending-students" && mode === "slow") await gate;
    return route.fulfill({ json: [] });
  });
  await page.goto("/coach-portal?tab=students");
  return { release, unexpected };
}

/** [F008][S005] Slow roster never claims no assignment, even when payments fail. */
test("slow roster shows loading then students despite auxiliary failure", async ({ page }) => {
  const state = await fixture(page, "slow");
  await expect(page.getByText("正在載入學生名單，請稍候…")).toBeVisible();
  await expect(page.getByText("暫無指派學員。")).toHaveCount(0);
  await expect(page.getByLabel("我的學生總數")).toHaveText("學生總數待載入");
  state.release();
  await expect(page.getByRole("button").filter({ hasText: "Roster QA" })).toBeVisible();
  await expect(page.getByLabel("我的學生總數")).toContainText("1");
  expect(state.unexpected).toEqual([]);
});

/** [F008][S005] Failed roster stays distinct from empty and retries the scoped endpoint. */
test("failed roster can be retried without logging out", async ({ page }) => {
  await fixture(page, "failed");
  await expect(page.getByText(/學生名單未能載入/)).toBeVisible();
  await expect(page.getByText("暫無指派學員。")).toHaveCount(0);
  await page.getByRole("button", { name: "重試載入學生" }).click();
  await expect(page.getByRole("button").filter({ hasText: "Roster QA" })).toBeVisible();
  await expect(page.getByRole("button", { name: "重試載入學生" })).toHaveCount(0);
});

/** [F008][S005] Successful empty assignment remains a valid empty state. */
test("successful empty roster alone shows no assigned students", async ({ page }) => {
  await fixture(page, "empty");
  await expect(page.getByText("暫無指派學員。")).toBeVisible();
  await expect(page.getByLabel("我的學生總數")).toContainText("0");
});
