"use client";

/**
 * [F004][S002]
 * Feature: Admin Reports & Financials
 * Step: Reusable payment records table for student detail and global admin view
 * Logic: Human-readable labels; optional 狀態/教練/收據 columns; row 詳情 modal.
 */

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Eye, Upload, X } from "lucide-react";
import type { PaymentRecordRow } from "../types/api";
import { alertApiError, api, apiAssetUrl, downloadBlobFile, downloadReceiptFile } from "../lib/api";
import { formatHktDateTime } from "../lib/format-hkt";
import { memberBranchLabel, memberHomeBranches, type BranchLike } from "../lib/branches";
import WhatsAppButton from "./whatsapp-button";
import { getAuthSession } from "../lib/auth";
import { openWhatsAppLink } from "../lib/whatsapp-utils";

function paymentBranchLabel(row: PaymentRecordRow): string {
  if (!row.branch_id && !row.branch_name && !row.branch_code) return "—";
  return memberBranchLabel({
    id: row.branch_id ?? 0,
    name: row.branch_name,
    code: row.branch_code
  });
}

/** [F004][S002] Package counters supplied by the payment-record projection. */
type PackagePaymentRecord = PaymentRecordRow & {
  attended_lessons?: number;
  remaining_lessons?: number;
};

type OptionalColumn = "status" | "coach" | "receipt";

const OPTIONAL_COLUMNS: { id: OptionalColumn; label: string }[] = [
  { id: "status", label: "狀態" },
  { id: "coach", label: "教練" },
  { id: "receipt", label: "附件" }
];

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "現金",
  fps: "轉數快 FPS",
  cheque: "支票",
  payme: "PayMe",
  alipay: "Alipay",
  bank_transfer: "銀行轉帳",
  mastercard: "Mastercard",
  visa: "Visa",
  credit_card_installment: "信用卡分期",
  amex: "Amex",
  unionpay: "銀聯"
};

function statusBadge(status: PaymentRecordRow["status"]) {
  if (status === "paid") {
    return (
      <span className="inline-flex rounded-lg bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
        付款已確認
      </span>
    );
  }
  if (status === "pending_confirmation") {
    return (
      <span className="inline-flex rounded-lg bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-900">待確認</span>
    );
  }
  if (status === "missing_receipt") {
    return <span className="inline-flex rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">缺收據</span>;
  }
  return <span className="inline-flex rounded-lg bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">待付</span>;
}

/** Outstanding category/course installments need upload too — not only renewal missing_receipt. */
function canUploadPaymentProof(row: PaymentRecordRow): boolean {
  if (row.receipt_id || row.receipt_url) return false;
  if (row.record_type === "renewal" || row.record_type === "receipt") return true;
  return (
    row.record_type === "installment" &&
    Boolean(row.installment_plan_id || row.course_enrollment_id)
  );
}

function canConfirmPaymentRow(
  row: PaymentRecordRow,
  noDocumentOverride = false
): boolean {
  const hasTarget = Boolean(
    row.course_enrollment_id ||
      (row.record_type === "installment" && row.installment_plan_id)
  );
  if (!hasTarget || row.status === "paid") return false;
  if (row.status === "pending_confirmation" || row.receipt_id || row.receipt_url) return true;
  // [F004][S002] 「唔需要上傳文件」override — confirm without proof.
  return row.status === "outstanding" && noDocumentOverride;
}

function recordTypeLabel(type: PaymentRecordRow["record_type"]): string {
  if (type === "renewal") return "續會";
  if (type === "receipt") return "收據";
  if (type === "installment") return "分期";
  return type;
}

/** Map machine codes / English sources to staff-facing Chinese. */
export function humanizePaymentLabel(raw: string | null | undefined): string {
  const text = String(raw ?? "").trim();
  if (!text) return "—";
  const upper = text.toUpperCase();
  if (upper === "RENEWAL" || upper === "RENEW") return "續會";
  if (upper === "REGISTER" || upper === "REGISTRATION" || upper === "NEW") return "新登記";

  const catMatch = text.match(/^\[([^\]]+)\]\s*(.*)$/);
  if (catMatch) {
    const cat = catMatch[1].replace(/^Category:\s*/i, "").trim();
    const rest = catMatch[2].trim();
    return rest ? `${cat} · ${rest}` : cat || "—";
  }
  return text;
}

