/** [F005][S003] Template wording is opt-in and dark message headings stay readable. */
import { test, expect } from "@playwright/test";

test("WhatsApp templates start collapsed and table headers use light text", async ({ page }) => {
  const me = { username: "fixture", role: "ADMIN", access_role: "MASTER_ADMIN", is_master_admin: true, workspace: "master", available_workspaces: ["master"] };
  await page.addInitScript(value => localStorage.setItem("zomate_auth_session", JSON.stringify({ ...value, token: "offline" })), me);
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ json: me });
    if (path.endsWith("/whatsapp-templates")) return route.fulfill({ json: [
      { key: "student_fixture", audience: "student", title: "Student fixture", body: "Student wording" },
      { key: "coach_fixture", audience: "coach", title: "Coach fixture", body: "Coach wording" },
    ] });
    return route.fulfill({ json: [] });
  });
  await page.goto("/admin/settings/whatsapp");
  await expect(page.getByText("Template · 教練", { exact: false })).toBeVisible();
  const sections = page.locator("details").filter({ has: page.locator("textarea") });
  await expect(sections).toHaveCount(2);
  for (const section of await sections.all()) {
    await expect(section).not.toHaveAttribute("open");
    await expect(section.locator("textarea")).not.toBeVisible();
    await section.locator("summary").click();
    await expect(section.locator("textarea")).toBeVisible();
  }
  for (const header of await page.locator("thead th").all()) {
    await expect(header).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(header).toHaveCSS("background-color", /.+/);
  }
});
