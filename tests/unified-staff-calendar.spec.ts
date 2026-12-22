/** [F008][S007] Unified entry, renamed categories and shared view filters use isolated API fixtures. */
import { test, expect } from "@playwright/test";

test.use({ channel: "chrome", video: "off" });
/** [F004][S008] Explicit installment columns retain independent due/payment dates and proof actions. */
test("installment details show labelled columns and missing values", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "ADMIN", username: "qa" })));
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
    if (path === "/api/admin/installments") return route.fulfill({ json: { rows: [{ id: "course-1", source: "course", source_id: 1, student_id: 1, student_name: "Amy QA", student_phone: "90000000", label: "新1:1", total_installments: 2, paid_installments: 1, unpaid_installments: 1, periods: [{ installment_no: 1, amount: 1000, paid: true, paid_at: "2026-12-17T04:00:00Z", due_date: "2026-12-15", proof_receipt_id: 9 }, { installment_no: 2, amount: null, paid: false }] }] } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/admin/installments");
  for (const name of ["期", "金額", "到期", "狀態", "已付日", "文件"]) await expect(page.getByRole("columnheader", { name, exact: true })).toBeVisible();
  const first = page.getByRole("row").filter({ hasText: "第 1 期" });
  await expect(first).toContainText("2026-12-15");
  await expect(first).toContainText("2026年12月17日");
  await expect(first.getByRole("button", { name: "下載付款證明" })).toBeVisible();
  const second = page.getByRole("row").filter({ hasText: "第 2 期" });
  await expect(second).toContainText("未設定");
  await expect(second).toContainText("未有文件");
  await expect(second.getByRole("button", { name: "上傳付款證明" })).toBeVisible();
});

test("legacy entries share month/day/agenda filters and coach events", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T04:00:00Z"));
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "ADMIN", username: "qa" })));
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
    if (path === "/api/admin/coaches") return route.fulfill({ json: [{ id: 7, full_name: "QA Coach" }, { id: 8, full_name: "Other Coach" }, { id: 9, full_name: "No Lessons Coach" }] });
    if (path.includes("course-categories")) return route.fulfill({ json: [{ id: 1, name: "新1:1" }, { id: 2, name: "Yoga 1:1" }] });
    if (path === "/api/coach/sessions") return route.fulfill({ json: [1, 2, 3, 4].map(id => ({ enrollment_id: id, student_id: id, student_name: `Student ${id}`, coach_id: id === 4 ? 8 : 7, coach_name: id === 4 ? "Other Coach" : "QA Coach", category_id: id === 1 ? 1 : 2, category_name: "舊分類", course_title: "舊 Package 名稱", session_date: "2026-12-18", start_time: `${id + 9}:00`, end_time: `${id + 10}:00`, branch_name: "QA", attendance_status: "未簽到", coach_time_confirmed: true })) });
    if (path === "/api/coach/personal-blocks") return route.fulfill({ json: [{ id: 3, coach_id: 7, title: "其他事項 QA", kind: "personal", start_at: "2026-12-18T14:00:00", end_at: "2026-12-18T15:00:00" }] });
    return route.fulfill({ json: [] });
  });
  await page.goto("/coach/calendar");
  await expect(page).toHaveURL(/\/admin\/coach-schedule$/);
  const calendar = page.getByLabel("教練排程日曆", { exact: true });
  await expect(calendar.getByRole("button", { name: "月", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(calendar.getByLabel("完整月曆")).toContainText("5 項");
  await expect(calendar.getByLabel("完整月曆").getByRole("button").filter({ hasText: "Student 4" }).filter({ visible: true })).toHaveCount(0);
  await calendar.getByRole("button", { name: "+2 · 查看全部", exact: true }).filter({ visible: true }).click();
  await expect(calendar.getByRole("button", { name: "排程", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(calendar.getByLabel("行程清單")).toContainText("Student 4");
  await expect(calendar).toContainText("其他事項 QA");
  await expect(calendar).not.toContainText("舊 Package 名稱");
  // [F008][S007] Mobile coach multi-select works while advanced filters stay collapsed.
  await page.setViewportSize({ width: 390, height: 844 });
  const coaches = page.getByRole("region", { name: "教練篩選", exact: true });
  const filterToggle = page.getByRole("button", { name: "篩選", exact: true });
  // [F008][S007] Default all-selection glows; idle roster chips stay thin, including empty schedules.
  const allCoaches = coaches.getByRole("button", { name: "全部教練", exact: true });
  const otherCoach = coaches.getByRole("button", { name: "Other Coach", exact: true });
  await expect(allCoaches).toHaveAttribute("aria-pressed", "true");
  await expect(allCoaches).toHaveClass(/ring-2/);
  await expect(otherCoach).toHaveAttribute("aria-pressed", "false");
  await expect(otherCoach).not.toHaveClass(/ring-2/);
  await expect(coaches.getByRole("button", { name: "No Lessons Coach", exact: true })).toBeVisible();
  await expect(filterToggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("分店篩選")).toBeHidden();
  await coaches.getByRole("button", { name: "Other Coach", exact: true }).click();
  await expect(coaches.getByRole("button", { name: "Other Coach", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(otherCoach).toHaveClass(/ring-2/);
  await expect(otherCoach).toHaveClass(/shadow-\[/);
  await expect(allCoaches).not.toHaveClass(/ring-2/);
  await expect(calendar).toContainText("Student 4");
  await expect(calendar).not.toContainText("Student 1");
  await coaches.getByRole("button", { name: "QA Coach", exact: true }).click();
  await expect(calendar).toContainText("Student 1");
  await expect(calendar).toContainText("Student 4");
  await coaches.getByRole("button", { name: "全部教練", exact: true }).click();
  await expect(coaches.getByRole("button", { name: "全部教練", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(filterToggle).toHaveAttribute("aria-expanded", "false");
  // [F008][S007] Shared filters are intentionally collapsed on initial load.
  await page.getByRole("button", { name: "篩選", exact: true }).click();
  await page.getByRole("button", { name: "新1:1", exact: true }).click();
  await calendar.getByRole("button", { name: "排程", exact: true }).click();
  await expect(calendar).toContainText("Student 1");
  await expect(calendar).not.toContainText("Student 2");
  await expect(calendar).toContainText("其他事項 QA");
  await calendar.getByRole("button", { name: "日", exact: true }).click();
  await expect(page.getByLabel("每日時間表", { exact: true })).toBeVisible();
  await expect(calendar.getByRole("status")).toContainText("共 2 項事項");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ["月", "日", "排程"]) await expect(calendar.getByRole("button", { name, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "開啟選單" }).click();
  const menu = page.getByRole("dialog", { name: "後台選單" });
  await expect(menu.getByRole("link", { name: "學生課堂與教練排程", exact: true })).toHaveCount(1);
  await expect(menu.getByRole("link", { name: "學生入口", exact: true })).toHaveCount(0);
  await page.goto("/coach");
  await expect(page).toHaveURL(/\/admin\/coach-schedule$/);
});