export function formatPaymentAmount(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(Number(amount))) return "—";
  const n = Number(amount);
  return `HKD ${n.toLocaleString("en-HK", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function formatPaymentMethod(method: string | null | undefined): string {
  if (!method) return "—";
  const key = method.trim().toLowerCase().replace(/\s+/g, "_");
  return PAYMENT_METHOD_LABELS[key] ?? method;
}

function fmtDate(iso: string) {
  return formatHktDateTime(iso);
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] gap-2 border-b border-ink/[0.06] py-2 text-sm last:border-b-0">
      <dt className="text-ink/50">{label}</dt>
      <dd className="min-w-0 break-words text-ink/90">{children}</dd>
    </div>
  );
}

export default function PaymentRecordsTable({
  rows,
  showStudent = false,
  emptyText = "暫無付款紀錄。",
  onDelete,
  onRequestReceiptUpload,
  onReceiptUploaded,
  onPaymentConfirmed,
  canConfirmPayment = false,
  receiptUploadBusyId
}: {
  rows: PaymentRecordRow[];
  showStudent?: boolean;
  emptyText?: string;
  onDelete?: (row: PaymentRecordRow) => void | Promise<void>;
  /** [F005][S003] Opens wa.me with receipt-upload template for missing-receipt rows. */
  onRequestReceiptUpload?: (row: PaymentRecordRow) => void | Promise<void>;
  /** Called after admin uploads a receipt document from 詳情 modal. */
  onReceiptUploaded?: () => void | Promise<void>;
  /** [F004][S002] After Admin 確認付款 from 付款紀錄詳情 — reload list. */
  onPaymentConfirmed?: () => void | Promise<void>;
  /** Admin-only: show 確認付款 in detail when course is pending confirmation. */
  canConfirmPayment?: boolean;
  receiptUploadBusyId?: string | null;
}) {
  /** Optional columns hidden by default — toggle to show in grid. */
  const [visibleOptional, setVisibleOptional] = useState<Record<OptionalColumn, boolean>>({
    status: true,
    coach: false,
    receipt: true
  });
  const [detailRow, setDetailRow] = useState<PackagePaymentRecord | null>(null);
  const [countDraft, setCountDraft] = useState({ attended: "", remaining: "" });
  const [countBusy, setCountBusy] = useState(false);
  const [countError, setCountError] = useState("");
  // [F004][S002] Edits stay local until a deliberate Admin save succeeds.
  const [editing, setEditing] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");
  const [draft, setDraft] = useState({
    amount: "",
    payment_method: "",
    note: "",
    created_at: "",
    due_date: "",
    branch_id: "" as string
  });
  const [branchOptions, setBranchOptions] = useState<BranchLike[]>([]);
  /** [F004][S002] Use Hong Kong wall time in the editable payment date. */
  async function startEdit() {
    if (!detailRow) return;
    const date = new Date(detailRow.created_at);
    const local = Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Hong_Kong", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false
    }).format(date).replace(" ", "T");
    setDraft({
      amount: String(detailRow.amount ?? 0),
      payment_method: detailRow.payment_method ?? "",
      note: detailRow.note ?? "",
      created_at: local,
      due_date: detailRow.due_date ?? "",
      branch_id: detailRow.branch_id ? String(detailRow.branch_id) : ""
    });
    setEditError("");
    setEditing(true);
    try {
      const branches = (await api.publicBranches()) as BranchLike[];
      setBranchOptions(memberHomeBranches(branches));
    } catch {
      setBranchOptions([]);
    }
  }
  /** [F004][S002] Never issue payment confirmation or WhatsApp as a side effect of an edit. */
  async function saveEdit() {
    if (!detailRow || editBusy) return;
    if (!draft.branch_id) {
      setEditError("請選擇分店（尖沙咀 TST 或上環 SW）");
      return;
    }
    setEditBusy(true); setEditError("");
    try {
      const payload: Record<string, unknown> = {
        amount: Number(draft.amount),
        created_at: `${draft.created_at}:00+08:00`,
        branch_id: Number(draft.branch_id)
      };
      if (detailRow.record_type === "installment") payload.due_date = draft.due_date;
      else { payload.payment_method = draft.payment_method; payload.note = draft.note; }
      const result = await api.updatePaymentRecord(detailRow.record_type, detailRow.ref_id, payload) as {record: PaymentRecordRow};
      setDetailRow({ ...result.record, attended_lessons: detailRow.attended_lessons, remaining_lessons: detailRow.remaining_lessons }); setEditing(false); setUploadStatus("付款詳情已更新。");
      if (onPaymentConfirmed) await onPaymentConfirmed();
      else if (onReceiptUploaded) await onReceiptUploaded();
    } catch (error) { setEditError(error instanceof Error ? error.message : String(error)); }
    finally { setEditBusy(false); }
  }

  const [portalReady, setPortalReady] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [deductLessons, setDeductLessons] = useState("0");
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [receiptPdfBusyId, setReceiptPdfBusyId] = useState<string | null>(null);
  /** [F004][S002] Local 「唔需要上傳文件」ticks keyed by payment record id. */
  const [noDocumentById, setNoDocumentById] = useState<Record<string, boolean>>({});
  const [noDocumentBusyId, setNoDocumentBusyId] = useState<string | null>(null);
  /** [F005][S003] After receipt upload, surface wa.me confirmation (Meta auto-send skipped to avoid multi-course 400). */
  const [postUploadWhatsapp, setPostUploadWhatsapp] = useState<{
    studentWaUrl?: string;
    coachWaUrl?: string;
    studentMessage?: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    setEditing(false);
    setEditError("");
    setUploadStatus("");
    setUploading(false);
    setConfirmBusy(false);
    setDeductLessons("0");
    setPostUploadWhatsapp(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setCountError("");
  }, [detailRow?.id]);

  useEffect(() => {
    setCountDraft({ attended: String(detailRow?.attended_lessons ?? ""), remaining: String(detailRow?.remaining_lessons ?? "") });
  }, [detailRow?.id, detailRow?.attended_lessons, detailRow?.remaining_lessons]);

  /** [F004][S002] Read duration-aware package counts including imported prior lessons. */
  useEffect(() => {
    if (!detailRow?.course_enrollment_id) return;
    let cancelled = false;
    const courseId = detailRow.course_enrollment_id;
    api.courseLessonCounts(courseId).then((result) => {
      const counts = result as { attended_lessons: number; remaining_lessons: number };
      if (cancelled) return;
      setDetailRow((current) => current?.course_enrollment_id === courseId ? { ...current, ...counts } : current);
    }).catch(() => { if (!cancelled) setCountError("無法載入 package 堂數，請重新開啟詳情。"); });
    return () => { cancelled = true; };
  }, [detailRow?.id, detailRow?.course_enrollment_id, detailRow?.student_id]);

  /** [F004][S002] Correct one linked package; backend authorizes and audits the balance change. */
  async function savePackageCounts() {
    if (!detailRow?.course_enrollment_id || countBusy || getAuthSession()?.role !== "ADMIN") return;
    const attended = Number(countDraft.attended);
    const remaining = Number(countDraft.remaining);
    if ([countDraft.attended, countDraft.remaining].some((value) => !value.trim()) ||
        [attended, remaining].some((value) => !Number.isFinite(value) || !Number.isInteger(value * 2) || value < 0 || value > 999) ||
        attended + remaining !== (detailRow.attended_lessons ?? 0) + (detailRow.remaining_lessons ?? 0)) {
      setCountError("堂數須為 0–999（每 0.5 堂）；已上加剩餘須等於套餐總堂數。");
      return;
    }
    if (!window.confirm(`更新此 package：已上 ${attended} 堂，剩餘 ${remaining} 堂？`)) return;
    setCountBusy(true);
    setCountError("");
    try {
      const result = await api.updateCourseLessonCounts(detailRow.course_enrollment_id, {
        attended_lessons: attended, reason: "付款紀錄頁修正 package 堂數"
      }) as { attended_lessons?: number; remaining_lessons?: number };
      if (result.attended_lessons !== attended || result.remaining_lessons !== remaining) throw new Error("伺服器尚未確認堂數更新，請重新載入核對。");
      setDetailRow({ ...detailRow, attended_lessons: attended, remaining_lessons: remaining });
      setUploadStatus("Package 堂數已更新。");
      await (onPaymentConfirmed ?? onReceiptUploaded)?.();
    } catch (error) {
      setCountError(error instanceof Error ? error.message : String(error));
    } finally {
      setCountBusy(false);
    }
  }

  async function toggleNoDocumentRequired(row: PaymentRecordRow, value: boolean) {
    if (row.record_type !== "installment" || !row.installment_plan_id || !row.installment_no) return;
    setNoDocumentBusyId(row.id);
    try {
      await api.setCategoryInstallmentNoDocument(row.installment_plan_id, row.installment_no, {
        no_document_required: value
      });
      setNoDocumentById((prev) => ({ ...prev, [row.id]: value }));
      setUploadStatus(
        value
          ? "已剔「唔需要上傳文件」— 可直接 Admin 確認付款（確認後發 PIN／WhatsApp）。"
          : "已取消 override，請上傳收據後再確認。"
      );
      if (onReceiptUploaded) await onReceiptUploaded();
    } catch (e) {
      alertApiError(e);
    } finally {
      setNoDocumentBusyId(null);
    }
  }

  /** Keep open 詳情 in sync after list reload (e.g. post-upload / confirm). */
  useEffect(() => {
    if (!detailRow) return;
    const next = rows.find((r) => r.id === detailRow.id);
    if (!next) return;
    setDetailRow({ ...next, attended_lessons: detailRow.attended_lessons, remaining_lessons: detailRow.remaining_lessons });
    // [F004][S002] Refresh modal only when a new server list arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  /**
   * [F004][S002]
   * Feature: Admin Reports & Financials
   * Step: Admin 確認付款 from 付款紀錄詳情
   * Logic: PATCH installment-paid → WhatsApp payment_status becomes 付款已確認.
   */
  async function handleConfirmPayment() {
    if (!detailRow || getAuthSession()?.role !== "ADMIN" || confirmBusy) return;
    const deduction = (detailRow.installment_no ?? 1) === 1 ? Number(deductLessons) : 0;
    if (!deductLessons.trim() || !Number.isInteger(deduction * 2) || deduction < 0 || deduction > 999) {
      setUploadStatus("扣堂數必須為 0–999，以 0.5 堂為單位。");
      return;
    }
    const isCategoryInstallment =
      detailRow.record_type === "installment" && !!detailRow.installment_plan_id;
    if (!detailRow.course_enrollment_id && !isCategoryInstallment) return;
    const installmentNo = detailRow.installment_no ?? 1;
    if (
      !window.confirm(
        `已核對此筆付款（第 ${installmentNo} 期）？\n確認首 ${deduction} 堂已實際上課，按已排日期記錄教練出勤及扣堂；已簽到課堂不重複扣堂。並發出 WhatsApp（付款狀態：付款已確認）及相應 PIN。`
      )
    ) {
      return;
    }
    setConfirmBusy(true);
    setUploadStatus("");
    try {
      type ConfirmWhatsapp = {
        pin_unlocked?: string;
        student?: { wa_me_url?: string; message?: string };
        coach?: { wa_me_url?: string };
      };
      let whatsapp: ConfirmWhatsapp | null = null;
      // [F004][S002] Backend applies initial lesson deduction atomically with confirmation.
      const categoryPayload = { amount: detailRow.amount ?? undefined, deduct_lessons: deduction };
      const coursePayload = { student_id: detailRow.student_id, installment_no: installmentNo, deduct_lessons: deduction };
      if (isCategoryInstallment) {
        // [F004][S002] Category installment proof uploaded by coach — Admin confirms here.
        const res = (await api.confirmCategoryInstallment(
          detailRow.installment_plan_id as number,
          installmentNo,
          categoryPayload
        )) as { whatsapp?: ConfirmWhatsapp };
        whatsapp = res.whatsapp ?? null;
      } else {
        const res = (await api.markCourseInstallmentPaid(detailRow.course_enrollment_id as number, coursePayload)) as { whatsapp?: ConfirmWhatsapp };
        whatsapp = res.whatsapp ?? null;
      }
      console.log("[F004][S002] Success: Admin confirmed payment from payment record", {
        courseId: detailRow.course_enrollment_id,
        installmentPlanId: detailRow.installment_plan_id,
        installmentNo,
        recordId: detailRow.id,
        pinUnlocked: whatsapp?.pin_unlocked
      });
      setDetailRow({ ...detailRow, status: "paid",
        attended_lessons: detailRow.attended_lessons == null ? undefined : detailRow.attended_lessons + deduction,
        remaining_lessons: detailRow.remaining_lessons == null ? undefined : detailRow.remaining_lessons - deduction
      });
      const pinNote =
        whatsapp?.pin_unlocked && whatsapp.pin_unlocked !== "—"
          ? ` PIN：${whatsapp.pin_unlocked}`
          : "";
      setUploadStatus(`付款已確認；已通知學生／教練。${pinNote}`);
      if (whatsapp?.student?.wa_me_url) {
        setPostUploadWhatsapp({
          studentMessage: whatsapp.student.message,
          studentWaUrl: whatsapp.student.wa_me_url,
          coachWaUrl: whatsapp.coach?.wa_me_url
        });
        // [F004][S002] Confirmation stays in Admin; WhatsApp links remain manual actions only.
      }
      if (onPaymentConfirmed) await onPaymentConfirmed();
      else if (onReceiptUploaded) await onReceiptUploaded();
      // [F004][S002] Re-read server counts so retried confirmations cannot display a second debit.
      if (detailRow.course_enrollment_id) {
        try {
          const counts = await api.courseLessonCounts(detailRow.course_enrollment_id) as { attended_lessons: number; remaining_lessons: number };
          setDetailRow((current) => current?.id === detailRow.id ? { ...current, ...counts } : current);
        } catch { setCountError("付款已確認，但未能更新堂數，請重新開啟詳情核對。"); }
      }
    } catch (e) {
      alertApiError(e);
      console.error("[F004][S002] Error: Admin confirm payment from payment record failed.");
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleDownload(row: PaymentRecordRow) {
    if (!row.receipt_id) return;
    setDownloadingId(row.receipt_id);
    try {
      await downloadReceiptFile(row.receipt_id, `receipt-${row.receipt_id}`);
    } catch (e) {
      // Fallback to public uploads URL when auth download fails.
      const href = apiAssetUrl(row.receipt_url) ?? row.receipt_url;
      if (href) window.open(href, "_blank", "noopener,noreferrer");
      else alertApiError(e);
    } finally {
      setDownloadingId(null);
    }
  }

  /**
   * [F004][S002]
   * Feature: Admin Reports & Financials
   * Step: Generate official receipt PDF from a confirmed payment record
   * Logic: GET receipt.pdf (admin-only) → browser download; no WhatsApp attachment.
   */
  async function handleReceiptPdf(row: PaymentRecordRow) {
    setReceiptPdfBusyId(row.id);
    try {
      await downloadBlobFile(
        `/api/admin/payment-records/${row.record_type}/${row.ref_id}/receipt.pdf`,
        `receipt-${row.record_type}-${row.ref_id}.pdf`
      );
    } catch (e) {
      alertApiError(e);
      console.error("[F004][S002] Error: Official receipt PDF generation failed.");
    } finally {
      setReceiptPdfBusyId(null);
    }
  }

  /** [F004][S002] Attach evidence from the table or detail dialog using the same scoped upload. */
  async function handleUploadFile(file: File, targetRow = detailRow) {
    if (!targetRow || uploading) return;
    const detailRow = targetRow;
    const lower = file.name.toLowerCase();
    const okExt = [".pdf", ".png", ".jpg", ".jpeg", ".webp"].some((ext) => lower.endsWith(ext));
    if (!okExt) {
      setUploadStatus("只接受 PDF 或圖片（jpg / png / webp）。");
      return;
    }
    setUploading(true);
    setUploadStatus("");
    setPostUploadWhatsapp(null);
    try {
      /**
       * [F004][S002]
       * Feature: Admin Reports & Financials
       * Step: Receipt upload is evidence only — WhatsApp after Admin 確認付款
       * Logic: Do not send payment WhatsApp on upload; confirm button triggers once.
       */
      const res = (await api.uploadMemberReceiptById(detailRow.student_id, {
        file,
        amount: detailRow.amount != null ? String(detailRow.amount) : undefined,
        payment_method: detailRow.payment_method ?? undefined,
        source: "RENEWAL",
        context: "付款紀錄詳情上傳",
        renewal_id: detailRow.record_type === "renewal" ? detailRow.ref_id : undefined,
        course_enrollment_id: detailRow.course_enrollment_id ?? undefined,
        installment_no:
          detailRow.installment_no ??
          (detailRow.record_type === "installment" ? detailRow.installment_no : undefined),
        installment_plan_id:
          detailRow.record_type === "installment" ? detailRow.installment_plan_id : undefined,
        send_whatsapp: false,
        notify_coach: false
      })) as {
        id?: number;
        file_url?: string;
        download_url?: string;
      };
      console.log("[F004][S002] Success: Receipt uploaded; awaiting Admin confirm for WhatsApp", {
        receiptId: res.id,
        renewalId: detailRow.record_type === "renewal" ? detailRow.ref_id : null
      });
      setPostUploadWhatsapp(null);
      setUploadStatus("上傳成功。請按「Admin 確認付款」後先會發出 WhatsApp（只發一次）。");
      if (onReceiptUploaded) await onReceiptUploaded();
      // Optimistically update modal — upload is evidence only; Admin confirm still required.
      if (res.id) {
        const awaitsConfirm = Boolean(
          detailRow.course_enrollment_id ||
            (detailRow.record_type === "installment" && detailRow.installment_plan_id)
        );
        setDetailRow(current => current?.id === detailRow.id ? {
          ...current,
          status: detailRow.status === "paid" ? "paid" : awaitsConfirm ? "pending_confirmation" : detailRow.status,
          receipt_id: res.id,
          receipt_url: res.file_url ?? detailRow.receipt_url,
          download_url: res.download_url ?? `/api/receipts/${res.id}/download`
        } : current);
      }
    } catch (e) {
      alertApiError(e);
      setUploadStatus(String(e));
      console.error("[F004][S002] Error: Receipt upload from payment detail failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function ReceiptLinks({ row }: { row: PaymentRecordRow }) {
    if (!row.receipt_id && !row.receipt_url) return <span className="text-ink/55">未上傳</span>;
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        {row.receipt_id ? (
          <button
            type="button"
            onClick={() => void handleDownload(row)}
            disabled={downloadingId === row.receipt_id}
            className="whitespace-nowrap font-medium text-black underline disabled:opacity-50"
          >
            {downloadingId === row.receipt_id ? "下載中…" : "下載文件"}
          </button>
        ) : null}
        {row.receipt_url ? (
          <a
            href={apiAssetUrl(row.receipt_url) ?? row.receipt_url}
            target="_blank"
            rel="noreferrer"
            className="whitespace-nowrap font-medium text-black underline"
          >
            開啟
          </a>
        ) : null}
      </span>
    );
  }

  /** [F004][S002] Existing attachment links or a direct file picker, without changing table layout. */
  function AttachmentCell({ row }: { row: PaymentRecordRow }) {
    if (row.receipt_id || row.receipt_url) return <ReceiptLinks row={row} />;
    return <label className={`inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-md border border-ink/15 px-2 text-xs font-medium text-ink ${uploading ? "opacity-50" : "hover:bg-canvas"}`}>
      <Upload className="h-3.5 w-3.5" aria-hidden />{uploading ? "上傳中…" : "上傳附件"}
      <input aria-label={`上傳附件：${row.student_name} ${row.label}`} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" disabled={uploading} className="sr-only" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void handleUploadFile(file, row);
      }} />
    </label>;
  }

  const showStatus = visibleOptional.status;
  const showCoach = visibleOptional.coach;
  const showReceipt = visibleOptional.receipt;

  const columnToggles = useMemo(
    () => (
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink/60">
        <span className="font-medium text-ink/45">顯示欄位：</span>
        {OPTIONAL_COLUMNS.map((col) => {
          const on = visibleOptional[col.id];
          return (
            <button
              key={col.id}
              type="button"
              onClick={() => setVisibleOptional((prev) => ({ ...prev, [col.id]: !prev[col.id] }))}
              className={`rounded-full border px-2.5 py-1 transition ${
                on
                  ? "border-primary bg-primary/15 font-medium text-black"
                  : "border-ink/15 bg-canvas text-ink/65 hover:border-primary/30"
              }`}
            >
              {col.label}
            </button>
          );
        })}
      </div>
    ),
    [visibleOptional]
  );

  if (!rows.length) {
    return <p className="text-sm text-ink/55">{emptyText}</p>;
  }

  const detailModal =
    portalReady && detailRow
      ? createPortal(
          <div
            className="fixed inset-0 z-[20000] flex items-center justify-center bg-ink/50 p-4"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDetailRow(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="payment-record-detail-title"
              className="w-[min(92vw,28rem)] max-h-[85vh] overflow-y-auto rounded-xl border border-ink/15 bg-surface p-5 text-left shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 id="payment-record-detail-title" className="text-base font-semibold text-ink">
                    付款詳情
                  </h3>
                  <p className="mt-1 text-xs text-ink/55">{recordTypeLabel(detailRow.record_type)}</p>
                </div>
                <button
                  type="button"
                  aria-label="關閉"
                  className="rounded-md p-1 text-ink/50 hover:bg-canvas hover:text-ink"
                  onClick={() => setDetailRow(null)}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* [F004][S002] Confirmed amounts remain locked; metadata edits are audited. */}
              {canConfirmPayment && getAuthSession()?.role === "ADMIN" && !editing ? <button type="button" onClick={startEdit} className="mt-3 min-h-11 rounded-lg border border-primary/40 px-4 text-sm font-semibold">編輯付款詳情</button> : null}
              {editing ? <form className="mt-3 space-y-3 rounded-lg border border-primary/25 bg-canvas p-3" onSubmit={e => { e.preventDefault(); void saveEdit(); }}>
                <label className="block text-sm">金額 HKD<input aria-label="編輯金額" type="number" min="0" max="9999999999" step="0.01" required disabled={detailRow.status === "paid" || editBusy} value={draft.amount} onChange={e => setDraft({...draft, amount:e.target.value})} className="mt-1 w-full rounded border border-ink/20 p-2 disabled:opacity-60" /></label>
                {detailRow.status === "paid" ? <p className="text-xs text-ink/60">已確認金額已鎖定；可修改方式、日期及備註。</p> : null}
                {detailRow.record_type === "installment" ? <label className="block text-sm">到期日<input aria-label="編輯到期日" type="date" required value={draft.due_date} onChange={e => setDraft({...draft,due_date:e.target.value})} className="w-full rounded border p-2" /></label> : <>
                  <label className="block text-sm">付款方式<select aria-label="編輯付款方式" value={draft.payment_method} required onChange={e => setDraft({...draft,payment_method:e.target.value})} className="mt-1 w-full rounded border border-ink/20 p-2"><option value="">請選擇</option>{Object.entries(PAYMENT_METHOD_LABELS).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
                  <label className="block text-sm">備註<textarea aria-label="編輯備註" maxLength={2000} value={draft.note} onChange={e => setDraft({...draft,note:e.target.value})} className="mt-1 w-full rounded border border-ink/20 p-2" /></label>
                </>}
                <label className="block text-sm">付款日期（香港時間）<input aria-label="編輯付款日期" type="datetime-local" required value={draft.created_at} onChange={e => setDraft({...draft,created_at:e.target.value})} className="mt-1 w-full rounded border border-ink/20 p-2" /></label>
                <label className="block text-sm">
                  分店（SW / TST）
                  <select
                    aria-label="編輯分店"
                    required
                    value={draft.branch_id}
                    onChange={(e) => setDraft({ ...draft, branch_id: e.target.value })}
                    className="mt-1 w-full rounded border border-ink/20 p-2"
                  >
                    <option value="">請選擇分店（SW / TST）</option>
                    {branchOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {memberBranchLabel(b)}
                      </option>
                    ))}
                  </select>
                </label>
                {editError ? <p role="alert" className="text-sm text-red-700">{editError}</p> : null}
                <div className="flex gap-2"><button type="submit" disabled={editBusy} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold">{editBusy ? "儲存中…" : "儲存修改"}</button><button type="button" disabled={editBusy} onClick={() => setEditing(false)} className="min-h-11 rounded-lg border px-4 text-sm">取消編輯</button></div>
              </form> : null}
              {/* [F004][S002] Explicit ADMIN-only package corrections, independent of payment confirmation. */}
              {canConfirmPayment && getAuthSession()?.isMasterAdmin === true && detailRow.attended_lessons != null && detailRow.remaining_lessons != null ? (
                <form className="mt-3 space-y-2 rounded-lg border border-ink/15 p-3" onSubmit={(event) => { event.preventDefault(); void savePackageCounts(); }}>
                  <p className="text-sm font-semibold">修改此 package 堂數</p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs">已上堂數<input aria-label="Package 已上堂數" required type="number" min="0" step="0.5" disabled={countBusy || confirmBusy} value={countDraft.attended} onChange={(e) => setCountDraft({ attended: e.target.value, remaining: String((detailRow.attended_lessons ?? 0) + (detailRow.remaining_lessons ?? 0) - Number(e.target.value)) })} className="mt-1 w-full rounded border border-ink/20 p-2 text-sm" /></label>
                    <label className="text-xs">剩餘堂數<input aria-label="Package 剩餘堂數" required type="number" min="0" step="0.5" disabled={countBusy || confirmBusy} value={countDraft.remaining} onChange={(e) => setCountDraft({ remaining: e.target.value, attended: String((detailRow.attended_lessons ?? 0) + (detailRow.remaining_lessons ?? 0) - Number(e.target.value)) })} className="mt-1 w-full rounded border border-ink/20 p-2 text-sm" /></label>
                  </div>
                  {countError ? <p role="alert" className="text-xs text-red-700">{countError}</p> : null}
                  <button type="submit" disabled={countBusy || confirmBusy} className="min-h-11 rounded-lg border border-primary/40 px-3 text-sm font-semibold disabled:opacity-50">{countBusy ? "儲存中…" : "儲存 package 堂數"}</button>
                </form>
              ) : null}
              <dl className="mt-3">
                {showStudent ? (
                  <DetailRow label="學員">
                    <Link
                      href={`/admin/students/${detailRow.student_id}`}
                      className="font-medium text-black underline"
                    >
                      {detailRow.student_name}
                    </Link>
                    <span className="ml-2 text-ink/55">{detailRow.student_phone}</span>
                  </DetailRow>
                ) : null}
                <DetailRow label="項目">{humanizePaymentLabel(detailRow.label)}</DetailRow>
                <DetailRow label="分店">{paymentBranchLabel(detailRow)}</DetailRow>
                <DetailRow label="金額">
                  <span className="font-semibold tabular-nums">{formatPaymentAmount(detailRow.amount)}</span>
                </DetailRow>
                <DetailRow label="方式">{formatPaymentMethod(detailRow.payment_method)}</DetailRow>
                <DetailRow label="備註">{detailRow.note || "—"}</DetailRow>
                <DetailRow label="狀態">{statusBadge(detailRow.status)}</DetailRow>
                <DetailRow label="教練">{detailRow.coach_name ?? "—"}</DetailRow>
                <DetailRow label="收據">
                  <ReceiptLinks row={detailRow} />
                  {detailRow.receipt_url && /\.(jpe?g|png|gif|webp)(?:\?|$)/i.test(detailRow.receipt_url) ? (
                    // [F004][S002] Show the uploaded receipt itself in Admin payment details.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={apiAssetUrl(detailRow.receipt_url) ?? detailRow.receipt_url}
                      alt={`${detailRow.student_name} 收據圖片`}
                      className="mt-3 max-h-80 w-full rounded border border-ink/15 bg-white object-contain"
                      loading="lazy"
                    />
                  ) : null}
                </DetailRow>
                {detailRow.record_type === "installment" &&
                detailRow.installment_plan_id &&
                detailRow.status === "outstanding" &&
                !detailRow.receipt_id ? (
                  <DetailRow label="唔使收據">
                    <label className="inline-flex items-center gap-2 text-sm text-ink/80">
                      <input
                        type="checkbox"
                        className="rounded border-ink/20"
                        checked={Boolean(noDocumentById[detailRow.id])}
                        disabled={noDocumentBusyId === detailRow.id || confirmBusy}
                        onChange={(e) => void toggleNoDocumentRequired(detailRow, e.target.checked)}
                      />
                      唔需要上傳文件（已付 package override）
                    </label>
                    <p className="mt-1 text-[11px] text-ink/50">
                      匯入已付舊 package 可剔呢格，唔使上傳收據，直接 Admin 確認後發 PIN。
                    </p>
                  </DetailRow>
                ) : null}
                {canUploadPaymentProof(detailRow) ? (
                  <DetailRow label="上傳文件">
                    <div className="space-y-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,.pdf,application/pdf"
                        disabled={uploading || Boolean(noDocumentById[detailRow.id])}
                        className="block w-full text-xs text-ink file:mr-2 file:rounded-md file:border-0 file:bg-primary/20 file:px-2 file:py-1 file:text-xs file:font-medium file:text-black"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleUploadFile(file);
                        }}
                      />
                      <p className="text-[11px] text-ink/50">
                        支援 PDF / JPG / PNG / WEBP（最大 5MB）。上傳後狀態轉「待確認」，再按 Admin 確認付款。
                      </p>
                      {uploading ? (
                        <p className="inline-flex items-center gap-1 text-xs text-ink/60">
                          <Upload className="h-3.5 w-3.5 animate-pulse" aria-hidden />
                          上傳中…
                        </p>
                      ) : null}
                      {uploadStatus ? <p className="text-xs text-ink/70">{uploadStatus}</p> : null}
                    </div>
                  </DetailRow>
                ) : null}
                <DetailRow label="日期">{fmtDate(detailRow.created_at)}</DetailRow>
                {detailRow.due_date ? <DetailRow label="到期">{detailRow.due_date}</DetailRow> : null}
                {detailRow.paid_at ? <DetailRow label="已付於">{fmtDate(detailRow.paid_at)}</DetailRow> : null}
                {postUploadWhatsapp?.studentMessage ? (
                  <DetailRow label="WhatsApp">
                    <pre className="max-h-36 overflow-auto whitespace-pre-wrap rounded-lg border border-ink/10 bg-canvas p-2 text-[11px] text-ink/80">
                      {postUploadWhatsapp.studentMessage}
                    </pre>
                  </DetailRow>
                ) : null}
              </dl>

              {uploadStatus && !canUploadPaymentProof(detailRow) ? (
                <p className="mt-3 text-xs text-emerald-800">{uploadStatus}</p>
              ) : null}

              {/* [F004][S002] Initial deduction is optional and applies only to first-period confirmation. */}
              {canConfirmPayment && getAuthSession()?.isMasterAdmin === true && (detailRow.installment_no ?? 1) === 1 && canConfirmPaymentRow(detailRow, Boolean(noDocumentById[detailRow.id])) ? (
                <label className="mt-3 block text-sm">確認付款時扣除首幾堂
                  <input aria-label="確認付款扣除堂數" type="number" min="0" step="0.5" required value={deductLessons} disabled={confirmBusy || countBusy} onChange={(event) => setDeductLessons(event.target.value)} className="mt-1 w-full rounded-lg border border-ink/20 p-2" />
                  <span className="mt-1 block text-xs text-ink/60">只限 Master、首期確認。預設 0；只填已實際上課的首堂時數（1.5 小時填 1.5），按已排日期計入教練出勤，學生毋須再掃 QR。未上課請填 0。</span>
                </label>
              ) : null}
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-ink/[0.06] pt-4">
                {postUploadWhatsapp?.studentWaUrl ? (
                  <WhatsAppButton href={postUploadWhatsapp.studentWaUrl} label="再發 WhatsApp（學生）" />
                ) : null}
                {postUploadWhatsapp?.coachWaUrl ? (
                  <WhatsAppButton href={postUploadWhatsapp.coachWaUrl} label="再發 WhatsApp（教練）" />
                ) : null}
                {(detailRow.status === "missing_receipt" ||
                  (detailRow.record_type === "installment" && detailRow.status === "outstanding")) &&
                !detailRow.receipt_id && !detailRow.receipt_url && onRequestReceiptUpload ? (
                  <WhatsAppButton
                    label={receiptUploadBusyId === detailRow.id ? "產生中…" : "WhatsApp 請上傳收據"}
                    disabled={receiptUploadBusyId === detailRow.id}
                    onClick={() => void onRequestReceiptUpload(detailRow)}
                  />
                ) : null}
                {canConfirmPayment && getAuthSession()?.role === "ADMIN" &&
                canConfirmPaymentRow(detailRow, Boolean(noDocumentById[detailRow.id])) ? (
                  <button
                    type="button"
                    disabled={confirmBusy || countBusy || noDocumentBusyId === detailRow.id}
                    onClick={() => void handleConfirmPayment()}
                    className="rounded-lg border border-emerald-600/40 bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {confirmBusy ? "確認中…" : "Admin 確認付款"}
                  </button>
                ) : null}
                {onDelete &&
                (detailRow.record_type === "renewal" || detailRow.record_type === "receipt") ? (
                  <button
                    type="button"
                    onClick={() => {
                      void onDelete(detailRow);
                      setDetailRow(null);
                    }}
                    className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-medium text-rose-700"
                  >
                    刪除
                  </button>
                ) : null}
                {detailRow.status === "paid" ? (
                  <button
                    type="button"
                    disabled={receiptPdfBusyId === detailRow.id}
                    onClick={() => void handleReceiptPdf(detailRow)}
                    className="rounded-lg border border-ink/15 px-3 py-2 text-sm font-medium text-ink hover:bg-ink/5 disabled:opacity-50"
                  >
                    {receiptPdfBusyId === detailRow.id ? "產生中…" : "收據 PDF"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-black"
                  onClick={() => setDetailRow(null)}
                >
                  關閉
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <div className="mb-3">{columnToggles}</div>

      <div className="space-y-3 md:hidden">
        {rows.map((row) => (
          <article key={row.id} className="rounded-xl border border-ink/10 bg-surface p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {showStudent ? (
                  <>
                    <Link href={`/admin/students/${row.student_id}`} className="font-semibold text-ink underline">
                      {row.student_name}
                    </Link>
                    <p className="text-xs text-ink/50">{row.student_phone}</p>
                  </>
                ) : null}
                <p className={`text-sm text-ink/85 ${showStudent ? "mt-1" : ""}`}>
                  {humanizePaymentLabel(row.label)}
                </p>
              </div>
              {showStatus ? statusBadge(row.status) : null}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-ink/70">
              <div>
                <dt className="text-ink/45">金額</dt>
                <dd className="font-semibold tabular-nums text-ink">{formatPaymentAmount(row.amount)}</dd>
              </div>
              <div>
                <dt className="text-ink/45">方式</dt>
                <dd>{formatPaymentMethod(row.payment_method)}</dd>
              </div>
              {showCoach ? (
                <div>
                  <dt className="text-ink/45">教練</dt>
                  <dd>{row.coach_name ?? "—"}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-ink/45">日期</dt>
                <dd>{fmtDate(row.created_at)}</dd>
              </div>
            </dl>
            {showReceipt ? (
              <div className="mt-2 text-xs">
                <span className="mr-2 text-ink/50">附件</span><AttachmentCell row={row} />
              </div>
            ) : null}
            {(row.status === "missing_receipt" ||
              (row.record_type === "installment" && row.status === "outstanding")) &&
            !row.receipt_id && !row.receipt_url && onRequestReceiptUpload ? (
              <div className="mt-2">
                <WhatsAppButton
                  label={receiptUploadBusyId === row.id ? "產生中…" : "WhatsApp 請上傳收據"}
                  disabled={receiptUploadBusyId === row.id}
                  onClick={() => void onRequestReceiptUpload(row)}
                />
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setDetailRow(row)}
                className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap text-xs font-medium text-black underline"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden />
                {canUploadPaymentProof(row) ||
                (row.record_type === "installment" && row.status === "outstanding")
                  ? "詳情 · 上傳／確認"
                  : canConfirmPayment && canConfirmPaymentRow(row, Boolean(noDocumentById[row.id]))
                    ? "詳情 · Admin 確認付款"
                    : "詳情"}
              </button>
              {onDelete && (row.record_type === "renewal" || row.record_type === "receipt") ? (
                <button
                  type="button"
                  onClick={() => void onDelete(row)}
                  className="text-xs font-medium text-rose-700 underline"
                >
                  刪除
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-ink/10 bg-surface shadow-sm md:block">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-ink/10 bg-canvas/80 text-xs text-ink/60">
            <tr>
              {showStudent ? <th className="px-3 py-2">學員</th> : null}
              <th className="px-3 py-2">項目</th>
              <th className="px-3 py-2">金額</th>
              <th className="px-3 py-2">方式</th>
              {showStatus ? <th className="w-20 px-3 py-2">狀態</th> : null}
              {showCoach ? <th className="px-3 py-2">教練</th> : null}
              {showReceipt ? <th className="px-3 py-2">附件</th> : null}
              <th className="px-3 py-2">日期 (HKT)</th>
              <th className="min-w-44 px-3 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-ink/[0.06] text-ink/85">
                {showStudent ? (
                  <td className="px-3 py-2">
                    <Link href={`/admin/students/${row.student_id}`} className="font-medium text-ink underline">
                      {row.student_name}
                    </Link>
                    <div className="text-xs text-ink/50">{row.student_phone}</div>
                  </td>
                ) : null}
                <td className="px-3 py-2">
                  <div
                    className="line-clamp-3 max-w-[24rem]"
                    title={humanizePaymentLabel(row.label)}
                  >
                    {humanizePaymentLabel(row.label)}
                  </div>
                </td>
                <td className="px-3 py-2 whitespace-nowrap font-medium tabular-nums">
                  {formatPaymentAmount(row.amount)}
                </td>
                <td className="px-3 py-2">{formatPaymentMethod(row.payment_method)}</td>
                {showStatus ? <td className="w-20 px-3 py-2">{statusBadge(row.status)}</td> : null}
                {showCoach ? <td className="px-3 py-2">{row.coach_name ?? "—"}</td> : null}
                {showReceipt ? (
                  <td className="px-3 py-2">
                    <AttachmentCell row={row} />
                  </td>
                ) : null}
                <td className="px-3 py-2 whitespace-nowrap text-xs">{fmtDate(row.created_at)}</td>
                <td className="px-3 py-2">
                  <div className="flex min-w-36 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailRow(row)}
                      className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap text-xs font-medium text-black underline"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden />
                      {canUploadPaymentProof(row) ||
                      (row.record_type === "installment" && row.status === "outstanding")
                        ? "詳情 · 上傳／確認"
                        : canConfirmPayment && canConfirmPaymentRow(row, Boolean(noDocumentById[row.id]))
                          ? "詳情 · 確認"
                          : "詳情"}
                    </button>
                    {onDelete && (row.record_type === "renewal" || row.record_type === "receipt") ? (
                      <button
                        type="button"
                        onClick={() => void onDelete(row)}
                        className="text-xs font-medium text-rose-700 underline"
                      >
                        刪除
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detailModal}
    </>
  );
}
