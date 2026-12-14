/** [F003][S005] Coach balance refresh and private titles use isolated, mutable API fixtures. */
import { test, expect, type Page } from "@playwright/test";

test.use({ channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL, video: "off", timezoneId: "Asia/Hong_Kong", serviceWorkers: "block" });

/** [F007][S005] Fulfill every API request in memory; abort every external non-API request. */
async function fixture(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-01T07:05:00Z"));
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "COACH", username: "qa" })));
  const state = { balance: 8, payment: "Initial package", reads: { payments: 0, students: 0, records: 0 }, writes: [] as Record<string, unknown>[], unexpectedWrites: [] as string[] };
  await page.route("**/*", async route => {
    // [F007][S005] No API route can fall through to the dev proxy or production backend.
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (!path.startsWith("/api/") && path !== "/api") {
      if (!["localhost", "127.0.0.1"].includes(url.hostname)) return route.abort();
      return route.continue();
    }
    if (path === "/api/coach/personal-blocks" && req.method() === "POST") {
      const payload = req.postDataJSON();
      state.writes.push(payload);
      return route.fulfill({ json: { id: 99, coach_id: 7, kind: "personal", ...payload, start_at: `${payload.day}T09:00:00`, end_at: `${payload.day}T10:00:00` } });
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method())) {
      state.unexpectedWrites.push(`${req.method()} ${path}`);
      return route.fulfill({ status: 405, json: { detail: "Unexpected fixture mutation" } });
    }
    if (path === "/api/coach/me") return route.fulfill({ json: { id: 7, full_name: "QA Coach", phone: "90000000", branch_name: "QA" } });
    if (path === "/api/auth/me") return route.fulfill({ json: { role: "COACH", username: "qa" } });
    if (path === "/api/coach/student-payments") {
      state.reads.payments++;
      return route.fulfill({ json: [{ student_id: 404, student_name: "Balance QA", student_phone: "90000001", course_id: 11, course_title: state.payment, payment_status: "Paid", installment_status: "已付款", signature_image_url: null }] });
    }
    if (path === "/api/coach/students") {
      state.reads.students++;
      return route.fulfill({ json: [{ student_id: 404, full_name: "Balance QA", phone: "90000001", lesson_balance: state.balance, enrollment_count: 1, packages: [{ enrollment_id: 22, course_title: "QA Yoga", total_lessons: 12, used_lessons: 12 - state.balance, remaining_lessons: state.balance, coach_time_confirmed: true }] }] });
    }
    if (path === "/api/coach/students/404") {
      state.reads.records++;
      return route.fulfill({ json: { student_id: 404, full_name: "Balance QA", phone: "90000001", date_of_birth: "1995-04-12", hkid: "A123", email: "qa@example.test", emergency_contact_name: "Contact QA", emergency_contact_relationship: "父親", emergency_contact_phone: "90000002", lesson_balance: state.balance, lesson_credits_available: state.balance, enrollments: [], sessions: [], attendance: [], checkins: [], category_enrollments: [] } });
    }
    return route.fulfill({ json: [] });
  });
  return state;
}

