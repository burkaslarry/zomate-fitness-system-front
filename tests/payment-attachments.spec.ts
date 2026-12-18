/** [F004][S002] Attachment column downloads existing files and uploads missing evidence without confirmation. */
import { test, expect } from "@playwright/test";

test.use({ channel: "chrome", video: "off", serviceWorkers: "block" });
test("payment attachment column supports direct upload and refresh", async ({ page }) => {
  let attached = false;
  const mutations: string[] = [];
  await page.addInitScript(() => localStorage.setItem("zomate_auth_session", JSON.stringify({ token: "offline", role: "ADMIN", username: "qa" })));
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST") {
      mutations.push(path);
      expect(request.postDataBuffer()?.toString()).toContain('name="send_whatsapp"\r\n\r\nfalse');
      expect(request.postDataBuffer()?.toString()).toContain('name="renewal_id"\r\n\r\n2');
      attached = true;
      return route.fulfill({ json: { id: 92, file_url: "/uploads/proof.pdf" } });
    }
    if (path === "/api/auth/me") return route.fulfill({ json: { role: "ADMIN", username: "qa" } });
    if (path === "/api/admin/payment-records") return route.fulfill({ json: { records: [1, 2].map(id => ({ id: `renewal-${id}`, record_type: "renewal", ref_id: id, student_id: id, student_name: `Student ${id}`, student_phone: "90000000", amount: 1000, label: "QA", status: "paid", created_at: "2026-12-18T04:00:00Z", receipt_id: id === 1 ? 91 : attached ? 92 : null, receipt_url: id === 1 || attached ? "/uploads/proof.pdf" : null })) } });
    if (/\/api\/receipts\/\d+\/download/.test(path)) return route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4 fixture" });
    return route.fulfill({ json: [] });
  });
  await page.goto("/admin/payments");
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader", { name: "附件", exact: true })).toBeVisible();
  // [F004][S002] White action buttons remain black and horizontal at tablet widths.
  await page.setViewportSize({ width: 1024, height: 768 });
  const details = table.getByRole("button", { name: /詳情/ }).first();
  await expect(details).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(details).toHaveCSS("white-space", "nowrap");
  await expect(table.getByRole("link", { name: "開啟", exact: true }).first()).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(table.getByRole("row").filter({ hasText: "Student 1" }).getByRole("link", { name: "開啟", exact: true })).toBeVisible();
  const missing = table.getByRole("row").filter({ hasText: "Student 2" });
  await expect(missing).toContainText("上傳附件");
  await missing.getByLabel("上傳附件：Student 2 QA").setInputFiles({ name: "proof.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 fixture") });
  await expect(missing.getByRole("link", { name: "開啟", exact: true })).toBeVisible();
  expect(mutations).toHaveLength(1);
  await expect(page.getByRole("dialog", { name: "付款詳情" })).toHaveCount(0);
  await page.reload();
  await expect(table.getByRole("row").filter({ hasText: "Student 2" }).getByRole("link", { name: "開啟", exact: true })).toBeVisible();
});
