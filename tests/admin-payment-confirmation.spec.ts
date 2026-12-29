/** [F004][S002] Isolated payment confirmation, package corrections, and filter/export regression coverage. */
import { test, expect, type Page } from "@playwright/test";
import type { PaymentRecordRow } from "../types/api";

test.use({ channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL, video: "off", screenshot: "off", timezoneId: "Asia/Hong_Kong", serviceWorkers: "block" });

/** [F004][S002] Existing proof and a linked course exercise the actual payment-detail projection. */
function payment(overrides: Partial<PaymentRecordRow> = {}): PaymentRecordRow {
  return { id: "installment-51-1", record_type: "installment", ref_id: 51, student_id: 404,
    student_name: "Payment QA", student_phone: "90000001", amount: 2400, payment_method: "fps",
    status: "pending_confirmation", coach_id: 7, coach_name: "QA Coach", label: "QA Yoga package",
    receipt_id: 91, receipt_url: "/uploads/qa-receipt.png", course_enrollment_id: 51,
    installment_no: 1, created_at: "2026-11-30T16:00:00Z", ...overrides };
}

/** [F007][S005] Intercept every API origin and proof image; unknown mutations never reach a backend. */
async function fixture(page: Page, records = [payment()], role = "ADMIN") {
  const state = { records, attended: 2, remaining: 10, rejectCounts: false, mismatchCounts: false,
    writes: [] as Array<{ method: string; path: string; body: Record<string, unknown> }>,
    unexpected: [] as string[], reads: [] as URL[], exports: [] as URL[] };
  await page.addInitScript(({ role }) => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "isolated-payment-qa", role, username: "qa" })), { role });
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/uploads/qa-receipt.png") return route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64") });
    if (!path.startsWith("/api/") && path !== "/api") {
      if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.abort();
      return route.continue();
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) {
      const body = request.postDataJSON();
      state.writes.push({ method: request.method(), path, body });
      if (request.method() === "PATCH" && path === "/api/admin/courses/51/lesson-counts") {
        if (state.rejectCounts) return route.fulfill({ status: 403, json: { detail: "Count correction denied" } });
        if (!state.mismatchCounts) { state.attended = Number(body.attended_lessons); state.remaining = 12 - state.attended; }
        return route.fulfill({ json: { attended_lessons: state.attended, remaining_lessons: state.remaining } });
      }
      if (request.method() === "PATCH" && (path === "/api/admin/courses/51/installment-paid" || /^\/api\/admin\/installment-plans\/61\/payments\/[12]\/confirm$/.test(path))) {
        state.records = state.records.map(row => ({ ...row, status: "paid" }));
        state.attended += Number(body.deduct_lessons ?? 0);
        state.remaining -= Number(body.deduct_lessons ?? 0);
        return route.fulfill({ json: { whatsapp: { pin_unlocked: "123456", student: { wa_me_url: "https://wa.me/85290000001" }, coach: { wa_me_url: "https://wa.me/85290000002" } } } });
      }
      state.unexpected.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 405, json: { detail: "Unexpected isolated fixture mutation" } });
    }
    if (path === "/api/auth/me") return route.fulfill({ json: { role, username: "qa" } });
    if (path === "/api/admin/payment-records") { state.reads.push(url); return route.fulfill({ json: { records: state.records } }); }
    if (path.startsWith("/api/admin/payment-records/export.")) { state.exports.push(url); return route.fulfill({ contentType: "application/octet-stream", body: "fixture export" }); }
    if (path === "/api/admin/courses/51/lesson-counts") return route.fulfill({ json: { attended_lessons: state.attended, remaining_lessons: state.remaining } });
    if (path === "/api/coaches" || path === "/api/admin/coaches") return route.fulfill({ json: [{ id: 7, full_name: "QA Coach" }, { id: 8, full_name: "Other Coach" }] });
    return route.fulfill({ json: [] });
  });
  return state;
}

/** [F004][S002] Open the visible desktop detail action, avoiding the hidden mobile duplicate. */
async function openDetails(page: Page) {
  await page.goto("/admin/payments");
  await page.getByRole("table").getByRole("button", { name: /詳情/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "付款詳情" });
  await expect(dialog.getByLabel("Package 已上堂數")).toHaveValue("2");
  await expect(dialog.getByLabel("Package 剩餘堂數")).toHaveValue("10");
  return dialog;
}