for (const width of [390, 1280]) {
  /** [F003][S005] Both responsive payment buttons update roster and open student records. */
  test(`${width}px: payment and student refresh fetch current balances`, async ({ page }) => {
    const state = await fixture(page, width);
    await page.goto("/coach-portal?tab=payments");
    await expect(page.getByText("Initial package", { exact: true }).filter({ visible: true })).toBeVisible();
    const initial = { ...state.reads };
    state.balance = 5;
    state.payment = "Updated package";
    await page.getByRole("button", { name: "重新整理堂數", exact: true }).click();
    await expect(page.getByText("Updated package", { exact: true }).filter({ visible: true })).toBeVisible();
    expect(state.reads.payments).toBeGreaterThan(initial.payments);
    expect(state.reads.students).toBeGreaterThan(initial.students);
    await page.locator('a[href="/coach-portal?tab=students"]').filter({ visible: true }).first().click();
    const student = page.getByRole("button").filter({ hasText: "Balance QA" });
    await expect(student).toContainText("餘 5 堂");
    await student.click();
    if (width === 390) {
      await expect(page).toHaveURL(/\/coach-portal\/students\/404$/);
      await expect(page.getByRole("heading", { name: "學生詳情", exact: true })).toBeVisible();
      await expect(page.getByLabel("學生資料", { exact: true })).toContainText("餘下 5/12 堂");
      state.balance = 3;
      await page.getByRole("button", { name: "更新", exact: true }).click();
      await expect(page.getByLabel("學生資料", { exact: true })).toContainText("餘下 3/12 堂");
      await page.getByRole("button", { name: "Package", exact: true }).click();
      await expect(page.getByRole("region", { name: "Package 進度" })).toContainText("餘下 3/12 堂");
      // [F008][S005] Fourth mobile tab renders saved form basics and explicit historical gaps.
      await page.getByRole("button", { name: "基本資料", exact: true }).click();
      const basics = page.getByRole("region", { name: "報名表基本資料" });
      for (const value of ["1995-04-12", "A123", "qa@example.test", "Contact QA", "90000002", "未記錄"]) await expect(basics).toContainText(value);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expect(page.getByRole("link", { name: /續約加堂數/ })).toHaveAttribute("href", /reg-course\?student=90000001/);
      await page.getByRole("link", { name: "‹ 返回", exact: true }).click();
      await expect(page.getByRole("heading", { name: "我的學生", exact: true })).toBeVisible();
      expect(state.unexpectedWrites).toEqual([]);
      return;
    }
    const sheet = page.getByRole("dialog", { name: /學員詳情/ });
    await expect(sheet.getByRole("heading", { name: "Balance QA · 餘 5 堂", exact: true })).toBeVisible();
    await expect(sheet.getByRole("region", { name: "Package 進度" })).toContainText("餘下 5/12 堂");
    const before = { ...state.reads };
    state.balance = 3;
    state.payment = "Latest package";
    await sheet.getByRole("button", { name: "更新堂數", exact: true }).click();
    await expect(sheet.getByRole("heading", { name: "Balance QA · 餘 3 堂", exact: true })).toBeVisible();
    await expect(sheet.getByRole("region", { name: "Package 進度" })).toContainText("餘下 3/12 堂");
    expect(state.reads.payments).toBeGreaterThan(before.payments);
    expect(state.reads.students).toBeGreaterThan(before.students);
    expect(state.reads.records).toBeGreaterThan(before.records);
    await sheet.getByRole("button", { name: "關閉學員詳情" }).click();
    await expect(student).toContainText("餘 3 堂");
    await page.locator('a[href="/coach-portal?tab=payments"]').filter({ visible: true }).first().click();
    await expect(page.getByText("Latest package", { exact: true }).filter({ visible: true })).toBeVisible();
    expect(state.unexpectedWrites).toEqual([]);
    expect(state.writes).toEqual([]);
  });
}

