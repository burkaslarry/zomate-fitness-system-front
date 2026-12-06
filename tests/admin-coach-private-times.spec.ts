/** [F003][S003] Both Master accounts can inspect all coaches without private content. */
import { test, expect } from "@playwright/test";

for (const username of ["masterzoe", "masterfung"]) {
  test(`${username} sees own and other coach private dates`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-06T04:00:00Z"));
    await page.addInitScript((name) => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "ADMIN", username: name })), username);
    await page.route("**/api/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username } });
      if (path === "/api/admin/coaches") return route.fulfill({ json: [{ id: 1, full_name: "Fung", phone: "90000000" }, { id: 2, full_name: "Carly", phone: "90000001" }] });
      if (path === "/api/coach/personal-blocks") return route.fulfill({ json: [1, 2].map(id => ({ id, coach_id: id, title: "secret title", notes: "secret note", kind: "personal", start_at: `2026-12-0${id}T14:00:00`, end_at: `2026-12-0${id}T15:00:00` })) });
      return route.fulfill({ json: [] });
    });
    await page.goto("/admin/coaches");
    const section = page.getByRole("region", { name: "教練私人時段" });
    await expect(section).toContainText("2026-12-01 14:00");
    await expect(section).toContainText("2026-12-02 14:00");
    // [F003][S003] Dropdown supports both historical and future months and reloads the range.
    const month = section.getByRole("combobox", { name: "私人時段月份" });
    await expect(month).toHaveValue("2026-12");
    for (const value of ["2026-11", "2027-01"]) {
      const request = page.waitForRequest((request) => request.url().includes(`/api/coach/personal-blocks?from_date=${value}-01`));
      await month.selectOption(value);
      await request;
      await expect(month).toHaveValue(value);
    }
    await expect(section).not.toContainText("secret");
    await section.getByLabel("私人時段教練").selectOption("2");
    await expect(section).not.toContainText("2026-12-01 14:00");
    await expect(section).toContainText("2026-12-02 14:00");
  });
}
