/** [F004][S002] Export selection keeps filters, blocks duplicate submits and supports retry. */
import { test, expect } from "@playwright/test";

test("payment export modal handles busy, failure and retry", async ({ page }) => {
  let requests = 0;
  let finish: (() => void) | undefined;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "ADMIN", username: "qa" })));
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
    if (url.pathname.includes("/payment-records/export.")) {
      requests++;
      expect(url.searchParams.get("q")).toBe("陳同學");
      expect(url.searchParams.get("sort_order")).toBe("desc");
      expect(url.pathname).toContain("export.zip");
      if (requests === 1) {
        await gate;
        return route.fulfill({ status: 500, json: { detail: "匯出暫時失敗，請重試" } });
      }
      return route.fulfill({ contentType: "application/zip", body: "fixture" });
    }
    if (url.pathname === "/api/admin/payment-records") return route.fulfill({ json: { records: [] } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/admin/payments");
  await page.getByRole("button", { name: "篩選及匯入／匯出", exact: true }).click();
  await page.getByPlaceholder("搜尋學員姓名 / 電話 / 項目").fill("陳同學");
  await page.getByRole("button", { name: "匯出", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "匯出付款紀錄" });
  await dialog.getByRole("radio", { name: /ZIP/ }).check();
  await dialog.getByRole("button", { name: "開始匯出" }).click();
  await expect(dialog.getByRole("status")).toContainText("匯出中，請稍候");
  await expect(dialog.getByRole("button", { name: "取消" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  expect(requests).toBe(1);
  finish!();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByRole("radio", { name: /ZIP/ })).toBeChecked();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "開始匯出" }).click();
  expect((await download).suggestedFilename()).toBe("payment-records-export.zip");
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("status")).toContainText("檔案已準備，已開始下載");
  expect(requests).toBe(2);
});