/** [F003][S005] Completed history is detail-only; receipts remain inside their owning package. */
test("renewed student keeps completed package history and scoped receipt actions", async ({ page }) => {
  await fixture(page, 390);
  const packages = [
    { enrollment_id: 67, course_title: "完成舊套票", total_lessons: 1, used_lessons: 1, remaining_lessons: 0, legacy_prior_lessons: 9, coach_time_confirmed: true },
    { enrollment_id: 111, course_title: "新十堂套票", total_lessons: 10, used_lessons: 0, remaining_lessons: 10, coach_time_confirmed: false }
  ];
  await page.route("**/api/coach/students?**", route => route.fulfill({ json: [{ student_id: 404, full_name: "Balance QA", phone: "90000001", lesson_balance: 10, enrollment_count: 2, packages }] }));
  await page.route("**/api/coach/students/404?**", route => route.fulfill({ json: {
    student_id: 404, full_name: "Balance QA", phone: "90000001", lesson_balance: 10,
    enrollments: packages.map(pkg => ({ ...pkg, receipt_available: pkg.enrollment_id === 111, amount_total: 7600, amount_paid: 7600, payment_status: "Paid", installment_status: "全數已付", payment_records: pkg.enrollment_id === 111 ? [{ reference: "full", amount: 7600, receipt_id: 29, status: "paid", payment_method: "visa" }] : [] })),
    receipts: [{ id: 29, source: "RENEWAL", amount: 7600, file_url: "/uploads/proof.jpg", created_at: "2026-12-03T05:30:00Z" }], attendance: [], checkins: [], category_enrollments: []
  } }));
  // [F008][S005] Include a completed imported package and independently numbered renewal bookings.
  await page.route("**/api/coach/sessions?**", route => route.fulfill({ json: [
    { enrollment_id: 67, student_id: 404, student_name: "Balance QA", session_date: "2026-11-24", start_time: "12:30", end_time: "13:30", course_title: "完成舊套票", coach_time_confirmed: true, attendance_status: "已簽到", lesson_no: 10, total_lessons: 10 },
    { enrollment_id: 111, student_id: 404, student_name: "Balance QA", session_date: "2026-12-01", start_time: "12:30", end_time: "13:30", course_title: "新十堂套票", coach_time_confirmed: true, attendance_status: "已簽到", lesson_no: 1, total_lessons: 10 },
    { enrollment_id: 111, student_id: 404, student_name: "Balance QA", session_date: "2026-12-08", start_time: "12:30", end_time: "13:30", course_title: "新十堂套票", coach_time_confirmed: true, attendance_status: "未簽到", lesson_no: 2, total_lessons: 10 },
    { enrollment_id: 111, student_id: 405, student_name: "Other student", session_date: "2026-12-08", start_time: "14:30", end_time: "15:30", course_title: "Other package", coach_time_confirmed: true, attendance_status: "未簽到", lesson_no: 1, total_lessons: 10 }
  ] }));
  await page.goto("/coach-portal?tab=students");
  const student = page.getByRole("button").filter({ hasText: "Balance QA" });
  await expect(student).toContainText("新十堂套票");
  await expect(student).not.toContainText("完成舊套票");
  await expect(student).toContainText("1 個 active package");
  await student.click();
  const history = page.getByRole("region", { name: "課程紀錄", exact: true });
  for (const label of ["第 10/10 堂", "第 1/10 堂", "第 2/10 堂", "Package #67", "Package #111", "2026 年 11 月", "2026 年 12 月"]) await expect(history).toContainText(label);
  await expect(history).not.toContainText("Other student");
  await expect(history.getByRole("listitem")).toHaveCount(3);
  // [F008][S005] Optional release evidence uses synthetic fixtures on the deployed frontend.
  if (process.env.COACH_HISTORY_SCREENSHOT) {
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    await history.screenshot({ path: process.env.COACH_HISTORY_SCREENSHOT });
  }
  await page.getByLabel("選擇 Package", { exact: true }).selectOption("67");
  await expect(history.getByRole("listitem")).toHaveCount(3);
  await expect(history.getByRole("listitem").first()).toContainText("第 2/10 堂");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Package", exact: true }).click();
  await expect(page.getByRole("region", { name: "Package 進度" })).toContainText("完成舊套票");
  await expect(page.getByRole("region", { name: "Package 進度" })).toContainText("餘下 0/10 堂");
  // [F008][S005] Identical package IDs remain attached to their own history, balances and payments.
  for (const [title, id] of [["完成舊套票", 67], ["新十堂套票", 111]] as const) {
    await expect(page.getByRole("region", { name: "Package 進度" }).getByRole("article").filter({ hasText: title })).toContainText(`Package #${id}`);
    await expect(page.getByRole("option", { name: new RegExp(`Package #${id} ·`) })).toHaveCount(1);
  }
  await page.getByRole("button", { name: "收費", exact: true }).click();
  for (const [title, id] of [["完成舊套票", 67], ["新十堂套票", 111]] as const) {
    await expect(page.getByRole("region", { name: "收費記錄" }).getByRole("article").filter({ hasText: title })).toContainText(`Package #${id}`);
  }
  const newPackage = page.getByRole("article").filter({ hasText: "新十堂套票" });
  await expect(newPackage.getByRole("button", { name: "開啟收據 PDF", exact: true })).toBeVisible();
  await expect(newPackage.getByRole("button", { name: /開啟付款憑證/ })).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "完成舊套票" }).getByRole("button")).toHaveCount(0);
});

