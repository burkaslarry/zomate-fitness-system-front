/**
 * [F006][S001]
 * Feature: Shared API client (Next.js → FastAPI)
 * Step: API base & WebSocket origin resolution
 * Logic: Resolve `NEXT_PUBLIC_API_BASE_URL`, optional same-origin mocks, dev default to FastAPI, WS host for `/ws/checkins`.
 */

function normalizeApiBase(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/**
 * [F006][S001]
 * Feature: Shared API client (Next.js → FastAPI)
 * Step: API base & WebSocket origin resolution
 * Logic: Same-origin `/api` on Vercel rewrites; WS must target FastAPI host (`NEXT_PUBLIC_BACKEND_ORIGIN` or production default).
 */
export const DEFAULT_PRODUCTION_BACKEND_ORIGIN = "https://zomate-fitness-system-back.onrender.com";

/**
 * [F006][S001]
 * Feature: Shared API client (Next.js → FastAPI)
 * Step: API base & WebSocket origin resolution
 * Logic: Explicit base → mock mode → dev `127.0.0.1:8000` → production same-origin.
 */
function resolveApiBaseUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (explicit) {
    return normalizeApiBase(explicit);
  }
  if (process.env.NEXT_PUBLIC_USE_NEXT_MOCK_API === "1") {
    return "";
  }
  if (process.env.NODE_ENV === "development") {
    return "http://127.0.0.1:8000";
  }
  if (process.env.NODE_ENV === "production") {
    return DEFAULT_PRODUCTION_BACKEND_ORIGIN;
  }
  return "";
}

const API_BASE_URL = resolveApiBaseUrl();

/** Resolved API origin (empty = same-origin Next mock routes when opted in). */
export function getResolvedApiBaseUrl(): string {
  return API_BASE_URL;
}

/** Build absolute URL for uploads — prefer FastAPI `/uploads` when API base is configured. */
export function apiAssetUrl(relativeOrAbsolute: string | null | undefined): string | undefined {
  if (!relativeOrAbsolute) return undefined;
  if (relativeOrAbsolute.startsWith("data:")) return relativeOrAbsolute;
  if (/^https?:\/\//i.test(relativeOrAbsolute)) return relativeOrAbsolute;
  let path = relativeOrAbsolute.startsWith("/") ? relativeOrAbsolute : `/${relativeOrAbsolute}`;
  const base =
    API_BASE_URL ||
    (process.env.NODE_ENV === "production" ? DEFAULT_PRODUCTION_BACKEND_ORIGIN : "");
  if (path.startsWith("/api/")) {
    return base ? `${base}${path}` : path;
  }
  if (!path.startsWith("/uploads/") && !path.startsWith("/api/uploads/") && !path.includes("://")) {
    path = `/uploads/${path.replace(/^\/+/, "")}`;
  }
  if (path.startsWith("/uploads/")) {
    return base ? `${base}${path}` : `/api${path}`;
  }
  if (!base) return path;
  return `${base}${path}`;
}

export function isUsingNextMockApi(): boolean {
  return API_BASE_URL === "";
}

/**
 * [F006][S001]
 * Feature: Shared API client (Next.js → FastAPI)
 * Step: API base & WebSocket origin resolution
 * Logic: `NEXT_PUBLIC_BACKEND_ORIGIN` → `API_BASE_URL` → dev default → `DEFAULT_PRODUCTION_BACKEND_ORIGIN`.
 */
function resolveWebSocketBackendOrigin(): string {
  const envOrigin = process.env.NEXT_PUBLIC_BACKEND_ORIGIN?.trim();
  if (envOrigin) {
    return normalizeApiBase(envOrigin);
  }
  if (API_BASE_URL) {
    return API_BASE_URL;
  }
  if (process.env.NODE_ENV === "development") {
    return "http://127.0.0.1:8000";
  }
  return normalizeApiBase(DEFAULT_PRODUCTION_BACKEND_ORIGIN);
}

/**
 * [F003][S001]
 * Feature: Attendance & Today-Only QR Check-in
 * Step: QR scan / paste — realtime channel for coach calendar
 * Logic: Build `wss://`/`ws://` URL to FastAPI `/ws/checkins` using resolved backend origin.
 */
export function getCheckinsWebSocketUrl(): string {
  const base = resolveWebSocketBackendOrigin();
  const path = "/ws/checkins";
  if (base.startsWith("https://")) {
    return `wss://${base.slice(8).replace(/\/$/, "")}${path}`;
  }
  if (base.startsWith("http://")) {
    return `ws://${base.slice(7).replace(/\/$/, "")}${path}`;
  }
  return `${base.replace(/\/$/, "")}${path}`;
}

const RETRY_DELAYS_MS = [1000, 2000, 4000];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Parse FastAPI `{"detail":"..."}` or validation array into a short user-facing message. */
function errorFromApiBody(bodyText: string, fallback: string): Error {
  const raw = bodyText.trim();
  if (!raw) return new Error(fallback);
  try {
    const parsed = JSON.parse(raw) as { detail?: unknown; message?: unknown; error?: unknown };
    if (typeof parsed.message === "string") return new Error(parsed.message);
    const d = parsed.detail;
    if (typeof d === "string") return new Error(d);
    if (Array.isArray(d)) {
      const parts = d.map((item) => {
        if (item && typeof item === "object" && item !== null && "msg" in item) {
          return String((item as { msg: unknown }).msg);
        }
        return typeof item === "string" ? item : JSON.stringify(item);
      });
      const joined = parts.filter(Boolean).join("\n");
      if (joined) return new Error(joined);
    }
  } catch {
    /* plain text/HTML error body */
  }
  return new Error(raw);
}

function authErrorMessage(bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as { detail?: unknown; message?: unknown };
    const detail = typeof parsed.detail === "string" ? parsed.detail : "";
    const message = typeof parsed.message === "string" ? parsed.message : "";
    return message || detail;
  } catch {
    return bodyText.trim();
  }
}

export function isStaleAuthMessage(message: string): boolean {
  return message === "Invalid auth token." || message === "Session expired." || message === "Missing auth token.";
}

/** Safari/WebKit + generic browser network failures (often bare "Load failed"). */
export function isNetworkFetchError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.trim().toLowerCase();
  return (
    lower === "load failed" ||
    lower === "failed to fetch" ||
    lower === "networkerror when attempting to fetch resource." ||
    lower.includes("network request failed") ||
    lower.includes("signature image is too large") ||
    lower.includes("string_too_long") ||
    lower.includes("ensure this value has at most")
  );
}

