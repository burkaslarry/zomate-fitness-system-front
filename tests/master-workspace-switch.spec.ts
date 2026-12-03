/** [F007][S004] Both approved login identities switch via the API, not client role edits. */
import { test, expect } from "@playwright/test";

test.use({ channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL, serviceWorkers: "block", video: "off" });

for (const username of ["funglo", "masterzoe"]) {
  test(`${username} switches from Master and can return from coach shell`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let workspace = "master";
    let switches = 0;
    /** [F007][S004] Mock server owns effective roles for this test. */
    const session = () => ({ token: "offline-workspace", username, role: workspace === "coach" ? "COACH" : "ADMIN", access_role: workspace === "coach" ? "COACH" : "MASTER_ADMIN", is_master_admin: workspace === "master", available_workspaces: ["master", "coach"], workspace });
    await page.addInitScript(value => localStorage.setItem("zomate_auth_session", JSON.stringify(value)), session());
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/workspace") {
        workspace = route.request().postDataJSON().workspace;
        switches++;
        return route.fulfill({ json: session() });
      }
      if (path === "/api/auth/me") return route.fulfill({ json: session() });
      if (path === "/api/admin/summary") return route.fulfill({ json: {} });
      return route.fulfill({ json: [] });
    });
    await page.goto("/admin");
    await page.getByRole("button", { name: "本人教練工作台", exact: true }).click();
    await expect(page).toHaveURL(/\/coach-portal$/);
    await expect(page.getByRole("button", { name: "Master 工作台", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Master 工作台", exact: true }).click();
    await expect(page).toHaveURL(/\/admin$/);
    expect(switches).toBe(2);
  });
}