/** [F003][S003] Custom text trims on save, resets for the next block, and defaults when blank. */
test("personal block stores custom title and preserves blank fallback", async ({ page }) => {
  const state = await fixture(page, 390);
  await page.goto("/coach-portal?tab=schedule");
  for (const title of ["  私人安排：開會  ", "   "]) {
    await page.getByRole("button", { name: "新增學員上堂時間" }).click();
    await page.getByRole("button", { name: /其他事項/ }).click();
    const input = page.getByRole("textbox", { name: "事項內容" });
    await expect(input).toHaveValue("");
    await expect(input).toHaveAttribute("maxlength", "200");
    await input.fill(title);
    await page.getByRole("button", { name: "加入其他事項", exact: true }).click();
    await expect(page.getByRole("heading", { name: "加入其他事項", exact: true })).toHaveCount(0);
  }
  expect(state.writes.map(row => row.title)).toEqual(["私人安排：開會", "其他事項"]);
  expect(state.writes.every(row => row.coach_id === 7)).toBe(true);
  expect(state.unexpectedWrites).toEqual([]);
});

/** [F008][S005] iPhone navigation starts at dashboard; week picker, students and receipts remain reachable. */
test("iPhone coach dashboard and weekly agenda navigation", async ({ page }) => {
  await fixture(page, 390);
  await page.route("**/api/coach/sessions**", route => route.fulfill({ json: [{
    enrollment_id: 22, student_id: 404, student_name: "Balance QA", student_phone: "90000001",
    session_date: "2026-12-01", start_time: "15:00", end_time: "16:00", course_title: "QA Yoga",
    coach_time_confirmed: true, attendance_status: "未簽到", remaining_lessons: 0, lesson_no: 2, total_lessons: 10, branch_name: "QA",
  }] }));
  await page.goto("/coach-portal");
  const nav = page.getByRole("navigation", { name: "教練主要導航" });
  await expect(page.getByRole("heading", { name: "教練工作台", exact: true })).toBeVisible();
  await expect(nav.getByRole("link")).toHaveText(["儀表板", "課堂", "學生", "回顧"]);
  await expect(nav.getByRole("link", { name: "儀表板" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Balance QA", exact: true })).toBeVisible();
  await expect(page.getByText("15:00–16:00 · 未簽到")).toBeVisible();
  await expect(page.getByText(/本月實拿|累計收入|收入追蹤/)).toHaveCount(0);
  await nav.getByRole("link", { name: "課堂", exact: true }).click();
  const week = page.getByLabel("本週日期", { exact: true });
  await expect(week).toBeVisible();
  await expect(week.getByRole("button")).toHaveCount(7);
  await expect(week.getByRole("button", { pressed: true })).toContainText("1");
  await expect(page.getByText("第 2/10 堂", { exact: true }).filter({ visible: true })).toBeVisible();
  const cards = page.getByRole("region", { name: "當日課堂", exact: true });
  await expect(cards.getByText("已排定", { exact: true })).toBeVisible();
  await expect(cards.getByRole("button", { name: "改期", exact: true })).toHaveCount(0);
  await cards.getByRole("button", { name: "Balance QA課堂選項" }).click();
  await expect(cards.getByRole("button", { name: "改期", exact: true })).toBeVisible();
  await cards.getByRole("button", { name: "Balance QA課堂選項" }).click();
  await page.screenshot({ path: "../output/coach-mobile-lessons.png" });
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(page.getByLabel("完整月曆", { exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "學生", exact: true }).click();
  await expect(page.getByRole("heading", { name: "我的學生", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Balance QA/ })).toContainText("餘下 8/12 堂");
  await page.getByRole("button", { name: "快上完", exact: true }).click();
  await expect(page.getByRole("button", { name: /Balance QA/ })).toHaveCount(0);
  await page.getByRole("button", { name: "全部", exact: true }).click();
  await page.getByRole("link", { name: "付款紀錄／收據", exact: true }).click();
  await expect(page.getByText("Initial package", { exact: true }).filter({ visible: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

/** [F008][S005] View changes must not fetch unrelated data or fail when that transport is unavailable. */
test("desktop lessons show calendar only in month mode and reuse loaded data", async ({ page }) => {
  const state = await fixture(page, 1280);
  await page.goto("/coach-portal?tab=schedule");
  await expect(page.getByLabel("教練排程日曆", { exact: true })).toBeVisible();
  await expect.poll(() => state.reads.students).toBeGreaterThan(0);
  // [F008][S005] Capture after initial coach resolution has finished loading its roster.
  await page.waitForLoadState("networkidle");
  const reads = { ...state.reads };
  await page.route("**/api/coach/student-payments**", route => route.abort("failed"));
  await expect(page.getByLabel("本週日期", { exact: true })).toBeVisible();
  await expect(page.getByLabel("每週時間表", { exact: true })).toBeHidden();
  await expect(page.getByRole("region", { name: "當日課堂", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "行程", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(page.getByLabel("完整月曆", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "週", exact: true }).click();
  await expect(page.getByLabel("完整月曆", { exact: true })).toBeHidden();
  await expect(page.getByLabel("本週日期", { exact: true })).toBeVisible();
  await expect(page.getByText(/TypeError|Load Failed|Failed to fetch/)).toHaveCount(0);
  expect(state.reads).toEqual(reads);
});

/** [F003][S005] Pushed mobile detail groups actual lessons by month and supports browser back. */
test("mobile student detail shows month grouped records", async ({ page }) => {
  await fixture(page, 390);
  await page.route("**/api/coach/sessions**", route => route.fulfill({ json: [
    { enrollment_id: 22, student_id: 404, student_name: "Balance QA", session_date: "2026-12-01", start_time: "15:00", end_time: "16:00", course_title: "QA Yoga", coach_time_confirmed: true, attendance_status: "已簽到" },
    { enrollment_id: 22, student_id: 404, student_name: "Balance QA", session_date: "2026-11-24", start_time: "15:00", end_time: "16:00", course_title: "QA Yoga", coach_time_confirmed: true, attendance_status: "已簽到" }
  ] }));
  await page.goto("/coach-portal?tab=students");
  await page.getByRole("button", { name: /Balance QA/ }).click();
  await expect(page).toHaveURL(/\/students\/404$/);
  await expect(page.getByRole("heading", { name: "2026 年 12 月" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "2026 年 11 月" })).toBeVisible();
  await expect(page.getByText("已出席", { exact: true })).toHaveCount(2);
  await page.screenshot({ path: "../output/coach-mobile-student-detail.png", fullPage: true });
  await page.goBack();
  await expect(page.getByRole("heading", { name: "我的學生", exact: true })).toBeVisible();
});

/** [F008][S005] A phone event label opens its full day; returning restores the month view. */
test("phone month date pushes daily events", async ({ page }) => {
  await fixture(page, 390);
  await page.route("**/api/coach/sessions**", route => route.fulfill({ json: [{ enrollment_id: 22, student_id: 404, student_name: "Day QA", session_date: "2026-12-01", start_time: "15:00", end_time: "16:00", course_title: "QA Yoga", coach_time_confirmed: true, attendance_status: "未簽到", remaining_lessons: 8 }] }));
  await page.goto("/coach-portal?tab=schedule&view=month&date=2026-12-01");
  await page.getByLabel("完整月曆", { exact: true }).getByRole("button", { name: "15:00 Day QA QA Yoga", exact: true }).click();
  await expect(page).toHaveURL(/\/events\/2026-12-01$/);
  await expect(page.getByRole("region", { name: "當日課堂", exact: true })).toContainText("Day QA");
  await page.getByRole("link", { name: "‹ 返回月曆", exact: true }).click();
  await expect(page.getByLabel("完整月曆", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "月", exact: true })).toHaveAttribute("aria-pressed", "true");
});

/** [F003][S005] Legacy purchased totals, branch and actual confirmed payment facts remain visible. */
test("calendar lessons keep their ordinal after package balance reaches zero", async ({ page }) => {
  await fixture(page, 390);
  await page.route("**/api/coach/sessions**", route => route.fulfill({ json: [1, 2, 10].map(lesson => ({
    enrollment_id: 22 + lesson, student_id: 404, student_name: `Lesson ${lesson}`, session_date: "2026-12-01",
    start_time: `${String(lesson + 8).padStart(2, "0")}:00`, end_time: `${String(lesson + 9).padStart(2, "0")}:00`,
    course_title: "QA Yoga", coach_time_confirmed: true, attendance_status: "已簽到", remaining_lessons: 0,
    lesson_no: lesson, total_lessons: 10, branch_code: "TST"
  })) }));
  await page.goto("/coach-portal?tab=schedule");
  const cards = page.getByRole("region", { name: "當日課堂", exact: true });
  for (const lesson of [1, 2, 10]) await expect(cards.getByText(`第 ${lesson}/10 堂`, { exact: true })).toBeVisible();
  await expect(cards.getByText("第 0/10 堂", { exact: true })).toHaveCount(0);
});

/** [F003][S005] Payment amounts and original package capacity remain independent of calendar ordinals. */
test("student package shows original ten lessons and payment history", async ({ page }) => {
  await fixture(page, 390);
  await page.route("**/api/coach/students?**", route => route.fulfill({ json: [{ student_id: 404, packages: [{ enrollment_id: 22, course_title: "舊 package", branch_code: "TST", total_lessons: 1, legacy_prior_lessons: 9, used_lessons: 0, remaining_lessons: 1, amount_total: 6000, amount_paid: 3000 }] }] }));
  await page.route("**/api/coach/students/404?**", route => route.fulfill({ json: { student_id: 404, full_name: "Package QA", phone: "90000001", enrollments: [{ enrollment_id: 22, course_title: "舊 package", branch_code: "TST", amount_total: 6000, amount_paid: 3000, payment_records: [{ reference: "1", amount: 3000, paid_at: "2026-12-01T07:00:00Z", payment_method: "FPS", status: "paid" }] }] } }));
  await page.goto("/coach-portal/students/404");
  await expect(page.getByLabel("學生資料", { exact: true })).toContainText("餘下 1/10 堂");
  await page.getByRole("button", { name: "Package", exact: true }).click();
  await expect(page.getByRole("region", { name: "Package 進度" })).toContainText("總 10 堂 · 已上 9 堂");
  await expect(page.getByRole("region", { name: "Package 進度" })).toContainText("TST");
  await page.getByRole("button", { name: "收費", exact: true }).click();
  const payments = page.getByRole("region", { name: "收費記錄" });
  await expect(payments).toContainText("課程金額：HKD 6,000.00");
  await expect(payments).toContainText("已收：HKD 3,000.00");
  await expect(payments).toContainText("FPS");
  await expect(payments).toContainText("2026");
  await page.screenshot({ path: "../output/coach-student-payment-details.png", fullPage: true });
});