/** True only for transport/network failures (not signature-size validation). */
export function isTransportNetworkError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.trim().toLowerCase();
  return (
    lower === "load failed" ||
    lower === "failed to fetch" ||
    lower === "networkerror when attempting to fetch resource." ||
    lower.includes("network request failed")
  );
}

/** Map English FastAPI/Pydantic failures to user-facing Chinese. */
function friendlyApiMessage(message: string): string | null {
  const m = message.trim();
  if (!m) return null;
  if (m === "Request validation failed.") return "資料格式有誤，請檢查必填欄位後再試。";
  if (/^String should have at most \d+ characters/i.test(m)) return "部分欄位過長，請縮短後再試。";
  if (m === "Field required") return "有必填欄位未填妥，請返回上一步檢查。";
  if (/valid date/i.test(m)) return "日期格式不正確，請重新選擇。";
  if (/request entity too large|payload too large|413/i.test(m)) return "上載內容過大（上限 100MB）。";
  return null;
}

/** Normalized message from API throws (already parsed by `errorFromApiBody` where applicable). */
export function formatApiError(err: unknown, opts?: { context?: "onboarding" | "general" }): string {
  const message = err instanceof Error ? err.message : String(err);
  if (isTransportNetworkError(err)) {
    if (opts?.context === "onboarding") {
      return "網絡連線失敗，請稍後再試。如持續失敗，請通知職員協助完成登記。";
    }
    return "網絡連線失敗，請稍後再試。";
  }
  if (isNetworkFetchError(err) && opts?.context === "onboarding") {
    return "簽名或檔案未能上載，請再試一次；如持續失敗，請通知職員協助。";
  }
  return friendlyApiMessage(message) ?? message;
}

/** Native popup — use for backend errors so users never only see raw JSON. */
export function alertApiError(err: unknown, opts?: { context?: "onboarding" | "general" }): void {
  if (typeof window === "undefined") return;
  window.alert(formatApiError(err, opts));
}

/**
 * [F006][S002]
 * Feature: Shared API client (Next.js → FastAPI)
 * Step: Bearer auth & stale session redirect
 * Logic: On 401 with expired/invalid token, notify the shell; it gets one chance to heal before logout.
 */
function redirectOnStaleAuth(path: string, status: number, bodyText: string) {
  if (status !== 401 || typeof window === "undefined") return;
  if (path === "/api/auth/login") return;
  const message = authErrorMessage(bodyText);
  if (isStaleAuthMessage(message)) {
    window.dispatchEvent(new CustomEvent("zomate_stale_auth", { detail: { path, message } }));
  }
}

/**
 * [F006][S002]
 * Feature: Shared API client (Next.js → FastAPI)
 * Step: Bearer auth & stale session redirect
 * Logic: Read JWT from `localStorage` (`zomate_auth_session`) for `Authorization: Bearer`.
 */
function authHeaders() {
  if (typeof window === "undefined") return {};
  const raw = window.localStorage.getItem("zomate_auth_session");
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as { token?: string };
    return parsed.token ? { Authorization: `Bearer ${parsed.token}` } : {};
  } catch {
    return {};
  }
}

/**
 * [F006][S003]
 * Feature: Shared API client (Next.js → FastAPI)
 * Step: JSON fetch with retries & error shaping
 * Logic: Attach Bearer headers, retry transient 5xx with backoff, normalize FastAPI `detail` into `Error`.
 */
