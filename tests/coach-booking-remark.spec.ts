/** [F008][S006] Booking notes persist, render as text and retain drafts on failure. */
import { test, expect } from "@playwright/test";

test.use({ channel: process.env.SIGNATURE_TEST_BROWSER_CHANNEL, timezoneId: "Asia/Hong_Kong", serviceWorkers: "block", video: "off" });

for (const width of [390, 1280]) {
  test(`${width}px booking remark create edit clear`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.setFixedTime(new Date("2026-12-03T07:00:00Z"));
    await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "COACH", username: "qa" })));
    let remark = "";
    let fail = true;
    let bookingPayload: Record<string, unknown> | null = null;
    await page.route("**/api/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/coach/bookings" && route.request().method() === "POST") {
        bookingPayload = route.request().postDataJSON();
        return route.fulfill({ json: { id: 23 } });
      }
      if (path.endsWith("/remark")) {
        if (fail) { fail = false; return route.fulfill({ status: 500, json: { detail: "Retry" } }); }
        remark = route.request().postDataJSON().booking_remark.trim();
        return route.fulfill({ json: { booking_remark: remark } });
      }
      if (route.request().method() !== "GET") return route.fulfill({ status: 405 });
      if (path === "/api/auth/me") return route.fulfill({ json: { role: "COACH", username: "qa" } });
      if (path === "/api/coach/me") return route.fulfill({ json: { id: 7, full_name: "QA", phone: "90000000" } });
      if (path === "/api/coach/pending-students") return route.fulfill({ json: [{ enrollment_id: 23, course_id: 23, student_id: 405, student_name: "New Booking QA", student_phone: "90000002", course_title: "Yoga", branch_name: "SW", total_lessons: 10, placeholder_start: "2026-12-03T18:00:00" }] });
      if (path === "/api/coach/sessions") return route.fulfill({ json: [{ enrollment_id: 22, student_id: 404, student_name: "Remark QA", student_phone: "90000001", coach_id: 7, category_name: "Yoga", category_id: 1, session_date: "2026-12-03", original_session_date: "2026-12-01", start_time: "18:00", end_time: "19:00", branch_name: "SW", checkin_pin: "", coach_time_confirmed: true, attendance_status: "未簽到", course_title: "Yoga", booking_remark: remark }] });
      return route.fulfill({ json: [] });
    });
    await page.goto("/coach-portal?tab=schedule");
    const card = page.getByRole("listitem").filter({ hasText: "Remark QA" }).first();
    // [F008][S005] Reminder targets this student's phone and exact booked date/time without sending.
    const reminder = card.getByRole("link", { name: "WhatsApp 提醒" });
    await expect(reminder).toBeVisible();
    const reminderUrl = new URL((await reminder.getAttribute("href"))!);
    expect(reminderUrl.pathname).toBe("/85290000001");
    expect(reminderUrl.searchParams.get("text")).toBe("Hello, 提提你（2026-12-03） (18:00） Zomate Fitness 見😁");
    // [F008][S006] Note actions stay hidden until the lesson overflow is expanded.
    await expect(card.getByRole("button", { name: "＋ 新增備註" })).toHaveCount(0);
    await card.getByRole("button", { name: "Remark QA課堂選項" }).click();
    const addNote = card.getByRole("button", { name: "＋ 新增備註" });
    // [F008][S006] Mobile controls have large hit areas and focus the readable input.
    expect((await addNote.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    await addNote.click();
    await expect(card.getByRole("textbox")).toBeFocused();
    await expect(card.getByRole("textbox")).toHaveCSS("font-size", "16px");
    for (const name of ["儲存備註", "取消"]) {
      expect((await card.getByRole("button", { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(56);
    }
    await card.getByRole("textbox").fill("帶毛巾\n<script>plain text</script>");
    await card.getByRole("button", { name: "儲存備註" }).click();
    await expect(card.getByRole("alert")).toContainText("儲存失敗");
    await expect(card.getByRole("textbox")).toHaveValue("帶毛巾\n<script>plain text</script>");
    await card.getByRole("button", { name: "儲存備註" }).click();
    await expect(card).toContainText("備註：帶毛巾");
    await page.reload();
    await expect(card).toContainText("<script>plain text</script>");
    await expect(card.getByRole("button", { name: "編輯備註" })).toHaveCount(0);
    await card.getByRole("button", { name: "Remark QA課堂選項" }).click();
    // [F008][S006] Shareable capture uses synthetic QA data, never real student records.
    await page.screenshot({ path: `test-results/booking-remark-${width}px.png`, fullPage: true });
    // [F008][S006] Tap the saved text itself, not just the edit label.
    await card.getByText("備註：帶毛巾", { exact: false }).click();
    await expect(card.getByRole("textbox")).toBeFocused();
    await card.getByRole("textbox").fill("未儲存草稿");
    await card.getByRole("button", { name: "取消", exact: true }).click();
    await expect(card).toContainText("<script>plain text</script>");
    await card.getByRole("button", { name: "編輯備註" }).click();
    await card.getByRole("textbox").fill("");
    await card.getByRole("button", { name: "儲存備註" }).click();
    await expect(card.getByRole("button", { name: "＋ 新增備註" })).toBeVisible();
    await page.getByRole("button", { name: "新增學員上堂時間" }).click();
    await page.getByRole("button").filter({ hasText: "New Booking QA" }).click();
    await page.getByLabel("Booking 備註（選填）").fill("新增預約備註");
    await page.getByRole("button", { name: "確認排程", exact: true }).click();
    await expect.poll(() => bookingPayload?.booking_remark).toBe("新增預約備註");
  });
}
