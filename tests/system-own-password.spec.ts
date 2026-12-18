/** [F007][S004] Own-password controls stay in system accounts and use the verified-current-password endpoint. */
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block", video: "off" });
test("Master changes own password beside reset controls", async ({ page }) => {
  const me = { username: "funglo", role: "ADMIN", access_role: "MASTER_ADMIN", is_master_admin: true, workspace: "master", available_workspaces: ["master", "coach"] };
  let submitted: unknown;
  await page.addInitScript(value => localStorage.setItem("zomate_auth_session", JSON.stringify({ ...value, token: "offline" })), me);
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ json: me });
    if (route.request().method() === "POST") { submitted = route.request().postDataJSON(); return route.fulfill({ json: { ok: true } }); }
    if (path === "/api/admin/system-users") return route.fulfill({ json: [{ id: 4, ...me, coach_id: 7, is_active: true, permissions: [] }, { id: 2, username: "worker", is_active: false, permissions: [] }] });
    if (path === "/api/public/coaches") return route.fulfill({ json: [{ id: 7, full_name: "Fung Lo" }] });
    return route.fulfill({ json: [] });
  });
  await page.goto("/admin/system-users");
  await expect(page.getByText("worker", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.getByRole("button", { name: "重設密碼", exact: true }).click();
  await page.getByLabel("原密碼", { exact: true }).fill("Current-Password-123");
  await page.getByLabel("新密碼", { exact: true }).fill("New-Password-123");
  await page.getByLabel("確認新密碼", { exact: true }).fill("New-Password-123");
  await page.getByRole("button", { name: "儲存密碼" }).click();
  await expect(page.getByRole("status")).toContainText("密碼已更新");
  expect(submitted).toEqual({ current_password: "Current-Password-123", new_password: "New-Password-123" });
  await expect(page.getByLabel("原密碼", { exact: true })).toHaveValue("");
  await page.screenshot({ path: "test-results/system-accounts-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "開啟選單" }).click();
  await expect(page.getByRole("dialog", { name: "後台選單" })).toBeVisible();
  await page.screenshot({ path: "test-results/system-menu-mobile.png", fullPage: true });
});