async function request(path: string, options?: RequestInit) {
  let lastError: Error | null = null;
  const headers = new Headers(options?.headers);
  const auth = authHeaders();
  Object.entries(auth).forEach(([k, v]) => headers.set(k, v));
  const isFormData = options?.body instanceof FormData;
  if (options?.body && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  // Multipart (signature / uploads): do not retry — Safari may fail reused FormData; also avoids duplicate creates.
  const maxAttempts = isFormData ? 1 : RETRY_DELAYS_MS.length;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    // [F006][S003] Explicit API rejections must bypass the transport retry handler.
    let terminalResponse = false;
    try {
      const fullUrl = `${API_BASE_URL}${path}`;
      const res = await fetch(fullUrl, {
        ...options,
        headers
      });

      if (!res.ok) {
        const text = await res.text();
        redirectOnStaleAuth(path, res.status, text);
        const err = errorFromApiBody(text, "系統未能完成請求，請再試一次。");
        if (res.status < 500) {
          terminalResponse = true;
          throw err;
        }
        // [F006][S002] App 500s (e.g. SQL) should surface immediately — retries often end as Failed to fetch.
        const transient =
          res.status === 502 ||
          res.status === 503 ||
          res.status === 504 ||
          /timeout|unavailable|bad gateway|cloudflare/i.test(String(err.message));
        if (!transient) {
          terminalResponse = true;
          throw err;
        }
        lastError = err;
      } else {
        return res.json();
      }
    } catch (error) {
      const caught = error instanceof Error ? error : new Error(String(error));
      if (terminalResponse || isFormData) throw caught;
      // Preserve prior API error if a later retry only hits a transport failure.
      if (
        attempt > 0 &&
        lastError &&
        !isTransportNetworkError(lastError) &&
        isTransportNetworkError(caught)
      ) {
        break;
      }
      lastError = caught;
    }

    if (attempt < maxAttempts - 1) {
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }

  throw lastError ?? new Error("Request failed after retries.");
}

export async function uploadCsv(path: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  const headers = new Headers();
  const auth = authHeaders();
  Object.entries(auth).forEach(([k, v]) => headers.set(k, v));
  const res = await fetch(`${API_BASE_URL}${path}`, { method: "POST", headers, body: form });
  if (!res.ok) {
    const text = await res.text();
    redirectOnStaleAuth(path, res.status, text);
    throw errorFromApiBody(text, "Upload failed");
  }
  return res.json() as Promise<{
    imported?: number;
    updated?: number;
    skipped?: number;
    receipts_saved?: number;
  }>;
}

async function requestBlob(path: string) {
  const headers = new Headers();
  const auth = authHeaders();
  Object.entries(auth).forEach(([k, v]) => headers.set(k, v));
  const res = await fetch(`${API_BASE_URL}${path}`, { headers });
  if (!res.ok) {
    const text = await res.text();
    redirectOnStaleAuth(path, res.status, text);
    throw errorFromApiBody(text, "Request failed");
  }
  return res.blob();
}

/** Authenticated CSV download — routes live in `zomate-fitness-system-back` (FastAPI), data in `zomate_fs_*` tables. */
export async function downloadCsv(path: string, filename: string) {
  const blob = await requestBlob(path);
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Authenticated binary download (ZIP etc.). */
export async function downloadBlobFile(path: string, filename: string) {
  const blob = await requestBlob(path);
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Authenticated receipt download — Bearer required (admin / coach portal). */
export async function downloadReceiptFile(receiptId: number, filename?: string) {
  const blob = await requestBlob(`/api/receipts/${receiptId}/download`);
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || `receipt-${receiptId}`;
    a.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** @deprecated Prefer `downloadCsv()` — plain links cannot send Bearer token. */
export const csvUrl = {
  studentsExport: () => `${API_BASE_URL}/api/admin/students/export.csv`,
  branchesExport: () => `${API_BASE_URL}/api/admin/branches/export.csv`,
  coachesExport: () => `${API_BASE_URL}/api/admin/coaches/export.csv`
};

export const api = {
  /** [F003][S010] Master-only proxy attendance using the existing check-in ledger. */
  masterSessionCheckin: (enrollmentId: number, sessionDate: string) =>
    request(`/api/admin/sessions/${enrollmentId}/master-checkin`, { method: "POST", body: JSON.stringify({ session_date: sessionDate }) }),
  /** [F003][S005] Master-only correction of a manually entered attendance date. */
  updateCourseAttendanceDate: (courseId: number, attendanceId: number, payload: { session_date: string; reason: string }) =>
    request(`/api/admin/courses/${courseId}/attendance/${attendanceId}/date`, { method: "PATCH", body: JSON.stringify(payload) }),
  /** [F003][S005] Authenticated, student-bound per-course attendance history. */
  studentCourseLessons: (studentId: number, courseId: number) =>
    request(`/api/admin/students/${studentId}/courses/${courseId}/lessons`),
  login: (payload: { username: string; password: string }) =>
    request("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  me: () => request("/api/auth/me"),
  /** [F007][S004] Persist a server-validated workspace without logging out. */
  switchWorkspace: (workspace: "master" | "coach") => request("/api/auth/workspace", { method: "POST", body: JSON.stringify({ workspace }) }),
  /** [F007][S004] Change only the authenticated Master's password. */
  changeOwnPassword: (payload: { current_password: string; new_password: string }) => request("/api/auth/password", { method: "POST", body: JSON.stringify(payload) }),
  logout: () => request("/api/auth/logout", { method: "POST" }),
  health: () => request("/api/health"),
  /** Readiness — PostgreSQL（同 GET /health/db）。 */
  healthDb: () => request("/api/health/db"),
  onboarding: (payload: Record<string, unknown>) =>
    request("/api/onboarding", { method: "POST", body: JSON.stringify(payload) }),
  /** Full Zod-validated registration (F01). */
  studentsRegisterV1: (payload: Record<string, unknown>) =>
    request("/api/v1/students/register", { method: "POST", body: JSON.stringify(payload) }),
  /** [F001][S002] Multipart registration — optional `medical_clearance` file when PAR-Q has「是」. */
  createMember: (payload: {
    chinese_name: string;
    full_name: string;
    nickname?: string;
    gender: string;
    hkid: string;
    phone: string;
    date_of_birth: string;
    emergency_contact_name: string;
    emergency_contact_relationship: string;
    emergency_contact_phone: string;
    parq: Record<string, boolean>;
    medical_clearance_file_name?: string;
    medical_clearance_file?: File | null;
    pdpo_acknowledged: boolean;
    cooling_off_acknowledged: boolean;
    disclaimer_accepted: boolean;
    whatsapp_reminder_opt_in: boolean;
    digital_signature: string;
    /** Optional — onboarding no longer asks for branch/course category; payment flow sets them later. */
    branch_id?: number;
    coach_username: string;
    coach_id: number;
    course_category_id?: number;
  }) => {
    const form = new FormData();
    form.append("chinese_name", payload.chinese_name);
    form.append("full_name", payload.full_name);
    if (payload.nickname?.trim()) form.append("nickname", payload.nickname.trim());
    form.append("gender", payload.gender);
    form.append("hkid", payload.hkid);
    form.append("phone", payload.phone);
    form.append("date_of_birth", payload.date_of_birth);
    form.append("emergency_contact_name", payload.emergency_contact_name);
    form.append("emergency_contact_relationship", payload.emergency_contact_relationship);
    form.append("emergency_contact_phone", payload.emergency_contact_phone);
    form.append("parq", JSON.stringify(payload.parq));
    form.append("medical_clearance_file_name", payload.medical_clearance_file_name ?? "");
    form.append("pdpo_acknowledged", payload.pdpo_acknowledged ? "true" : "false");
    form.append("cooling_off_acknowledged", payload.cooling_off_acknowledged ? "true" : "false");
    form.append("disclaimer_accepted", payload.disclaimer_accepted ? "true" : "false");
    form.append("whatsapp_reminder_opt_in", payload.whatsapp_reminder_opt_in ? "true" : "false");
    form.append("digital_signature", payload.digital_signature);
    if (payload.branch_id && payload.branch_id >= 1) form.append("branch_id", String(payload.branch_id));
    form.append("coach_username", payload.coach_username);
    form.append("coach_id", String(payload.coach_id));
    if (payload.course_category_id && payload.course_category_id >= 1) {
      form.append("course_category_id", String(payload.course_category_id));
    }
    if (payload.medical_clearance_file) {
      form.append("medical_clearance", payload.medical_clearance_file);
    }
    return request("/api/members", { method: "POST", body: form });
  },
  /** F01 步驟 1 — 檢查姓名／簡填 HKID／電話是否已有紀錄（公開，毋須 Bearer）。 */
  memberDuplicateCheck: (payload: { full_name: string; hkid: string; phone: string }) =>
    request("/api/members/duplicate-check", { method: "POST", body: JSON.stringify(payload) }),
  /** [F001][S001] 電話即時預檢（公開；只回 boolean，不帶會員個人資料）。 */
  memberPhoneCheck: (phone: string) =>
    request(`/api/members/phone-check?phone=${encodeURIComponent(phone)}`) as Promise<{
      registered: boolean;
      deleted: boolean;
      message: string | null;
    }>,
  member: (hkid: string) => request(`/api/members/${encodeURIComponent(hkid)}`),
  memberFull: (hkid: string) => request(`/api/members/${encodeURIComponent(hkid)}/full`),
  memberFullById: (studentId: number | string, opts?: { includeDeleted?: boolean }) =>
    request(
      `/api/members/by-id/${encodeURIComponent(String(studentId))}/full${
        opts?.includeDeleted ? "?include_deleted=true" : ""
      }`
    ),
  updateMemberById: (
    studentId: number | string,
    payload: {
      full_name?: string;
      phone?: string;
      email?: string | null;
      date_of_birth?: string | null;
      emergency_contact_name?: string | null;
      emergency_contact_phone?: string | null;
    }
  ) =>
    request(`/api/members/by-id/${encodeURIComponent(String(studentId))}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  memberSearch: (q: string) => request(`/api/members/search?q=${encodeURIComponent(q)}`),
  /** 續會 / 試堂：以香港電話查唯一學員（接受 8 位或 +852） */
  memberLookupByPhone: (phone: string) =>
    request(`/api/members/lookup-phone?phone=${encodeURIComponent(phone)}`),
  /** [F011][S001] 報 Course / 試堂 — 只載入啟用中的 course category。 */
  publicCourseCategories: (coachId?: number) => {
    const qs = coachId != null ? `?coach_id=${encodeURIComponent(String(coachId))}` : "";
    return request(`/api/course-categories${qs}`);
  },
  uploadMemberPhoto: (hkid: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request(`/api/members/${encodeURIComponent(hkid)}/photo`, { method: "POST", body: form });
  },
  uploadMemberReceipt: (
    hkid: string,
    payload: { file: File; amount?: string; payment_method?: string; note?: string; source?: "REGISTER" | "RENEWAL"; context?: string }
  ) => {
    const form = new FormData();
    form.append("file", payload.file);
    if (payload.amount) form.append("amount", payload.amount);
    if (payload.payment_method) form.append("payment_method", payload.payment_method);
    if (payload.note) form.append("note", payload.note);
    if (payload.context) form.append("context", payload.context);
    form.append("source", payload.source ?? "REGISTER");
    return request(`/api/members/${encodeURIComponent(hkid)}/receipts`, { method: "POST", body: form });
  },
  uploadMemberReceiptById: (
    studentId: number | string,
    payload: {
      file: File;
      amount?: string;
      payment_method?: string;
      note?: string;
      source?: "REGISTER" | "RENEWAL";
      context?: string;
      installment_no?: number;
      course_enrollment_id?: number;
      installment_plan_id?: number;
      full_payment?: boolean;
      send_whatsapp?: boolean;
      notify_coach?: boolean;
      renewal_id?: number;
    }
  ) => {
    const form = new FormData();
    form.append("file", payload.file);
    if (payload.amount) form.append("amount", payload.amount);
    if (payload.payment_method) form.append("payment_method", payload.payment_method);
    if (payload.note) form.append("note", payload.note);
    if (payload.context) form.append("context", payload.context);
    form.append("source", payload.source ?? "RENEWAL");
    if (payload.installment_no != null) form.append("installment_no", String(payload.installment_no));
    if (payload.course_enrollment_id != null) {
      form.append("course_enrollment_id", String(payload.course_enrollment_id));
    }
    if (payload.installment_plan_id != null) {
      form.append("installment_plan_id", String(payload.installment_plan_id));
    }
    if (payload.renewal_id != null) form.append("renewal_id", String(payload.renewal_id));
    form.append("full_payment", payload.full_payment ? "true" : "false");
    form.append("send_whatsapp", payload.send_whatsapp === false ? "false" : "true");
    form.append("notify_coach", payload.notify_coach === false ? "false" : "true");
    return request(`/api/members/by-id/${encodeURIComponent(String(studentId))}/receipts`, { method: "POST", body: form });
  },
  /** [F001][S002] Staff follow-up upload for PAR-Q medical clearance (候補 → received). */
  uploadMedicalClearanceById: (studentId: number | string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request(`/api/members/by-id/${encodeURIComponent(String(studentId))}/medical-clearance`, {
      method: "POST",
      body: form
    });
  },
  resendPin: (hkid: string) =>
    request(`/api/members/${encodeURIComponent(hkid)}/resend-pin`, { method: "POST" }),
  packages: () => request("/api/packages"),
  publicCoaches: () => request("/api/coaches?active=true"),
  publicBranches: () => request("/api/branches?active=true"),
  createRenewal: (payload: {
    student_id?: number;
    member_hkid?: string;
    student_phone?: string;
    /** [F002][S001] Admin-entered lesson count; PIN remains package/payment based, not per lesson. */
    total_lessons: number;
    coach_id?: number;
    branch_id?: number;
    amount: string;
    payment_method: string;
    transaction_type?: "trial" | "new_package" | "renewal";
    course_package_type_code?: string;
    course_package_type_label?: string;
    note?: string;
    /** When true, lesson credit is deferred to course enrollment (avoids double ledger). */
    skip_lesson_ledger?: boolean;
    send_whatsapp?: boolean;
    whatsapp_reminder_opt_in?: boolean;
    receipt?: File | null;
  }) => {
    const form = new FormData();
    if (payload.student_id != null) form.append("student_id", String(payload.student_id));
    if (payload.member_hkid) form.append("member_hkid", payload.member_hkid);
    if (payload.student_phone) form.append("student_phone", payload.student_phone);
    form.append("total_lessons", String(payload.total_lessons));
    if (payload.coach_id) form.append("coach_id", String(payload.coach_id));
    if (payload.branch_id) form.append("branch_id", String(payload.branch_id));
    form.append("amount", payload.amount);
    form.append("payment_method", payload.payment_method);
    if (payload.transaction_type) form.append("transaction_type", payload.transaction_type);
    if (payload.course_package_type_code) form.append("course_package_type_code", payload.course_package_type_code);
    if (payload.course_package_type_label) form.append("course_package_type_label", payload.course_package_type_label);
    if (payload.note) form.append("note", payload.note);
    if (payload.skip_lesson_ledger) form.append("skip_lesson_ledger", "true");
    // [F002][S001] Defer checkout notifications until course creation supplies the correct PIN.
    form.append("send_whatsapp", payload.send_whatsapp === false ? "false" : "true");
    form.append(
      "whatsapp_reminder_opt_in",
      payload.whatsapp_reminder_opt_in ? "true" : "false"
    );
    if (payload.receipt) form.append("receipt", payload.receipt);
    return request("/api/renewals", { method: "POST", body: form });
  },
  createTrialClass: (payload: Record<string, unknown>) =>
    request("/api/trial-classes", { method: "POST", body: JSON.stringify(payload) }),
  financeSummary: (query: { from?: string; to?: string }) => {
    const sp = new URLSearchParams();
    if (query.from) sp.set("from", query.from);
    if (query.to) sp.set("to", query.to);
    return request(`/api/finance/summary?${sp.toString()}`);
  },
  createExpense: (payload: Record<string, unknown>) =>
    request("/api/expenses", { method: "POST", body: JSON.stringify(payload) }),
  renewal: (payload: Record<string, unknown>) =>
    request("/api/renewal", { method: "POST", body: JSON.stringify(payload) }),
  /** [F001][S003] Paginated admin roster; default first 100. */
  listStudents: (query?: {
    limit?: number;
    offset?: number;
    q?: string;
    medical_pending?: boolean;
    active_only?: boolean;
  }) => {
    const sp = new URLSearchParams();
    sp.set("limit", String(query?.limit ?? 100));
    sp.set("offset", String(query?.offset ?? 0));
    if (query?.q?.trim()) sp.set("q", query.q.trim());
    if (query?.medical_pending) sp.set("medical_pending", "true");
    if (query?.active_only) sp.set("active_only", "true");
    return request(`/api/students?${sp.toString()}`);
  },
  trialPurchase: (payload: unknown) =>
    request("/api/trial-purchase", { method: "POST", body: JSON.stringify(payload) }),
  /** Redeem lesson: exactly one of `phone` or `student_id` plus `pin_code`. */
  checkin: (payload: { pin_code: string; phone?: string; student_id?: number; course_id?: number }) =>
    request("/api/checkin", { method: "POST", body: JSON.stringify(payload) }),
  studentSearch: (q: string) =>
    request(`/api/public/student-search?q=${encodeURIComponent(q)}`),
  /** [F003][S001] Today's enrolled sessions (HK calendar) for check-in lesson picker. */
  studentTodayLessons: (studentId: number) =>
    request(`/api/public/student-today-lessons?student_id=${encodeURIComponent(String(studentId))}`),
  summary: () => request("/api/admin/summary"),
  /** [F004][S002] Admin-only audited payment metadata/pending amount correction. */
  updatePaymentRecord: (recordType: string, refId: number, payload: Record<string, unknown>) =>
    request(`/api/admin/payment-records/${recordType}/${refId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  paymentRecords: (query?: { status?: string; q?: string; month?: string; start_date?: string; end_date?: string; coach_id?: number; sort_order?: "asc" | "desc" }) => {
    const sp = new URLSearchParams();
    if (query?.status) sp.set("status", query.status);
    if (query?.q) sp.set("q", query.q);
    if (query?.month) sp.set("month", query.month);
    // [F004][S007] Apply the same date/coach/order scope to the API and exports.
    if (query?.start_date) sp.set("start_date", query.start_date);
    if (query?.end_date) sp.set("end_date", query.end_date);
    if (query?.coach_id != null) sp.set("coach_id", String(query.coach_id));
    if (query?.sort_order) sp.set("sort_order", query.sort_order);
    const qs = sp.toString();
    return request(`/api/admin/payment-records${qs ? `?${qs}` : ""}`, { cache: "no-store" });
  },
  /** [F004][S008] 分期付款學生 board — course + category installments in one ledger. */
  installments: (query?: { only_unpaid?: boolean }) =>
    request(`/api/admin/installments${query?.only_unpaid ? "?only_unpaid=true" : ""}`),
  deletePaymentRecord: (
    recordType: "renewal" | "receipt",
    refId: number,
    reverseLessons = true
  ) =>
    request(
      `/api/admin/payment-records/${encodeURIComponent(recordType)}/${refId}?reverse_lessons=${reverseLessons ? "true" : "false"}`,
      { method: "DELETE" }
    ),
  missingReceiptRegistrations: () => request("/api/admin/missing-receipt-registrations"),
  whatsappLogs: (limit?: number) =>
    request(
      limit != null
        ? `/api/admin/whatsapp-logs?limit=${encodeURIComponent(String(limit))}`
        : "/api/admin/whatsapp-logs"
    ),
  whatsappTemplates: () => request("/api/admin/whatsapp-templates"),
  /** [F005][S004] Retry an existing failed notification using its original template. */
  resendWhatsappLog: (id: number) => request(`/api/admin/whatsapp-logs/${id}/resend`, { method: "POST" }),
  updateWhatsappTemplate: (key: string, body: string) =>
    request(`/api/admin/whatsapp-templates/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ body })
    }),
  whatsappStatus: () => request("/api/admin/whatsapp/status"),
  whatsappAnalytics: () => request("/api/admin/whatsapp/analytics"),
  sendPaymentReminder: (
    studentId: number,
    payload: {
      course_enrollment_id?: number;
      installment_no?: number;
      installment_plan_id?: number;
      receipt_confirmed?: boolean;
      notify_coach?: boolean;
      amount?: number;
    }
  ) =>
    request(`/api/admin/students/${studentId}/send-payment-reminder`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  requestReceiptUpload: (
    studentId: number,
    payload?: { course_enrollment_id?: number }
  ) =>
    request(`/api/admin/students/${studentId}/request-receipt-upload`, {
      method: "POST",
      body: JSON.stringify(payload ?? {})
    }),
  auditLogs: (limit?: number) =>
    request(
      limit != null
        ? `/api/admin/audit-logs?limit=${encodeURIComponent(String(limit))}`
        : "/api/admin/audit-logs"
    ),
  checkins: (checkinDate?: string) =>
    request(
      checkinDate ? `/api/checkins?checkin_date=${encodeURIComponent(checkinDate)}` : "/api/checkins"
    ),

  branches: () => request("/api/admin/branches"),
  createBranch: (payload: {
    name: string;
    address: string;
    code?: string;
    business_start_time: string;
    business_end_time: string;
    remarks?: string | null;
  }) =>
    request("/api/admin/branches", { method: "POST", body: JSON.stringify(payload) }),
  updateBranch: (branchId: number, payload: Record<string, unknown>) =>
    request(`/api/admin/branches/${branchId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteBranch: (branchId: number, hard = false) =>
    request(`/api/admin/branches/${branchId}?hard=${hard ? "true" : "false"}`, { method: "DELETE" }),

  coaches: (query?: { q?: string; search_by?: "name" | "phone" }) => {
    const sp = new URLSearchParams();
    if (query?.q) sp.set("q", query.q);
    if (query?.search_by) sp.set("search_by", query.search_by);
    const qs = sp.toString();
    return request(`/api/admin/coaches${qs ? `?${qs}` : ""}`);
  },
  createCoach: (payload: {
    full_name: string;
    phone: string;
    branch_id: number | null;
    hire_date?: string | null;
    login_username?: string | null;
    password?: string | null;
  }) => request("/api/admin/coaches", { method: "POST", body: JSON.stringify(payload) }),
  updateCoach: (
    coachId: number,
    payload: {
      full_name?: string;
      phone?: string;
      branch_id?: number | null;
      specialty?: string | null;
      active?: boolean;
      hire_date?: string | null;
      login_username?: string | null;
      password?: string | null;
    }
  ) =>
    request(`/api/admin/coaches/${coachId}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  deleteCoach: (coachId: number, hard = false) =>
    request(`/api/admin/coaches/${coachId}?hard=${hard ? "true" : "false"}`, { method: "DELETE" }),

  adminCourses: () => request("/api/admin/courses"),
  adminCoursesByDay: (day: string) =>
    request(`/api/admin/courses/by-day?day=${encodeURIComponent(day)}`),
  assignCourseCoach: (courseId: number, coachId: number) =>
    request(`/api/admin/courses/${courseId}/assign-coach`, {
      method: "PATCH",
      body: JSON.stringify({ coach_id: coachId })
    }),
  assignCourseBranch: (courseId: number, branchId: number) =>
    request(`/api/admin/courses/${courseId}/assign-branch`, {
      method: "PATCH",
      body: JSON.stringify({ branch_id: branchId })
    }),
  createCourse: (payload: Record<string, unknown>) =>
    request("/api/admin/courses", { method: "POST", body: JSON.stringify(payload) }),
  /** [F002][S003] Coach-scoped course registration after payment (issues PIN). */
  coachRegisterCourse: (payload: Record<string, unknown>) =>
    request("/api/coach/register-course", { method: "POST", body: JSON.stringify(payload) }),
  /** [F004][S002] Authoritative duration-aware displayed counts, including imported prior lessons. */
  courseLessonCounts: (courseId: number) =>
    request(`/api/admin/courses/${courseId}/lesson-counts`, { cache: "no-store" }),
  /** [F004][S002] Correct course counts with server authorization and ledger audit. */
  updateCourseLessonCounts: (courseId: number, payload: { attended_lessons: number; total_lessons?: number; reason?: string }) =>
    request(`/api/admin/courses/${courseId}/lesson-counts`, { method: "PATCH", body: JSON.stringify(payload) }),
  markCourseInstallmentPaid: (courseId: number, payload: { student_id: number; installment_no: number; deduct_lessons?: number }) =>
    request(`/api/admin/courses/${courseId}/installment-paid`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  /** [F004][S002] Admin 確認付款 for a coach-uploaded category installment proof. */
  confirmCategoryInstallment: (
    planId: number,
    installmentNo: number,
    payload: { amount?: number; deduct_lessons?: number } = {}
  ) =>
    request(`/api/admin/installment-plans/${planId}/payments/${installmentNo}/confirm`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  /** [F004][S002] Admin fills「未設定金額」on one category / old-package period. */
  setCategoryInstallmentAmount: (
    planId: number,
    installmentNo: number,
    payload: { amount: number }
  ) =>
    request(`/api/admin/installment-plans/${planId}/payments/${installmentNo}/amount`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  /** [F004][S002] Admin ticks 「唔需要上傳文件」 for one course installment period. */
  setCourseInstallmentNoUpload: (
    courseId: number,
    payload: { student_id: number; installment_no: number; no_upload: boolean }
  ) =>
    request(`/api/admin/courses/${courseId}/installment-no-upload`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  /** [F004][S002] Admin ticks 「唔需要上傳文件」 for one category installment period. */
  setCategoryInstallmentNoDocument: (
    planId: number,
    installmentNo: number,
    payload: { no_document_required: boolean } = { no_document_required: true }
  ) =>
    request(`/api/admin/installment-plans/${planId}/payments/${installmentNo}/no-document`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  /** [F004][S002] Undo a mistaken Admin 確認付款 on one category / old-package period. */
  unconfirmCategoryInstallment: (planId: number, installmentNo: number) =>
    request(`/api/admin/installment-plans/${planId}/payments/${installmentNo}/unconfirm`, {
      method: "PATCH",
      body: JSON.stringify({})
    }),
  updateCourseInstallmentReminder: (
    courseId: number,
    payload: { student_id: number; installment_no: number; reminder_lesson: number }
  ) =>
    request(`/api/admin/courses/${courseId}/installment-reminder`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  deleteCourse: (courseId: number, hard = false) =>
    request(`/api/admin/courses/${courseId}?hard=${hard ? "true" : "false"}`, { method: "DELETE" }),

  deleteStudent: (studentId: number, hard = false) =>
    request(`/api/admin/students/${studentId}?hard=${hard ? "true" : "false"}`, { method: "DELETE" }),

  courseCategories: (includeDeleted = false) =>
    request(
      includeDeleted ? "/api/admin/course-categories?include_deleted=true" : "/api/admin/course-categories"
    ),
  createCourseCategory: (payload: { name: string }) =>
    request("/api/admin/course-categories", { method: "POST", body: JSON.stringify(payload) }),
  hideCourseCategory: (categoryId: number) =>
    request(`/api/admin/course-categories/${categoryId}/hide`, { method: "POST" }),
  showCourseCategory: (categoryId: number) =>
    request(`/api/admin/course-categories/${categoryId}/show`, { method: "POST" }),
  patchCourseCategory: (categoryId: number, payload: { is_active?: boolean; name?: string; course_ratio?: "1:1" | "1:2" }) =>
    request(`/api/admin/course-categories/${categoryId}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  upsertStudentCategoryEnrollment: (
    studentId: number,
    payload: {
      course_category_id: number;
      /** [F004][S002] Responsible coach for legacy PIN shell / coach WhatsApp. */
      coach_id: number;
      total_lessons: number;
      total_installments?: number;
      lessons_already_taken?: number;
      /** [F002][S003] Required when category is 新／續會 一對二. */
      partner_phone?: string | null;
    }
  ) =>
    request(`/api/admin/students/${studentId}/category-enrollment`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  grantCoachTrial: (
    studentId: number,
    payload?: { coach_id?: number | null; branch_id?: number | null; class_date?: string | null }
  ) =>
    request(`/api/admin/students/${studentId}/coach-trial-grant`, {
      method: "POST",
      body: JSON.stringify(payload ?? {})
    }),

  coachCourses: (
    coachId: number,
    query?: string | { day?: string; fromDate?: string; toDate?: string }
  ) => {
    const sp = new URLSearchParams({ coach_id: String(coachId) });
    if (typeof query === "string") {
      sp.set("day", query);
    } else if (query && typeof query === "object") {
      if (query.day) sp.set("day", query.day);
      if (query.fromDate) sp.set("from_date", query.fromDate);
      if (query.toDate) sp.set("to_date", query.toDate);
    }
    return request(`/api/coach/courses?${sp.toString()}`);
  },
  /** [F003][S002] Coach-isolated calendar refresh alias. */
  coachSchedule: (
    coachId: number,
    query?: string | { day?: string; fromDate?: string; toDate?: string }
  ) => {
    const sp = new URLSearchParams({ coach_id: String(coachId) });
    if (typeof query === "string") {
      sp.set("day", query);
    } else if (query && typeof query === "object") {
      if (query.day) sp.set("day", query.day);
      if (query.fromDate) sp.set("from_date", query.fromDate);
      if (query.toDate) sp.set("to_date", query.toDate);
    }
    return request(`/api/coach/schedule?${sp.toString()}`);
  },
  getCoachSkills: (coachId: number) => request(`/api/admin/coaches/${coachId}/skills`),
  setCoachSkills: (coachId: number, courseCategoryIds: number[]) =>
    request(`/api/admin/coaches/${coachId}/skills`, {
      method: "PUT",
      body: JSON.stringify({ course_category_ids: courseCategoryIds })
    }),
  coachStudentFollowUp: (coachId: number) =>
    request(`/api/admin/coaches/${coachId}/student-follow-up`),
  /** [F003][S001] Logged-in coach profile (COACH role only). */
  coachMe: () => request("/api/coach/me"),
  coachPendingStudents: (coachId?: number) => {
    const qs = coachId != null ? `?coach_id=${coachId}` : "";
    return request(`/api/coach/pending-students${qs}`);
  },
  coachStudentPayments: (coachId?: number) => {
    const qs = coachId != null ? `?coach_id=${coachId}` : "";
    // [F003][S005] Refresh must read current payment and package balances.
    return request(`/api/coach/student-payments${qs}`, { cache: "no-store" });
  },
  coachStudents: (coachId?: number) => {
    const qs = coachId != null ? `?coach_id=${coachId}` : "";
    // [F003][S005] Include latest package counts after admin adjustments.
    return request(`/api/coach/students${qs}`, { cache: "no-store" });
  },
  coachStudentRecords: (studentId: number, coachId?: number) => {
    const qs = coachId != null ? `?coach_id=${coachId}` : "";
    // [F003][S005] Explicit refresh bypasses cached student records.
    return request(`/api/coach/students/${studentId}${qs}`, { cache: "no-store" });
  },
  coachRemindPayment: (
    studentId: number,
    payload: { course_id: number; coach_id?: number }
  ) =>
    request(`/api/coach/students/${studentId}/remind-payment`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  coachUploadStudentReceipt: (
    studentId: number,
    payload: {
      file: File;
      amount?: string;
      payment_method?: string;
      branch_id?: number;
      note?: string;
      course_enrollment_id?: number;
      installment_no?: number;
      installment_plan_id?: number;
      full_payment?: boolean;
      send_whatsapp?: boolean;
      coach_id?: number;
    }
  ) => {
    const form = new FormData();
    form.append("file", payload.file);
    if (payload.amount) form.append("amount", payload.amount);
    // [F004][S002] Preserve the collection branch independently of the student's home branch.
    if (payload.branch_id != null) form.append("branch_id", String(payload.branch_id));
    if (payload.payment_method) form.append("payment_method", payload.payment_method);
    if (payload.note) form.append("note", payload.note);
    // [F004][S002] Receipt ownership is exclusive: a linked installment plan takes precedence.
    if (payload.course_enrollment_id != null && payload.installment_plan_id == null) {
      form.append("course_enrollment_id", String(payload.course_enrollment_id));
    }
    if (payload.installment_no != null) form.append("installment_no", String(payload.installment_no));
    if (payload.installment_plan_id != null) {
      form.append("installment_plan_id", String(payload.installment_plan_id));
    }
    form.append("full_payment", payload.full_payment ? "true" : "false");
    form.append("send_whatsapp", payload.send_whatsapp === false ? "false" : "true");
    if (payload.coach_id != null) form.append("coach_id", String(payload.coach_id));
    return request(`/api/coach/students/${studentId}/receipts`, { method: "POST", body: form });
  },
  coachBookSession: (payload: {
    booking_remark?: string;
    enrollment_id: number;
    day: string;
    start_hour: number;
    start_minute?: number;
    duration_hours: number;
    coach_id?: number;
  }) =>
    request("/api/coach/bookings", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  /** [F003][S007] Schedule the remaining paper lessons of one imported category ledger. */
  coachBookCategory: (payload: {
    booking_remark?: string;
    category_enrollment_id: number;
    day: string;
    start_hour: number;
    start_minute?: number;
    duration_hours: number;
    coach_id?: number;
  }) =>
    request("/api/coach/category-bookings", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  /** [F003][S003] Coach private calendar marks（其他事項）. */
  coachListPersonalBlocks: (params?: {
    coach_id?: number;
    day?: string;
    from_date?: string;
    to_date?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.coach_id != null) sp.set("coach_id", String(params.coach_id));
    if (params?.day) sp.set("day", params.day);
    if (params?.from_date) sp.set("from_date", params.from_date);
    if (params?.to_date) sp.set("to_date", params.to_date);
    const qs = sp.toString();
    return request(`/api/coach/personal-blocks${qs ? `?${qs}` : ""}`);
  },
  coachCreatePersonalBlock: (payload: {
    color?: string;
    day: string;
    start_hour?: number;
    start_minute?: number;
    duration_hours?: number | null;
    end_day?: string;
    end_hour?: number;
    end_minute?: number;
    all_day?: boolean;
    title?: string;
    notes?: string;
    kind?: "personal" | "trial";
    student_phone?: string;
    coach_id?: number;
  }) =>
    request("/api/coach/personal-blocks", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  coachDeletePersonalBlock: (blockId: number, coachId?: number) => {
    const qs = coachId != null ? `?coach_id=${coachId}` : "";
    return request(`/api/coach/personal-blocks/${blockId}${qs}`, { method: "DELETE" });
  },
  /** [F003][S009] Admin soft-cancels whole enrollment (coach blocked server-side). */
  coachCancelEnrollment: (enrollmentId: number, payload?: { coach_id?: number }) =>
    request(`/api/coach/enrollments/${enrollmentId}/cancel`, {
      method: "POST",
      body: JSON.stringify(payload ?? {})
    }),
  /** [F008][S006] Update only the original booking's note. */
  coachBookingRemark: (enrollmentId: number, originalDate: string, booking_remark: string, coach_id?: number) =>
    request(`/api/coach/enrollments/${enrollmentId}/sessions/${encodeURIComponent(originalDate)}/remark`, {
      method: "PATCH", body: JSON.stringify({ booking_remark, coach_id })
    }),
  /** [F003][S009] Cancel one lesson date only; enrollment and remaining lessons stay active. */
  coachCancelSession: (
    enrollmentId: number,
    originalDate: string,
    payload?: { coach_id?: number; reason?: string }
  ) =>
    request(
      `/api/coach/enrollments/${enrollmentId}/sessions/${encodeURIComponent(originalDate)}/cancel`,
      {
        method: "POST",
        body: JSON.stringify(payload ?? {})
      }
    ),
  /** [F003][S009] Reschedule one lesson date only. */
  coachRescheduleSession: (
    enrollmentId: number,
    originalDate: string,
    payload: {
      coach_id?: number;
      scheduled_start: string;
      scheduled_end: string;
      reason?: string;
    }
  ) =>
    request(
      `/api/coach/enrollments/${enrollmentId}/sessions/${encodeURIComponent(originalDate)}/reschedule`,
      { method: "PATCH", body: JSON.stringify(payload) }
    ),
  confirmCoachSchedule: (
    enrollmentId: number,
    payload: {
      enrollment_id: number;
      day: string;
      start_hour: number;
      duration_hours: number;
      coach_id?: number;
    }
  ) =>
    request(`/api/coach/enrollments/${enrollmentId}/confirm-schedule`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  coachUpdateSignature: (studentId: number, digitalSignature: string) =>
    request(`/api/coach/students/${studentId}/signature`, {
      method: "PATCH",
      body: JSON.stringify({ digital_signature: digitalSignature })
    }),
  rescheduleCourse: (courseId: number, coachId: number, payload: Record<string, string>) =>
    request(`/api/coach/courses/${courseId}?coach_id=${coachId}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  /** [F008][S002] Filtered coach session rows (calendar / day / report). */
  coachSessions: (
    coachId: number | "all",
    query?: {
      day?: string;
      fromDate?: string;
      toDate?: string;
      categoryIds?: number[];
    }
  ) => {
    const sp = new URLSearchParams();
    if (coachId === "all") sp.set("all_coaches", "true");
    else sp.set("coach_id", String(coachId));
    if (query?.day) sp.set("day", query.day);
    if (query?.fromDate) sp.set("from_date", query.fromDate);
    if (query?.toDate) sp.set("to_date", query.toDate);
    if (query?.categoryIds?.length) sp.set("category_ids", query.categoryIds.join(","));
    return request(`/api/coach/sessions?${sp.toString()}`);
  },
  /** [F008][S003] Coach-scoped session export (Excel-compatible CSV). */
  downloadCoachSessionsExport: (
    coachId: number | "all",
    query?: {
      day?: string;
      fromDate?: string;
      toDate?: string;
      categoryIds?: number[];
    },
    filename = "coach-sessions.csv"
  ) => {
    const sp = new URLSearchParams();
    if (coachId === "all") sp.set("all_coaches", "true");
    else sp.set("coach_id", String(coachId));
    if (query?.day) sp.set("day", query.day);
    if (query?.fromDate) sp.set("from_date", query.fromDate);
    if (query?.toDate) sp.set("to_date", query.toDate);
    if (query?.categoryIds?.length) sp.set("category_ids", query.categoryIds.join(","));
    return downloadCsv(`/api/coach/sessions/export.xlsx?${sp.toString()}`, filename);
  },
  qrcodePdfUrl: (kind: string, origin?: string, payload?: string) => {
    const params = new URLSearchParams({ kind });
    if (origin) params.set("origin", origin);
    if (payload) params.set("payload", payload);
    return `${API_BASE_URL}/api/admin/qrcode-pdf?${params.toString()}`;
  },
  qrcodePdfBlob: (kind: "onboard" | "checkin", origin?: string, payload?: string) =>
    requestBlob(`/api/admin/qrcode-pdf?${new URLSearchParams({
      kind,
      ...(origin ? { origin } : {}),
      ...(payload ? { payload } : {})
    }).toString()}`),

  /**
   * Monthly / course sales report for admin dashboards.
   * Forwards `sort` and `columns` as query parameters to the API (`GET /api/v1/reports/sales`).
   */
  reportsSales: (query?: { sort?: string; columns?: string }) => {
    const sp = new URLSearchParams();
    if (query?.sort) sp.set("sort", query.sort);
    if (query?.columns) sp.set("columns", query.columns);
    const qs = sp.toString();
    return request(`/api/v1/reports/sales${qs ? `?${qs}` : ""}`);
  },
  reportsExpenses: () => request("/api/v1/reports/expenses"),
  postExpenseEntry: (payload: Record<string, unknown>) =>
    request("/api/v1/reports/expenses", { method: "POST", body: JSON.stringify(payload) }),
  /** [F008][S004] Monthly Course Type | Students | 上堂日期 rollup. */
  coachAttendanceReport: (
    coachId: number,
    query?: { month?: string; categoryIds?: number[] }
  ) => {
    const sp = new URLSearchParams({ coach_id: String(coachId) });
    if (query?.month) sp.set("month", query.month);
    if (query?.categoryIds?.length) sp.set("category_ids", query.categoryIds.join(","));
    return request(`/api/coach/attendance-report?${sp.toString()}`);
  },
  /** [F008][S005] Session ledger with branch, check-in/out, status badges. */
  coachAttendanceLedger: (
    coachId: number,
    query?: {
      month?: string;
      branch?: string;
      branchIds?: number[];
      categoryIds?: number[];
      sortBy?: string;
      order?: "asc" | "desc";
    }
  ) => {
    const sp = new URLSearchParams({ coach_id: String(coachId) });
    if (query?.month) sp.set("month", query.month);
    if (query?.branch) sp.set("branch", query.branch);
    if (query?.branchIds?.length) sp.set("branch_id", query.branchIds.join(","));
    if (query?.categoryIds?.length) sp.set("category_ids", query.categoryIds.join(","));
    if (query?.sortBy) sp.set("sort_by", query.sortBy);
    if (query?.order) sp.set("order", query.order);
    return request(`/api/coach/attendance-ledger?${sp.toString()}`);
  },
  reportsCoachAttendance: (query?: { month?: string }) => {
    const sp = new URLSearchParams();
    if (query?.month) sp.set("month", query.month);
    const qs = sp.toString();
    return request(`/api/v1/reports/coach-attendance${qs ? `?${qs}` : ""}`);
  },
  /** [F007][S003] Master admin — Excel access matrix. */
  accessRightsMatrix: () => request("/api/admin/access-rights"),
  listSystemUsers: () => request("/api/admin/system-users"),
  createSystemUser: (payload: {
    username: string;
    password: string;
    role: "CLERK" | "COACH" | "MASTER_ADMIN";
    coach_id?: number;
    permissions?: string[];
  }) => request("/api/admin/system-users", { method: "POST", body: JSON.stringify(payload) }),
  updateSystemUser: (
    userId: number,
    payload: {
      password?: string;
      role?: "CLERK" | "COACH" | "MASTER_ADMIN";
      is_active?: boolean;
      coach_id?: number;
      permissions?: string[];
      reset_permissions?: boolean;
    }
  ) =>
    request(`/api/admin/system-users/${userId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteSystemUser: (userId: number) =>
    request(`/api/admin/system-users/${userId}`, { method: "DELETE" })
};