for (const scenario of [
  { name: "course default zero", category: false, deduction: "0", installment: 1 },
  { name: "course optional deduction", category: false, deduction: "3", installment: 1 },
  { name: "category optional deduction", category: true, deduction: "3", installment: 1 },
  { name: "later category installment has no initial deduction", category: true, deduction: "0", installment: 2 }
]) {
  /** [F004][S002] Viewing proof is read-only; deliberate confirmation sends one atomic deduction payload. */
  test(`receipt preview and confirmation: ${scenario.name}`, async ({ page }) => {
    const state = await fixture(page, [payment({ installment_plan_id: scenario.category ? 61 : undefined, installment_no: scenario.installment })]);
    // [F004][S002] API links must not launch a new window after confirmation.
    await page.addInitScript(() => { window.open = () => { document.documentElement.dataset.unexpectedPopup = "true"; return null; }; });
    const dialog = await openDetails(page);
    const image = dialog.getByRole("img", { name: "Payment QA 收據圖片" });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(state.writes).toEqual([]);
    const deduction = dialog.getByLabel("確認付款扣除堂數");
    if (scenario.installment === 1) { await expect(deduction).toHaveValue("0"); await deduction.fill(scenario.deduction); }
    else await expect(deduction).toHaveCount(0);
    page.once("dialog", async confirmation => { expect(confirmation.message()).toContain(`首 ${scenario.deduction} 堂`); await confirmation.accept(); });
    await dialog.getByRole("button", { name: "Admin 確認付款", exact: true }).click();
    await expect(dialog.getByText(/付款已確認；已通知學生／教練/)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Admin 確認付款", exact: true })).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-unexpected-popup")).toBeNull();
    await expect(dialog.getByLabel("Package 已上堂數")).toHaveValue(String(2 + Number(scenario.deduction)));
    await expect(dialog.getByLabel("Package 剩餘堂數")).toHaveValue(String(10 - Number(scenario.deduction)));
    expect(state.writes).toEqual([{ method: "PATCH", path: scenario.category ? `/api/admin/installment-plans/61/payments/${scenario.installment}/confirm` : "/api/admin/courses/51/installment-paid",
      body: scenario.category ? { amount: 2400, deduct_lessons: Number(scenario.deduction) } : { student_id: 404, installment_no: scenario.installment, deduct_lessons: Number(scenario.deduction) } }]);
    expect(state.unexpected).toEqual([]);
  });
}

