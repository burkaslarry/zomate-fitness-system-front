/** [F007][S005] Exercise the real API client's multipart payload without network or dependencies. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

/** [F007][S005] Verify plan precedence, course-only targeting and original upload fields. */
async function main() {
  const source = fs.readFileSync(require.resolve("../lib/api.ts"), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const calls = [];
  const context = { exports: {}, process: { env: {} }, FormData, Headers,
    fetch: async (url, options) => {
      // [F007][S005] Capture requests locally; never send payment evidence to a server.
      calls.push({ url, ...options });
      return { ok: true, json: async () => ({ ok: true }) };
    } };
  vm.runInNewContext(compiled, context);
  const file = new File(["test proof"], "proof.txt", { type: "text/plain" });
  for (const ids of [
    { course_enrollment_id: 10, installment_plan_id: 20 },
    { course_enrollment_id: 10 },
    { installment_plan_id: 20 },
  ]) {
    await context.exports.api.coachUploadStudentReceipt(7, {
      ...ids, file, installment_no: 2, full_payment: false, send_whatsapp: true, coach_id: 3,
    });
    const call = calls.at(-1);
    const form = call.body;
    assert.equal(form.has("course_enrollment_id"), ids.installment_plan_id == null);
    assert.equal(form.has("installment_plan_id"), ids.installment_plan_id != null);
    assert.equal(form.get("installment_no"), "2");
    assert.equal(form.get("full_payment"), "false");
    assert.equal(form.get("send_whatsapp"), "true");
    assert.equal(form.get("coach_id"), "3");
    assert.equal(form.get("file").name, "proof.txt");
    assert.equal(call.method, "POST");
    assert.equal(call.url, "/api/coach/students/7/receipts");
  }
  assert.equal(calls.length, 3);
  console.log("[F007][S005] PASS: linked-plan, course-only and plan-only second-installment uploads.");
}

main().catch((error) => {
  // [F007][S005] Fail the check on any multipart regression.
  console.error("[F007][S005] Error:", error);
  process.exitCode = 1;
});
