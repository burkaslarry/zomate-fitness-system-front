/** [F002][S001]/[F008][S007] Bounded student search and period-scoped admin calendar reads. */
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block", video: "off" });

/** [F002][S001] All API traffic stays mocked; selections survive replacement search results. */
test("course student search loads ten and retains removable chips", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "isolated-qa", role: "ADMIN", username: "qa" })));
  const queries: string[] = [];
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (route.request().method() !== "GET") return route.fulfill({ status: 405 });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
    if (url.pathname === "/api/course-categories") return route.fulfill({ json: [{ id: 1, name: "Yoga", is_active: true }] });
    if (url.pathname === "/api/students") {
      expect(url.searchParams.get("limit")).toBe("10");
      expect(url.searchParams.get("offset")).toBe("0");
      const q = url.searchParams.get("q") ?? "";
      queries.push(q);
      return route.fulfill({ json: { items: q === "Cheung" ? [{ id: 20, full_name: "Cheung Siu May", phone: "90000020" }] : [{ id: 10, full_name: "Chan Tai Man", phone: "90000010" }] } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/admin/course-set");
  await page.getByRole("checkbox", { name: "選取 Chan Tai Man（90000010）" }).check();
  await page.getByLabel("搜尋編入學員").fill("Cheung");
  await page.getByRole("checkbox", { name: "選取 Cheung Siu May（90000020）" }).check();
  await expect(page.getByLabel("已選學生").getByRole("button")).toHaveCount(2);
  await page.getByRole("button", { name: "移除 Chan Tai Man（90000010）" }).click();
  await expect(page.getByLabel("已選學生").getByRole("button")).toHaveCount(1);
  await page.getByLabel("搜尋編入學員").fill("");
  await expect(page.getByRole("checkbox", { name: "選取 Chan Tai Man（90000010）" })).not.toBeChecked();
  expect(queries).toContain("Cheung");
});

/** [F008][S007] Default week crosses a year boundary; month/day requests do not overfetch. */
test("admin calendar requests only selected week month or day", async ({ page }) => {
  await page.clock.install({ time: new Date("2027-01-01T04:00:00Z") });
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "isolated-qa", role: "ADMIN", username: "qa" })));
  const ranges: string[] = [];
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
    if (url.pathname === "/api/coach/sessions") ranges.push(`${url.searchParams.get("from_date")}/${url.searchParams.get("to_date")}`);
    return route.fulfill({ json: [] });
  });
  await page.goto("/admin/coach-schedule");
  await expect(page.getByRole("button", { name: "週", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => ranges.at(-1)).toBe("2026-12-28/2027-01-03");
  await page.getByRole("button", { name: "下一週", exact: true }).click();
  await expect.poll(() => ranges.at(-1)).toBe("2027-01-04/2027-01-10");
  await page.getByRole("button", { name: "上一週", exact: true }).click();
  await expect.poll(() => ranges.at(-1)).toBe("2026-12-28/2027-01-03");
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect.poll(() => ranges.at(-1)).toBe("2027-01-01/2027-01-31");
  await page.getByRole("button", { name: "日", exact: true }).click();
  await expect.poll(() => ranges.at(-1)).toBe("2027-01-01/2027-01-01");
  await expect(page.getByRole("heading", { name: "當日教練統計" })).toBeVisible();
});