/** [F004][S002] Invalid and cancelled confirmations must never mutate money or package counts. */
test("invalid deductions and cancelled confirmation do not write", async ({ page }) => {
  const state = await fixture(page);
  const dialog = await openDetails(page);
  for (const invalid of ["", "-1", "1.25", "1000"]) {
    await dialog.getByLabel("確認付款扣除堂數").fill(invalid);
    await dialog.getByRole("button", { name: "Admin 確認付款", exact: true }).click();
    await expect(dialog.getByText("扣堂數必須為 0–999，以 0.5 堂為單位。", { exact: true })).toBeVisible();
    expect(state.writes).toEqual([]);
  }
  await dialog.getByLabel("確認付款扣除堂數").fill("3");
  page.once("dialog", confirmation => confirmation.dismiss());
  await dialog.getByRole("button", { name: "Admin 確認付款", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Admin 確認付款", exact: true })).toBeEnabled();
  expect(state.writes).toEqual([]);
});

/** [F004][S002] Counts stay draft until accepted and use the linked course endpoint without confirming payment. */
test("package counts save uses audited course endpoint and survives reopening", async ({ page }) => {
  const state = await fixture(page);
  let dialog = await openDetails(page);
  await dialog.getByLabel("Package 已上堂數").fill("5");
  await expect(dialog.getByLabel("Package 剩餘堂數")).toHaveValue("7");
  expect(state.writes).toEqual([]);
  page.once("dialog", confirmation => confirmation.dismiss());
  await dialog.getByRole("button", { name: "儲存 package 堂數" }).click();
  expect(state.writes).toEqual([]);
  page.once("dialog", confirmation => confirmation.accept());
  await dialog.getByRole("button", { name: "儲存 package 堂數" }).click();
  await expect(dialog.getByText("Package 堂數已更新。", { exact: true })).toBeVisible();
  expect(state.writes).toEqual([{ method: "PATCH", path: "/api/admin/courses/51/lesson-counts", body: { attended_lessons: 5, reason: "付款紀錄頁修正 package 堂數" } }]);
  await expect(dialog.getByRole("button", { name: "Admin 確認付款", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "關閉", exact: true }).first().click();
  await page.getByRole("table").getByRole("button", { name: /詳情/ }).first().click();
  dialog = page.getByRole("dialog", { name: "付款詳情" });
  await expect(dialog.getByLabel("Package 已上堂數")).toHaveValue("5");
  await expect(dialog.getByLabel("Package 剩餘堂數")).toHaveValue("7");
  expect(state.unexpected).toEqual([]);
});

for (const failure of ["denied", "unacknowledged"] as const) {
  /** [F004][S002] Failed or stale server acknowledgements must not claim a balance correction succeeded. */
  test(`package count ${failure} response does not show success`, async ({ page }) => {
    const state = await fixture(page);
    state.rejectCounts = failure === "denied";
    state.mismatchCounts = failure === "unacknowledged";
    const dialog = await openDetails(page);
    await dialog.getByLabel("Package 剩餘堂數").fill("8");
    await expect(dialog.getByLabel("Package 已上堂數")).toHaveValue("4");
    page.once("dialog", confirmation => confirmation.accept());
    await dialog.getByRole("button", { name: "儲存 package 堂數" }).click();
    await expect(dialog.getByRole("alert")).toContainText(failure === "denied" ? "Count correction denied" : "伺服器尚未確認堂數更新");
    await expect(dialog.getByText("Package 堂數已更新。", { exact: true })).toHaveCount(0);
    // [F006][S003] Explicit rejections must surface after exactly one save request.
    expect(state.writes).toHaveLength(1);
    expect(state.writes.every(write => write.method === "PATCH" && write.path === "/api/admin/courses/51/lesson-counts" && write.body.attended_lessons === 4)).toBe(true);
    expect(state.unexpected).toEqual([]);
  });
}

/** [F004][S007] Inclusive HKT day bounds and coach selection match all export query parameters. */
test("HKT date, coach, and chronological sorting align list and all exports", async ({ page }) => {
  const state = await fixture(page, [
    payment({ id: "end", label: "End boundary", created_at: "2026-12-01T15:59:59.999Z" }),
    payment({ id: "before", label: "Before day", created_at: "2026-11-30T15:59:59.999Z" }),
    payment({ id: "middle", label: "Middle time", created_at: "2026-12-01T04:30:00Z" }),
    payment({ id: "other", label: "Other coach", coach_id: 8 }),
    payment({ id: "after", label: "After day", created_at: "2026-12-01T16:00:00Z" }),
    payment({ id: "start", label: "Start boundary", created_at: "2026-11-30T16:00:00Z" })
  ]);
  await page.goto("/admin/payments");
  await page.getByLabel("付款開始日期").fill("2026-12-01");
  await page.getByLabel("付款結束日期").fill("2026-12-01");
  await page.getByLabel("按教練篩選").selectOption("7");
  await page.getByRole("combobox").filter({ has: page.locator('option[value="pending_confirmation"]') }).selectOption("pending_confirmation");
  await page.getByPlaceholder("搜尋學員姓名 / 電話 / 項目").fill("  QA  ");
  const labels = page.getByRole("table").locator("tbody tr td:nth-child(2)");
  await expect(labels).toHaveText(["End boundary", "Middle time", "Start boundary"]);
  for (const [value, order, expected] of [["oldest", "asc", ["Start boundary", "Middle time", "End boundary"]], ["newest", "desc", ["End boundary", "Middle time", "Start boundary"]]] as const) {
    await page.getByLabel("付款時間排序").selectOption(value);
    await expect(labels).toHaveText([...expected]);
    const query = { start_date: "2026-12-01", end_date: "2026-12-01", coach_id: "7", status: "pending_confirmation", q: "QA", sort_order: order };
    await expect.poll(() => Object.fromEntries(state.reads.at(-1)!.searchParams)).toEqual(query);
    for (const name of ["Excel", "Excel＋付款證明（ZIP）"]) {
      const downloaded = page.waitForEvent("download");
      await page.getByRole("button", { name, exact: true }).click();
      await downloaded;
      expect(Object.fromEntries(state.exports.at(-1)!.searchParams)).toEqual(query);
    }
  }
  expect(state.exports.map(url => url.pathname)).toEqual(Array(2).fill(["/api/admin/payment-records/export.xlsx", "/api/admin/payment-records/export.zip"]).flat());
  expect(state.writes).toEqual([]);
  expect(state.unexpected).toEqual([]);
});

/** [F004][S002] Clerk receipt review must not expose privileged payment/count mutation controls. */
test("clerk can preview proof but cannot confirm or correct counts", async ({ page }) => {
  const state = await fixture(page, [payment()], "CLERK");
  await page.goto("/admin/payments");
  await page.getByRole("table").getByRole("button", { name: /詳情/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "付款詳情" });
  await expect(dialog.getByRole("img", { name: "Payment QA 收據圖片" })).toBeVisible();
  await expect(dialog.getByLabel("Package 已上堂數")).toHaveCount(0);
  await expect(dialog.getByLabel("確認付款扣除堂數")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Admin 確認付款", exact: true })).toHaveCount(0);
  expect(state.writes).toEqual([]);
});
