"use client";

/**
 * [F001][S001]
 * Feature: Student Onboarding
 * Step: Admin student-id detail — profile, course PINs, category ledger, renewals, activity
 * Logic: Tabs without legacy 帳戶 PIN; receipt upload modal + post-upload success WhatsApp popup.
 */

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import BackendShell from "../../../../components/backend-shell";
import { SignaturePad, type SignaturePadHandle } from "../../../../components/onboarding/signature-pad";
import PaymentRecordsTable from "../../../../components/payment-records-table";
import WhatsAppButton from "../../../../components/whatsapp-button";
import CourseLessonHistory from "../../../../components/course-lesson-history";
import { alertApiError, api, apiAssetUrl } from "../../../../lib/api";
import { getAuthSession } from "../../../../lib/auth";
import { openWhatsAppLink } from "../../../../lib/whatsapp-utils";
import type {
  BranchDto,
  CategoryEnrollmentRow,
  CoachDto,
  InstallmentSegmentPinDto,
  MemberFull,
  PaymentRecordRow
} from "../../../../types/api";

const PARQ_LABELS: Record<string, string> = {
  q1_heart_condition: "心臟問題（只宜醫生建議下運動）",
  q2_chest_pain_activity: "運動時胸痛",
  q3_chest_pain_rest: "休息時胸痛（過去一個月）",
  q4_dizziness: "運動後暈眩",
  q5_bone_joint_problem: "骨骼／關節問題會因運動惡化",
  q6_blood_pressure_meds: "服用血壓或心臟藥物",
  q7_other_reason: "其他醫生未建議運動的原因"
};

function medicalStatusLabel(status: string | undefined): string {
  if (status === "pending") return "候補（待醫生證明）";
  if (status === "received") return "已收到證明";
  return "毋須";
}

const tabs = ["資料", "現有課程", "過往課程記錄", "付款紀錄", "活動紀錄"] as const;

type CatRow = { id: number; name: string; course_ratio?: "1:1" | "1:2" | null; is_deleted?: boolean };

function adminStudentDetailHref(hkid: string | null | undefined): string | null {
  const id = (hkid || "").trim();
  if (!id) return null;
  return `/admin/students/${encodeURIComponent(id)}`;
}

/** [F001][S001] Map backend activity_log.type codes to admin-facing 繁中 labels. */
function activityTypeLabel(type: string): string {
  const map: Record<string, string> = {
    member_create: "新會員登記",
    member_profile_update: "更新學生資料",
    member_photo_upload: "上傳學生相片",
    coach_signature_update: "更新學生簽名",
    medical_clearance_upload: "上傳 PAR-Q 醫生證明",
    receipt_upload: "上傳收據／付款憑證",
    renewal_create: "報 Course／續會收費",
    trial_class_create: "試堂／加堂登記",
    category_enrollment_upsert: "課程種類入帳（堂數／分期）",
    coach_quota_1: "使用教練試堂名額",
    coach_trial_quota: "使用教練試堂名額",
    checkin: "課堂簽到扣堂",
    trial_purchase: "試堂購買（舊紀錄）"
  };
  return map[type] ?? "其他活動紀錄";
}

function fmtDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("zh-HK", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return iso;
  }
}

function paymentStatusLabel(status: string, paidAt?: string | null): string {
  if (paidAt) return `已付款 ${fmtDateTime(paidAt)}`;
  const normalized = status.toLowerCase();
  if (normalized === "pending") return "未付款";
  if (normalized === "paid") return "已付款";
  return status;
}

function installmentAmountLabel(amount: number): string {
  return amount > 0 ? `HKD ${amount}` : "未設定金額";
}

function ReceiptThumb({ fileUrl, label }: { fileUrl: string; label: string }) {
  const [failed, setFailed] = useState(false);
  const lower = fileUrl.split("?")[0].toLowerCase();
  const isImage = /\.(jpg|jpeg|png|gif|webp)$/i.test(lower);
  if (failed) {
    return <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">檔案預覽失敗，請按連結開啟。</p>;
  }
  if (isImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fileUrl}
        alt={label}
        className="mt-2 max-h-40 w-full rounded border border-ink/10 object-contain"
        onError={() => {
          console.warn("[F007][S004] Receipt image failed to load", { fileUrl });
          setFailed(true);
        }}
      />
    );
  }
  return (
    <a
      href={fileUrl}
      target="_blank"
      rel="noreferrer"
      className="mt-2 inline-block text-sm font-medium text-primary underline"
    >
      開啟檔案（PDF／其他）
    </a>
  );
}

export default function AdminStudentDetailPage() {
  const params = useParams<{ hkid: string }>();
  const router = useRouter();
  const [data, setData] = useState<MemberFull | null>(null);
  const [tab, setTab] = useState<(typeof tabs)[number]>("資料");
  const [toast, setToast] = useState("");
  const [showParq, setShowParq] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [categories, setCategories] = useState<CatRow[]>([]);
  const [catId, setCatId] = useState<number | "">("");
  /** [F004][S002] Legacy category ledger — shell course + WA use this coach. */
  const [categoryCoachId, setCategoryCoachId] = useState<number | "">("");
  /** String while editing so mobile can clear digits (e.g. delete "1" then type "30"). */
  const [lessonsText, setLessonsText] = useState("10");
  const [priorLessonsText, setPriorLessonsText] = useState("0");
  const [installmentsText, setInstallmentsText] = useState("3");
  /** [F002][S003] Companion B — required when saving 一對二 on primary A. */
  const [partnerPhoneText, setPartnerPhoneText] = useState("");
  const [saving, setSaving] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [receiptUploading, setReceiptUploading] = useState(false);
  const [medicalUploading, setMedicalUploading] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [signatureFailed, setSignatureFailed] = useState(false);
  /** [F001][S004] Keep unsigned canvas changes local until the student submits. */
  const signaturePadRef = useRef<SignaturePadHandle>(null);
  const [signatureDraft, setSignatureDraft] = useState("");
  const [signatureSaving, setSignatureSaving] = useState(false);
  const [signatureError, setSignatureError] = useState("");
  const [signatureRevision, setSignatureRevision] = useState(0);
  /** [F004][S002] When staff picks an unpaid installment, pre-fill receipt modal (分期第 N 期). */
  const [receiptInstallmentCtx, setReceiptInstallmentCtx] = useState<{
    kind: "category" | "course";
    installmentNo: number;
    categoryName: string;
    installmentPlanId?: number;
    courseEnrollmentId?: number;
  } | null>(null);
  /** [F004][S002] Busy key while toggling 「唔需要上傳文件」 (course:{id}:{no} / cat:{planId}:{no}). */
  const [noUploadBusy, setNoUploadBusy] = useState<string | null>(null);
  /** [F004][S002] Newly confirmed period PIN surfaced right after Admin 確認付款. */
  const [confirmedPin, setConfirmedPin] = useState<{ label: string; pin: string } | null>(null);
  /** [F004][S002] Visible Y/N — removed packages stay readable so their payment records never disappear. */
  const [showDeletedPackages, setShowDeletedPackages] = useState(false);
  /** [F003][S005] Expand one course's actual lesson history on demand. */
  const [expandedCourseId, setExpandedCourseId] = useState<number | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptUploadSuccess, setReceiptUploadSuccess] = useState<{
    isInstallment: boolean;
    pinUnlocked?: string;
    studentMessage?: string;
    studentWaUrl?: string;
    coachWaUrl?: string;
  } | null>(null);
  const [receiptPromptBusy, setReceiptPromptBusy] = useState(false);
  const [receiptUploadPromptBusyId, setReceiptUploadPromptBusyId] = useState<string | null>(null);
  const [coaches, setCoaches] = useState<CoachDto[]>([]);
  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [transferBusy, setTransferBusy] = useState<number | null>(null);
  const [transferBranchBusy, setTransferBranchBusy] = useState<number | null>(null);
  const [paymentConfirmBusy, setPaymentConfirmBusy] = useState<string | null>(null);
  const [transferCoachPick, setTransferCoachPick] = useState<Record<number, number | "">>({});
  const [transferBranchPick, setTransferBranchPick] = useState<Record<number, number | "">>({});
  const isAdmin = getAuthSession()?.role === "ADMIN";
  /** [F004][S002] Only Master can edit existing package lesson totals and imported attendance. */
  const isMaster = getAuthSession()?.isMasterAdmin === true || ["masterzoe", "masterfung"].includes(getAuthSession()?.username.toLowerCase() ?? "");
  const studentId = decodeURIComponent(params.hkid);

  /**
   * [F001][S004]
   * Feature: Student signature
   * Step: Submit a missing or unavailable PNG signature
   * Logic: Reuse the authorized staff endpoint; display the saved image only after persistence succeeds.
   */
  async function submitSignature() {
    if (!data || signatureSaving || signaturePadRef.current?.isEmpty()) return;
    const png = signaturePadRef.current?.getDataUrl();
    if (!png) return;
    setSignatureSaving(true);
    setSignatureError("");
    try {
      const result = (await api.coachUpdateSignature(data.profile.id, png)) as {
        signature_image_url: string;
      };
      setData((current) => current ? {
        ...current,
        profile: { ...current.profile, signature_image_url: result.signature_image_url }
      } : current);
      setSignatureRevision(Date.now());
      setSignatureFailed(false);
      setSignatureDraft("");
      setToast("簽名已更新");
    } catch (error) {
      console.error("[F001][S004] Error: Signature update failed");
      setSignatureError("簽名未能儲存，請重試。你嘅筆跡仍然保留。");
      alertApiError(error);
    } finally {
      setSignatureSaving(false);
    }
  }

  /** [F004][S002] Admin confirms actual payment; the server issues later PINs and notifies once. */
  async function confirmCoursePayment(
    courseId: number,
    courseTitle: string,
    installmentNo: number,
    legacyPlanId?: number | null,
    legacyAmountHkd?: number | null
  ) {
    if (!data || !window.confirm(`已核對「${courseTitle}」第 ${installmentNo} 期付款？確認後會發出 WhatsApp 通知學生（含 PIN），並通知教練（不含學生 PIN）。`)) return;
    setPaymentConfirmBusy(`${courseId}:${installmentNo}`);
    try {
      // [F004][S002] Old package course card confirms via the linked category plan when present.
      const res = (
        legacyPlanId
          ? await api.confirmCategoryInstallment(legacyPlanId, installmentNo, {
              amount:
                legacyAmountHkd != null && legacyAmountHkd > 0 ? legacyAmountHkd : undefined
            })
          : await api.markCourseInstallmentPaid(courseId, {
              student_id: data.profile.id,
              installment_no: installmentNo
            })
      ) as {
        enrollments?: Array<{ installment_segments?: InstallmentSegmentPinDto[] }>;
        whatsapp?: {
          student?: { wa_me_url?: string };
          coach?: { wa_me_url?: string };
          pin_unlocked?: string;
        };
      };
      const pin =
        res?.enrollments?.[0]?.installment_segments?.find(
          (segment) => segment.installment_no === installmentNo
        )?.pin || res?.whatsapp?.pin_unlocked;
      setConfirmedPin({
        label: `「${courseTitle}」第 ${installmentNo} 期`,
        pin: pin || "—（請刷新後查看）"
      });
      const studentWa = res?.whatsapp?.student?.wa_me_url;
      const coachWa = res?.whatsapp?.coach?.wa_me_url;
      if (studentWa) openWhatsAppLink(studentWa);
      else if (coachWa) openWhatsAppLink(coachWa);
      else setToast("已確認付款；如未開 WhatsApp，請到 WhatsApp 日誌核對是否已發送。");
      if (studentWa && coachWa) {
        setReceiptUploadSuccess({
          isInstallment: true,
          pinUnlocked: pin,
          studentWaUrl: studentWa,
          coachWaUrl: coachWa
        });
      }
      reload();
    } catch (error) {
      alertApiError(error);
    } finally {
      setPaymentConfirmBusy(null);
    }
  }

  /** [F004][S002] Admin confirms category / 舊 package installment; same WhatsApp notify path as 分期付款學生. */
  async function confirmCategoryPayment(
    planId: number,
    installmentNo: number,
    categoryName: string,
    amount?: number | null
  ) {
    if (
      !window.confirm(
        `已核對「${categoryName}」第 ${installmentNo} 期付款？確認後會發出 WhatsApp 通知學生（含 PIN），並通知教練（不含學生 PIN）。`
      )
    ) {
      return;
    }
    setPaymentConfirmBusy(`cat:${planId}:${installmentNo}`);
    try {
      const res = (await api.confirmCategoryInstallment(planId, installmentNo, {
        amount: amount ?? undefined
      })) as {
        whatsapp?: {
          student?: { wa_me_url?: string };
          coach?: { wa_me_url?: string };
          pin_unlocked?: string;
        };
      };
      const pin = res?.whatsapp?.pin_unlocked;
      setConfirmedPin({
        label: `「${categoryName}」第 ${installmentNo} 期`,
        pin: pin && pin !== "—" ? pin : "—（舊 package 確認後未必有課程 PIN；教練排堂後先有簽到 PIN）"
      });
      const studentWa = res?.whatsapp?.student?.wa_me_url;
      const coachWa = res?.whatsapp?.coach?.wa_me_url;
      if (studentWa) openWhatsAppLink(studentWa);
      else if (coachWa) openWhatsAppLink(coachWa);
      else setToast("已確認付款；如未開 WhatsApp，請到 WhatsApp 日誌核對是否已發送。");
      if (studentWa && coachWa) {
        setReceiptUploadSuccess({
          isInstallment: true,
          pinUnlocked: pin,
          studentWaUrl: studentWa,
          coachWaUrl: coachWa
        });
      }
      reload();
    } catch (error) {
      alertApiError(error);
    } finally {
      setPaymentConfirmBusy(null);
    }
  }

  /** [F004][S002] Undo a mistaken paid mark on one category / old-package period. */
  async function unconfirmCategoryPayment(planId: number, installmentNo: number, categoryName: string) {
    if (
      !window.confirm(
        `將「${categoryName}」第 ${installmentNo} 期改回未付款？只影響呢一期，唔會自動改其他期。`
      )
    ) {
      return;
    }
    setPaymentConfirmBusy(`cat-un:${planId}:${installmentNo}`);
    try {
      await api.unconfirmCategoryInstallment(planId, installmentNo);
      setToast(`第 ${installmentNo} 期已改回未付款，可再剔「唔需要上傳文件」後確認。`);
      reload();
    } catch (error) {
      alertApiError(error);
    } finally {
      setPaymentConfirmBusy(null);
    }
  }

  /** [F004][S002] Admin sets or updates amount on one unpaid category / old-package period. */
  async function setCategoryInstallmentAmount(
    planId: number,
    installmentNo: number,
    amount: number
  ) {
    setPaymentConfirmBusy(`cat-amt:${planId}:${installmentNo}`);
    try {
      await api.setCategoryInstallmentAmount(planId, installmentNo, { amount });
      setToast(`第 ${installmentNo} 期金額已更新為 HKD ${amount}`);
      reload();
    } catch (error) {
      alertApiError(error);
    } finally {
      setPaymentConfirmBusy(null);
    }
  }

  /** [F004][S002] Tick 「唔需要上傳文件」 for one course installment period (gates Admin 確認付款). */
  async function toggleCourseNoUpload(courseId: number, installmentNo: number, noUpload: boolean) {
    if (!data?.profile.id) return;
    setNoUploadBusy(`${courseId}:${installmentNo}`);
    try {
      await api.setCourseInstallmentNoUpload(courseId, {
        student_id: data.profile.id,
        installment_no: installmentNo,
        no_upload: noUpload
      });
      setToast(noUpload ? `第 ${installmentNo} 期已設為唔需要上傳文件` : `第 ${installmentNo} 期已恢復需要上傳文件`);
      reload();
    } catch (error) {
      alertApiError(error);
    } finally {
      setNoUploadBusy(null);
    }
  }

  /** [F004][S002] Tick 「唔需要上傳文件」 for one category installment period. */
  async function toggleCategoryNoDocument(planId: number, installmentNo: number, value: boolean) {
    setNoUploadBusy(`cat:${planId}:${installmentNo}`);
    try {
      await api.setCategoryInstallmentNoDocument(planId, installmentNo, { no_document_required: value });
      setToast(`第 ${installmentNo} 期已${value ? "設為唔需要" : "恢復需要"}上傳文件`);
      reload();
    } catch (error) {
      alertApiError(error);
    } finally {
      setNoUploadBusy(null);
    }
  }

  function openReceiptModal(ctx?: {
    kind: "category" | "course";
    installmentNo: number;
    categoryName: string;
    installmentPlanId?: number;
    courseEnrollmentId?: number;
  }) {
    setReceiptInstallmentCtx(ctx ?? null);
    setReceiptUploadSuccess(null);
    setReceiptModalOpen(true);
  }

  function closeReceiptModal() {
    setReceiptModalOpen(false);
    setReceiptInstallmentCtx(null);
  }

  function closeReceiptSuccessModal() {
    setReceiptUploadSuccess(null);
  }

  const reload = useCallback(() => {
    void api
      .memberFullById(studentId, { includeDeleted: showDeletedPackages })
      .then((row) => setData(row as MemberFull))
      .catch(alertApiError);
  }, [studentId, showDeletedPackages]);

  useEffect(() => {
    reload();
  }, [reload]);

  /**
   * [F001][S001]
   * Feature: Student Onboarding
   * Step: Returning from 「+ Purchase / 買堂」(regCourse) re-fetches this page
   * Logic: App Router restores cached page state on back/forward — refresh on focus so 已新增課程／堂數 are up to date.
   */
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);

  useEffect(() => {
    setPhotoFailed(false);
  }, [data?.profile.photo_url]);

  useEffect(() => {
    setSignatureFailed(false);
  }, [data?.profile.signature_image_url]);

  useEffect(() => {
    void api
      .courseCategories(false)
      .then((rows) => setCategories(rows as CatRow[]))
      .catch(alertApiError);
  }, []);

  const categoryCoachOptions = useMemo(() => {
    const active = coaches.filter((c) => c.active !== false);
    if (catId === "") return active;
    const cid = Number(catId);
    const skilled = active.filter((c) => (c.skill_category_ids ?? []).includes(cid));
    return skilled.length > 0 ? skilled : active;
  }, [coaches, catId]);

  useEffect(() => {
    const onboardId = data?.profile.onboarding_coach_id;
    if (onboardId && categoryCoachOptions.some((c) => c.id === onboardId)) {
      setCategoryCoachId((prev) => (prev === "" ? onboardId : prev));
    }
  }, [data?.profile.onboarding_coach_id, categoryCoachOptions]);

  useEffect(() => {
    if (categoryCoachId === "") return;
    if (!categoryCoachOptions.some((c) => c.id === categoryCoachId)) {
      setCategoryCoachId("");
    }
  }, [categoryCoachId, categoryCoachOptions]);

  useEffect(() => {
    if (!isAdmin) return;
    void api.publicCoaches().then((rows) => setCoaches(Array.isArray(rows) ? (rows as CoachDto[]) : [])).catch(() => {});
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    void api
      .branches()
      .then((rows) => {
        const list = Array.isArray(rows) ? (rows as BranchDto[]) : [];
        setBranches(list.filter((b) => b.active !== false));
      })
      .catch(() => {});
  }, [isAdmin]);

  async function onTransferCoach(courseId: number) {
    const nextCoachId = transferCoachPick[courseId];
    if (!nextCoachId) {
      alertApiError(new Error("請選擇新教練"));
      return;
    }
    setTransferBusy(courseId);
    try {
      await api.assignCourseCoach(courseId, Number(nextCoachId));
      setToast("已轉教練（僅 Admin 可操作）");
      reload();
    } catch (e) {
      alertApiError(e);
    } finally {
      setTransferBusy(null);
    }
  }

  async function onTransferBranch(courseId: number) {
    const nextBranchId = transferBranchPick[courseId];
    if (!nextBranchId) {
      alertApiError(new Error("請選擇分店"));
      return;
    }
    setTransferBranchBusy(courseId);
    try {
      await api.assignCourseBranch(courseId, Number(nextBranchId));
      setToast("已更新分店（僅 Admin 可操作）");
      reload();
    } catch (e) {
      alertApiError(e);
    } finally {
      setTransferBranchBusy(null);
    }
  }

  async function onSaveCategoryEnrollment() {
    if (!data?.profile.id || catId === "") {
      alertApiError(new Error("請選擇課程種類"));
      return;
    }
    if (categoryCoachId === "") {
      alertApiError(new Error("請選擇負責教練"));
      return;
    }
    const lessons = Number(lessonsText);
    if (!Number.isInteger(lessons) || lessons < 1) {
      alertApiError(new Error("總堂數必須至少為 1"));
      return;
    }
    const priorLessons = Number(priorLessonsText || "0");
    if (!Number.isInteger(priorLessons) || priorLessons < 0 || priorLessons > lessons) {
      alertApiError(new Error("以上堂數須為 0 至總堂數之間"));
      return;
    }
    const installments = Number(installmentsText);
    if (installments > 12) {
      alertApiError(new Error("最多分12期"));
      return;
    }
    if (!Number.isInteger(installments) || installments < 1 || installments > lessons) {
      alertApiError(new Error("分期數必須介乎 1 至總堂數"));
      return;
    }
    const selectedCat = categories.find((c) => c.id === Number(catId));
    const duoCategory = selectedCat?.course_ratio === "1:2";
    const partnerPhone = partnerPhoneText.replace(/\D/g, "").slice(-8);
    if (duoCategory && partnerPhone.length !== 8) {
      alertApiError(new Error("一對二 package 必須填寫同伴香港手機（8 位數字）。"));
      return;
    }
    setSaving(true);
    try {
      const res = (await api.upsertStudentCategoryEnrollment(data.profile.id, {
        course_category_id: Number(catId),
        coach_id: Number(categoryCoachId),
        total_lessons: lessons,
        total_installments: installments,
        lessons_already_taken: priorLessons,
        ...(duoCategory ? { partner_phone: partnerPhone } : {})
      })) as { lesson_balance?: number; checkin_pin?: string };
      const pin = String(res?.checkin_pin || "").trim();
      if (pin && pin !== "—") {
        setConfirmedPin({ label: "匯入／更新 package", pin });
        setToast(
          typeof res?.lesson_balance === "number"
            ? `已更新課程／堂數（餘堂 ${res.lesson_balance}）· PIN ${pin}`
            : `已更新課程／堂數 · PIN ${pin}`
        );
      } else {
        setToast(
          typeof res?.lesson_balance === "number"
            ? `已更新課程／堂數（餘堂 ${res.lesson_balance}）。請到分期剔「唔需要上傳文件」或上傳收據後 Admin 確認，以發出 PIN。`
            : "已更新課程／堂數。請到分期確認付款以發出 PIN。"
        );
      }
      reload();
    } catch (e) {
      alertApiError(e);
    } finally {
      setSaving(false);
    }
  }

  function focusReceiptUploadSection() {
    setTab("現有課程");
    openReceiptModal();
  }

  async function promptReceiptUploadViaWhatsApp(courseEnrollmentId?: number) {
    if (!data?.profile.id) return;
    setReceiptPromptBusy(true);
    try {
      const res = (await api.requestReceiptUpload(data.profile.id, {
        course_enrollment_id: courseEnrollmentId
      })) as { whatsapp?: { wa_me_url?: string; message?: string } };
      const url = res.whatsapp?.wa_me_url;
      if (url) {
        openWhatsAppLink(url);
        setToast("已開啟 WhatsApp — 請確認訊息後人手 Send");
      } else {
        setToast("已記錄提醒訊息");
      }
    } catch (e) {
      alertApiError(e);
    } finally {
      setReceiptPromptBusy(false);
    }
  }

  async function handlePaymentRowReceiptUpload(row: PaymentRecordRow) {
    if (!data?.profile.id || row.status !== "missing_receipt") return;
    setReceiptUploadPromptBusyId(row.id);
    try {
      const res = (await api.requestReceiptUpload(data.profile.id)) as {
        whatsapp?: { wa_me_url?: string };
      };
      const url = res.whatsapp?.wa_me_url;
      if (url) {
        openWhatsAppLink(url);
        setToast(`已開啟 WhatsApp → ${row.student_name || data.profile.full_name}`);
      }
    } catch (e) {
      alertApiError(e);
    } finally {
      setReceiptUploadPromptBusyId(null);
    }
  }

  async function onUploadReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data?.profile.id) return;
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      alertApiError(new Error("請選擇收據圖片或 PDF"));
      return;
    }
    const context =
      receiptInstallmentCtx != null
        ? receiptInstallmentCtx.kind === "course"
          ? `Course：${receiptInstallmentCtx.categoryName}·分期第${receiptInstallmentCtx.installmentNo}期`
          : `分期第${receiptInstallmentCtx.installmentNo}期·${receiptInstallmentCtx.categoryName}`
        : String(form.get("context") ?? "").trim();
    const userNote = String(form.get("note") ?? "").trim();
    setReceiptUploading(true);
    try {
      const sendWhatsapp = form.get("send_whatsapp") === "on";
      const notifyCoach = form.get("notify_coach") === "on";
      const res = (await api.uploadMemberReceiptById(data.profile.id, {
        file,
        amount: String(form.get("amount") ?? "").trim(),
        payment_method: String(form.get("payment_method") ?? "").trim(),
        note: userNote,
        context,
        source: "RENEWAL",
        installment_no: receiptInstallmentCtx?.installmentNo,
        installment_plan_id: receiptInstallmentCtx?.kind === "category" ? receiptInstallmentCtx.installmentPlanId : undefined,
        course_enrollment_id: receiptInstallmentCtx?.kind === "course" ? receiptInstallmentCtx.courseEnrollmentId : undefined,
        send_whatsapp: sendWhatsapp,
        notify_coach: notifyCoach
      })) as {
        whatsapp?: {
          is_installment?: boolean;
          pin_unlocked?: string;
          student?: { wa_me_url?: string; message?: string; template_key?: string };
          coach?: { wa_me_url?: string };
        };
      };
      const studentKey = res.whatsapp?.student?.template_key ?? "";
      const isInstallment =
        res.whatsapp?.is_installment === true || studentKey === "payment_student_installment";
      setReceiptUploadSuccess({
        isInstallment,
        pinUnlocked: res.whatsapp?.pin_unlocked,
        studentMessage: res.whatsapp?.student?.message,
        studentWaUrl: res.whatsapp?.student?.wa_me_url,
        coachWaUrl: notifyCoach ? res.whatsapp?.coach?.wa_me_url : undefined
      });
      setToast(isInstallment ? "收據已上傳（分期）" : "收據已上傳（全數付款）");
      event.currentTarget.reset();
      closeReceiptModal();
      reload();
    } catch (e) {
      alertApiError(e);
    } finally {
      setReceiptUploading(false);
    }
  }

  async function onUploadMedicalClearance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data?.profile.id) return;
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      alertApiError(new Error("請選擇醫生證明 PDF 或圖片"));
      return;
    }
    setMedicalUploading(true);
    try {
      await api.uploadMedicalClearanceById(data.profile.id, file);
      setToast("已上傳醫生證明");
      event.currentTarget.reset();
      reload();
    } catch (e) {
      alertApiError(e);
    } finally {
      setMedicalUploading(false);
    }
  }

  function focusReceiptForInstallment(payload: {
    installmentNo: number;
    categoryName: string;
    installmentPlanId: number;
  }) {
    setTab("現有課程");
    openReceiptModal({ ...payload, kind: "category" });
  }

  /** [F004][S002] Course-period 「（上傳收據）」 — modal derives Course + period from the segment row. */
  function focusReceiptForCoursePeriod(
    courseId: number,
    courseTitle: string,
    installmentNo: number,
    legacyPlanId?: number | null
  ) {
    setTab("現有課程");
    // [F004][S002] Old package proofs attach to the category plan period, not a course segment.
    if (legacyPlanId) {
      setReceiptInstallmentCtx({
        kind: "category",
        installmentNo,
        categoryName: courseTitle,
        installmentPlanId: legacyPlanId
      });
    } else {
      setReceiptInstallmentCtx({
        kind: "course",
        installmentNo,
        categoryName: courseTitle,
        courseEnrollmentId: courseId
      });
    }
    setReceiptUploadSuccess(null);
    setReceiptModalOpen(true);
  }

  async function onDeleteStudent() {
    if (!data?.profile.id) return;
    const name = data.profile.full_name;
    const ok = window.confirm(
      `確定要刪除學生「${name}」？\n\n此為軟刪除：學生會從名單隱藏，相關課程及收費紀錄仍會保留。`
    );
    if (!ok) return;
    setDeleteBusy(true);
    try {
      await api.deleteStudent(data.profile.id);
      router.push("/admin/students");
    } catch (e) {
      alertApiError(e);
    } finally {
      setDeleteBusy(false);
    }
  }

  async function onSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data?.profile.id) return;
    const form = new FormData(event.currentTarget);
    setProfileSaving(true);
    try {
      const res = (await api.updateMemberById(data.profile.id, {
        full_name: String(form.get("full_name") ?? "").trim(),
        phone: String(form.get("phone") ?? "").trim(),
        email: String(form.get("email") ?? "").trim() || null,
        date_of_birth: String(form.get("date_of_birth") ?? "").trim() || null,
        emergency_contact_name: String(form.get("emergency_contact_name") ?? "").trim() || null,
        emergency_contact_phone: String(form.get("emergency_contact_phone") ?? "").trim() || null
      })) as { member?: MemberFull["profile"] };
      if (res.member) {
        setData((current) => (current ? { ...current, profile: res.member as MemberFull["profile"] } : current));
      }
      setToast("已更新學生資料");
      reload();
    } catch (e) {
      alertApiError(e);
    } finally {
      setProfileSaving(false);
    }
  }

  useEffect(() => {
    if (!receiptModalOpen && !receiptUploadSuccess) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (receiptModalOpen) closeReceiptModal();
        else closeReceiptSuccessModal();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [receiptModalOpen, receiptUploadSuccess]);

  const pins = data?.course_checkin_pins ?? [];
  /** [F004][S002] Completion uses this course's credit consumption, never a guessed expiry date. */
  const visiblePins = pins.filter(p => {
    const past = p.deleted || (p.total_lessons != null && (p.lessons_attended ?? 0) >= p.total_lessons);
    return tab === "過往課程記錄" ? past : !past;
  });
  const catEnr = data?.category_enrollments ?? [];
  /** [F004][S002] Classify ledger rows by remaining lessons, using linked course attendance when available. */
  const visibleCategoryEnrollments = catEnr.filter(row => {
    const courses = pins.filter(course => course.legacy_category_enrollment_id === row.id && !course.deleted);
    const remaining = courses.length
      ? courses.reduce((sum, course) => sum + Math.max(0, (course.total_lessons ?? 0) - (course.lessons_attended ?? 0)), 0)
      : Math.max(0, row.remaining_from_paper ?? row.total_lessons - (row.lessons_already_taken ?? 0));
    return tab === "過往課程記錄" ? remaining === 0 : remaining > 0;
  });
  const duoPartnerReadOnly = catEnr.some((row) => row.duo?.read_only === true);
  const duoPrimaryRows = visibleCategoryEnrollments.filter((row) => row.duo?.role === "primary");
  // [F002][S003] Admin enrollment shares the explicit category configuration.
  const showPartnerPhoneField = categories.find((c) => c.id === catId)?.course_ratio === "1:2";
  /** [F002][S003] Block save until companion B has a valid 8-digit HK mobile. */
  const partnerPhoneDigits = partnerPhoneText.replace(/\D/g, "").slice(-8);
  const categorySaveBlockedForPartnerPhone =
    showPartnerPhoneField && partnerPhoneDigits.length !== 8;
  const packages = data?.packages ?? [];
  const packageLessons = packages.reduce((sum, pkg) => sum + (Number(pkg.lessons) || 0), 0);
  const categoryLessons = catEnr.reduce((sum, row) => sum + (Number(row.total_lessons) || 0), 0);
  const scheduledCourseLessons = pins.reduce(
    (sum, pin) => sum + (Number((pin as { total_lessons?: number }).total_lessons) || 0),
    0
  );
  const ledgerBalance = data?.profile.lesson_balance ?? 0;
  /** Lessons consumed after check-in (paid packages − remaining balance). */
  const deductedLessons =
    packageLessons > 0 && categoryLessons === 0 ? Math.max(0, packageLessons - ledgerBalance) : 0;
  /** True over-credit only: remaining > paid packages (possible duplicate top-up). */
  const ledgerOverCredit =
    packageLessons > 0 && categoryLessons === 0 && ledgerBalance > packageLessons;
  const photoSrc = apiAssetUrl(data?.profile.photo_url ?? undefined);
  /** [F001][S004] Refresh a repaired image even when its persisted URL is unchanged. */
  const signatureAsset = apiAssetUrl(data?.profile.signature_image_url ?? undefined);
  const signatureSrc = signatureAsset && signatureRevision
    ? `${signatureAsset}${signatureAsset.includes("?") ? "&" : "?"}signature_updated=${signatureRevision}`
    : signatureAsset;
  const hasPhoto = Boolean(photoSrc && !photoFailed);
  const receiptContexts = [
    ...pins.map((p) => `Course：${p.course_title}`),
    ...catEnr.map((c) => `Category：${c.category_name}`),
    ...packages
      .filter((p) => p.category_name || p.name)
      .map((p) => (p.category_name ? `Category：${p.category_name}` : `Package：${p.name}`))
  ];
  const uniqueReceiptContexts = [...new Set(receiptContexts)];

  return (
    <BackendShell title="學生詳情">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="rounded-xl border border-ink/15 bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-semibold text-ink">{data?.profile.full_name ?? `#${studentId}`}</h2>
              <p className="mt-1 text-sm text-ink/65">
                {data?.profile.hkid ?? "—"} · {data?.profile.phone}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* [F001][S004] Health questionnaire opens only on explicit request. */}
              <button type="button" aria-expanded={showParq} onClick={() => { setTab("資料"); setShowParq(!showParq); }} className="min-h-11">{showParq ? "收起 PAR-Q" : "查看 PAR-Q"}</button>
              {data?.profile.is_active && (
                <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-sm text-emerald-800">活躍</span>
              )}
              <WhatsAppButton
                label={receiptPromptBusy ? "產生中…" : "WhatsApp 請上傳收據"}
                disabled={receiptPromptBusy || !data?.profile.phone}
                onClick={() => void promptReceiptUploadViaWhatsApp(pins[0]?.course_id)}
              />
              <button
                type="button"
                onClick={focusReceiptUploadSection}
                className="rounded-lg border border-ink/20 bg-surface px-4 py-2 text-sm font-medium text-ink shadow-sm hover:bg-canvas"
              >
                上傳收據
              </button>
              {/* [F002][S001] Deprecated direct trial grant; all purchases now start at unified payment. */}
              <Link
                href={`/regCourse?type=renewal&student=${encodeURIComponent(String(data?.profile.phone ?? ""))}`}
                className="btn-primary inline-flex min-h-11 items-center rounded-lg border px-4 py-2 text-sm font-semibold"
              >
                報課 / 買堂
              </Link>
              <button
                type="button"
                disabled={!data?.profile.id || deleteBusy}
                onClick={() => void onDeleteStudent()}
                className="rounded-lg border border-rose-300/80 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-900 shadow-sm hover:bg-rose-100 disabled:opacity-50"
              >
                {deleteBusy ? "刪除中…" : "刪除學生"}
              </button>
            </div>
          </div>
          {toast && <p className="mt-3 rounded-lg border border-ink/10 bg-canvas px-3 py-2 text-sm text-ink/85">{toast}</p>}
          {confirmedPin ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              <span>
                {confirmedPin.label} 已確認付款 — 課堂 PIN：
                <span className="font-mono font-semibold tracking-wide">{confirmedPin.pin}</span>
              </span>
              <button type="button" className="text-xs underline" onClick={() => setConfirmedPin(null)}>
                關閉
              </button>
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {tabs.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`rounded-lg px-4 py-2 text-sm ${
                tab === item ? "bg-primary/90 text-black" : "border border-ink/15 bg-surface text-ink/85"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
        <section className="rounded-xl border border-ink/15 bg-surface p-5 text-ink">
          {tab === "資料" && data && (
            <div className="grid gap-5 md:grid-cols-[minmax(200px,1fr)_2fr]">
              {/* [F003][S005] Lead with the existing actual balance; never infer credits from booked counts. */}
              <div className="rounded-2xl border border-ink/15 bg-surface p-6">
                <h3 className="text-lg font-semibold">堂數</h3>
                <p className="mt-4 text-4xl font-semibold tabular-nums">{ledgerBalance}</p>
                <p className="mt-2 text-sm text-ink/60">可扣堂餘額</p>
              <div
                className={`aspect-square overflow-hidden rounded-xl border border-ink/10 bg-canvas${
                  hasPhoto ? " mt-5" : " hidden"
                }`}
              >
                {hasPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoSrc}
                    alt={data.profile.full_name}
                    className="h-full w-full object-cover"
                    onError={() => {
                      console.warn("[F007][S004] Student photo failed to load", { photoSrc, profile: data.profile.id });
                      setPhotoFailed(true);
                    }}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center px-4 text-center text-sm text-ink/45">
                    {photoFailed ? "Photo failed to load" : "No photo"}
                  </div>
                )}
              </div>
              </div>
              <dl className="grid gap-5 rounded-2xl border border-ink/15 bg-surface p-6 sm:grid-cols-2">
                <div className="sm:col-span-2"><h3 className="text-lg font-semibold">個人資料</h3></div>
                <div><dt className="text-xs text-ink/50">姓名</dt><dd>{data.profile.full_name}</dd></div>
                <div><dt className="text-xs text-ink/50">手機</dt><dd>{data.profile.phone}</dd></div>
                <div>
                  <dt className="text-xs text-ink/50">Email</dt>
                  <dd>{data.profile.email ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink/50">出生日期</dt>
                  <dd>{data.profile.date_of_birth ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink/50">曾用電話</dt>
                  <dd>{data.profile.used_mobile_number ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink/50">簽到</dt>
                  <dd className="text-sm text-ink/80">
                    {pins.length > 0
                      ? "使用「現有課程」內每個課程嘅課堂 PIN 簽到。"
                      : "報讀開課後會獲派課堂 PIN；見「現有課程」。"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink/50">Emergency</dt>
                  <dd>
                    {data.profile.emergency_contact_name ?? "—"} · {data.profile.emergency_contact_phone ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink/50">剩餘堂數</dt>
                  <dd>{ledgerBalance} 堂</dd>
                </div>
              </dl>
              {/* [F007][S004] Keep profile reading separate from editing on the first screen. */}
              <div className="md:col-span-2"><button type="button" aria-expanded={editingProfile} onClick={() => setEditingProfile(!editingProfile)}>{editingProfile ? "取消編輯" : "編輯資料"}</button></div>
              {editingProfile && <form
                key={`profile-${data.profile.id}-${data.profile.phone}`}
                onSubmit={(event) => void onSaveProfile(event)}
                className="space-y-3 rounded-xl border border-ink/10 bg-canvas p-4 md:col-span-2"
              >
                <div>
                  <h3 className="text-sm font-semibold text-ink">編輯學生資料</h3>
                  <p className="mt-1 text-xs text-ink/55">
                    改電話時，舊號會保存到曾用電話，用作追蹤。
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs text-ink/55">
                    姓名
                    <input name="full_name" required defaultValue={data.profile.full_name} className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink" />
                  </label>
                  <label className="block text-xs text-ink/55">
                    手機號碼
                    <input name="phone" required inputMode="numeric" defaultValue={data.profile.phone} className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink" />
                  </label>
                  <label className="block text-xs text-ink/55">
                    出生日期
                    <input name="date_of_birth" type="date" defaultValue={data.profile.date_of_birth ?? ""} className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink" />
                  </label>
                  <label className="block text-xs text-ink/55">
                    Email
                    <input name="email" type="email" defaultValue={data.profile.email ?? ""} className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink" />
                  </label>
                  <label className="block text-xs text-ink/55">
                    緊急聯絡人
                    <input name="emergency_contact_name" defaultValue={data.profile.emergency_contact_name ?? ""} className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink" />
                  </label>
                  <label className="block text-xs text-ink/55">
                    緊急聯絡電話
                    <input name="emergency_contact_phone" inputMode="numeric" defaultValue={data.profile.emergency_contact_phone ?? ""} className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink" />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="rounded-lg bg-primary/90 px-4 py-2 text-sm font-medium text-black disabled:opacity-50"
                >
                  {profileSaving ? "儲存中…" : "儲存學生資料"}
                </button>
              </form>}
              <details className="space-y-3 rounded-xl border border-ink/10 bg-canvas p-4 md:col-span-2">
                <summary className="cursor-pointer font-semibold">查看簽名</summary>
                <div>
                  <h3 className="text-sm font-semibold text-ink">簽名圖</h3>
                  <p className="mt-1 text-xs text-ink/55">入職／登記流程 Step 3 數碼簽名（canvas PNG）。</p>
                </div>
                <div className="overflow-hidden rounded-xl border border-ink/10 bg-white">
                  {signatureSrc && !signatureFailed ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={signatureSrc}
                      alt={`${data.profile.full_name} 簽名`}
                      className="mx-auto max-h-48 w-full object-contain p-4"
                      onError={() => {
                        console.warn("[F001][S004] Signature image failed to load", {
                          signatureSrc,
                          profile: data.profile.id
                        });
                        setSignatureFailed(true);
                      }}
                    />
                  ) : (
                    <div className={signatureSaving ? "pointer-events-none opacity-60" : ""}>
                      {/* [F001][S004] An absent or broken image opens a blank signing surface. */}
                      <SignaturePad ref={signaturePadRef} onChange={setSignatureDraft} height={192} />
                    </div>
                  )}
                </div>
                {!signatureSrc || signatureFailed ? (
                  <div className="space-y-2">
                    <p className="text-xs text-ink/60">
                      {signatureFailed ? "原簽名圖片未能載入。" : "尚未上傳簽名。"}
                      請學員本人用手指或滑鼠喺上方空白位置簽名，再按「提交」儲存。
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!signatureDraft || signatureSaving}
                        onClick={() => {
                          // [F001][S004] Clear only the local draft, never delete a saved signature.
                          signaturePadRef.current?.clear();
                          setSignatureError("");
                        }}
                        className="rounded-lg border border-ink/20 px-4 py-2 text-sm disabled:opacity-50"
                      >
                        清除
                      </button>
                      <button
                        type="button"
                        disabled={!signatureDraft || signatureSaving}
                        onClick={() => void submitSignature()}
                        className="rounded-lg bg-primary px-4 py-2 text-sm text-white disabled:opacity-50"
                      >
                        {signatureSaving ? "提交中…" : "提交"}
                      </button>
                    </div>
                    {signatureError ? <p role="alert" className="text-sm text-red-600">{signatureError}</p> : null}
                  </div>
                ) : null}
                {signatureSrc && !signatureFailed ? (
                  <a
                    href={signatureSrc}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs font-medium text-primary underline"
                  >
                    開啟原圖
                  </a>
                ) : null}
              </details>
              {showParq && <div className="space-y-3 rounded-xl border border-ink/10 bg-canvas p-4 md:col-span-2">
                <div>
                  <h3 className="text-sm font-semibold text-ink">PAR-Q ／ 醫生證明</h3>
                  <p className="mt-1 text-xs text-ink/55">
                    登記問卷與醫生證明狀態。PAR-Q 有任何「是」而未有檔案時為<strong className="text-amber-900">候補</strong>。
                  </p>
                </div>
                <p className="text-sm text-ink">
                  狀態：
                  <span
                    className={
                      (data.health?.medical_clearance_status ?? data.profile.medical_clearance_status) === "pending"
                        ? "ml-1 font-medium text-amber-800"
                        : "ml-1 font-medium text-ink"
                    }
                  >
                    {medicalStatusLabel(data.health?.medical_clearance_status ?? data.profile.medical_clearance_status)}
                  </span>
                </p>
                {data.health?.parq && Object.keys(data.health.parq).length > 0 ? (
                  <ul className="space-y-1 text-sm text-ink/85">
                    {Object.entries(data.health.parq).map(([key, yes]) => (
                      <li key={key} className="flex gap-2">
                        <span className={yes ? "font-medium text-amber-900" : "text-ink/55"}>{yes ? "是" : "否"}</span>
                        <span>{PARQ_LABELS[key] ?? key}</span>
                      </li>
                    ))}
                  </ul>
                ) : data.profile.parq_any_yes ? (
                  <p className="text-sm text-ink/70">PAR-Q 有「是」答案（詳細問卷未載入）。</p>
                ) : (
                  <p className="text-sm text-ink/55">PAR-Q 全部「否」— 毋須醫生證明。</p>
                )}
                {data.health?.medical_clearance_url ? (
                  <ReceiptThumb
                    fileUrl={apiAssetUrl(data.health.medical_clearance_url) ?? data.health.medical_clearance_url}
                    label="醫生證明"
                  />
                ) : null}
                {(data.health?.medical_clearance_status ?? data.profile.medical_clearance_status) === "pending" ||
                ((data.health?.parq_any_yes ?? data.profile.parq_any_yes) &&
                  (data.health?.medical_clearance_status ?? data.profile.medical_clearance_status) !== "received") ? (
                  <form onSubmit={(event) => void onUploadMedicalClearance(event)} className="space-y-3 border-t border-ink/10 pt-3">
                    <label className="block text-xs text-ink/55">
                      上傳醫生證明（PDF／圖片，≤3MB）
                      <input
                        name="file"
                        type="file"
                        accept="image/*,.pdf,application/pdf"
                        required
                        className="mt-1 block w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={medicalUploading}
                      className="rounded-lg bg-primary/90 px-4 py-2 text-sm font-medium text-black disabled:opacity-50"
                    >
                      {medicalUploading ? "上傳中…" : "上傳並標記為已收到"}
                    </button>
                  </form>
                ) : null}
              </div>}
            </div>
          )}
          {(tab === "現有課程" || tab === "過往課程記錄") && data && (
            <div className="space-y-8">
              {tab === "現有課程" && <details className="rounded-xl border border-ink/10 p-4">
                <summary className="cursor-pointer text-sm font-semibold">堂數總覽</summary>
              <div className="rounded-xl border border-ink/10 bg-canvas p-4">
                <h3 className="text-sm font-semibold text-ink">堂數總覽</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-ink/10 bg-surface p-3">
                    <p className="text-xs text-ink/55">已付款套餐</p>
                    <p className="mt-1 text-2xl font-semibold text-ink">{packageLessons}</p>
                  </div>
                  <div className="rounded-lg border border-ink/10 bg-surface p-3">
                    <p className="text-xs text-ink/55">已開課程（時間表）</p>
                    <p className="mt-1 text-2xl font-semibold text-ink">
                      {pins.length === 0 ? "—" : scheduledCourseLessons}
                    </p>
                  </div>
                  <div className="rounded-lg border border-ink/10 bg-surface p-3">
                    <p className="text-xs text-ink/55">可扣堂餘額</p>
                    <p className="mt-1 text-2xl font-semibold text-primary">{ledgerBalance}</p>
                  </div>
                  {packageLessons > 0 && categoryLessons === 0 ? (
                    <div className="rounded-lg border border-ink/10 bg-surface p-3 sm:col-span-3 sm:max-w-xs">
                      <p className="text-xs text-ink/55">已扣堂（簽到）</p>
                      <p className="mt-1 text-2xl font-semibold text-ink">{deductedLessons}</p>
                    </div>
                  ) : null}
                </div>
                {categoryLessons > 0 ? (
                  <p className="mt-2 text-xs text-ink/55">種類報讀帳面：{categoryLessons} 堂（與套餐分開計）</p>
                ) : null}
                {ledgerOverCredit ? (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    餘額（{ledgerBalance}）高過已付款套餐（{packageLessons}）— 可能重複入帳。請 Admin 用 ledger 修正。
                  </p>
                ) : deductedLessons > 0 ? (
                  <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    已扣堂 {deductedLessons} 堂（套餐 {packageLessons} − 餘額 {ledgerBalance}）。簽到後餘額會遞減，屬正常。
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-ink/55">
                    報課流程：先記錄付款，再開課派 PIN；簽到扣堂後「可扣堂餘額」會減少，「已扣堂」會增加。
                  </p>
                )}
              </div>
              </details>}

              {tab === "過往課程記錄" && <details className="rounded-xl border border-ink/10 p-4">
                <summary className="cursor-pointer text-sm font-semibold">報課／續會登記紀錄</summary>
              <div className="mt-3">
                <h3 className="mb-3 text-sm font-semibold text-ink">Package／續會紀錄</h3>
                {packages.length === 0 ? (
                  <p className="text-sm text-ink/55">暫無續會／套餐登記紀錄。</p>
                ) : (
                  <ul className="space-y-3">
                    {packages.map((pkg) => (
                      <li
                        key={pkg.id}
                        className="rounded-xl border border-ink/10 bg-canvas px-4 py-3 shadow-sm ring-1 ring-ink/[0.04]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h4 className="font-semibold text-ink">{pkg.name}</h4>
                            <p className="mt-1 text-xs text-ink/60">
                              堂數 {pkg.lessons} · 教練 {pkg.coach ?? "—"} · {pkg.payment_method ?? "—"}
                            </p>
                            {pkg.category_name ? (
                              <p className="mt-1 text-xs font-medium text-ink/75">種類 {pkg.category_name}</p>
                            ) : null}
                            <p className="mt-1 text-xs text-ink/50">
                              {pkg.renewal_date ? `續會日 ${pkg.renewal_date} · ` : ""}
                              建立 {fmtDateTime(pkg.created_at)}
                            </p>
                          </div>
                          <div className="text-right">
                            <div className="text-lg font-semibold tabular-nums text-ink">
                              {pkg.amount != null ? `HKD ${pkg.amount}` : "—"}
                            </div>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              </details>}

              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">{tab === "現有課程" ? "現有課程" : "已完成／已移除課程"}</h3>
                  {tab === "過往課程記錄" && <label className="inline-flex items-center gap-1.5 text-xs text-ink/60" title="已移除嘅 package 仍可查看 PIN 及付款紀錄">
                    <input
                      type="checkbox"
                      className="rounded border-ink/20"
                      checked={showDeletedPackages}
                      onChange={(event) => setShowDeletedPackages(event.target.checked)}
                    />
                    顯示已移除課程（Visible  Removed Courses）
                  </label>}
                </div>
                {visiblePins.length === 0 ? (
                  <p className="text-sm text-ink/55">
                    {tab === "現有課程" ? "暫無現有課程。" : "暫無過往課程。"}
                  </p>
                ) : (
                  <ul className="grid gap-3 lg:grid-cols-2">
                    {visiblePins.map((p) => (
                      <li
                        key={`${p.course_id}-${p.checkin_pin}`}
                        className={`rounded-lg border px-4 py-3 text-sm ${
                          p.deleted
                            ? "border-dashed border-ink/25 bg-ink/[0.03] text-ink/60"
                            : "border-ink/10 bg-canvas"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2 text-base font-semibold text-ink">
                          <button type="button" className="text-left underline decoration-primary/40 underline-offset-4"
                            aria-expanded={expandedCourseId === p.course_id}
                            onClick={() => setExpandedCourseId(current => current === p.course_id ? null : p.course_id)}>
                            {p.course_title} · 查看逐堂記錄
                          </button>
                          {p.deleted ? (
                            <span className="rounded-full border border-ink/20 bg-ink/5 px-2 py-0.5 text-[11px] font-medium text-ink/60">
                              已移除 · 只讀
                            </span>
                          ) : null}
                        </div>
                        {/* [F004][S002] Identify this student package by its persisted course record, never its PIN. */}
                        <p className="mt-1 text-sm font-medium text-black">套餐編號 #{p.course_id}</p>
                        {expandedCourseId === p.course_id && <CourseLessonHistory studentId={data.profile.id}
                          courseId={p.course_id} total={Number(p.total_lessons) || 0} prior={p.legacy_prior_lessons ?? 0} onUpdated={reload} />}
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink/65">
                          {isAdmin && !p.deleted ? (
                            <>
                              <label className="inline-flex flex-wrap items-center gap-1.5">
                                <span className="text-ink/50">分店</span>
                                <select
                                  value={transferBranchPick[p.course_id] ?? p.branch_id ?? ""}
                                  onChange={(e) =>
                                    setTransferBranchPick((prev) => ({
                                      ...prev,
                                      [p.course_id]: e.target.value ? Number(e.target.value) : ""
                                    }))
                                  }
                                  className="!w-auto min-w-[9rem] rounded-lg border border-ink/15 bg-surface px-2 py-1 text-xs text-ink"
                                  aria-label={`${p.course_title} 分店`}
                                >
                                  <option value="">選擇分店</option>
                                  {branches.map((b) => (
                                    <option key={b.id} value={b.id}>
                                      {b.name}
                                      {b.code ? ` (${b.code})` : ""}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <button
                                type="button"
                                disabled={transferBranchBusy === p.course_id}
                                onClick={() => void onTransferBranch(p.course_id)}
                                className="rounded-md border border-ink/15 bg-surface px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-canvas disabled:opacity-50"
                              >
                                {transferBranchBusy === p.course_id ? "…" : "更新分店"}
                              </button>
                            </>
                          ) : (
                            <span>{p.branch_name}</span>
                          )}
                          <span>· 教練 {p.coach_name ?? "—"}</span>
                        </div>
                        {/* [F004][S002] Per-course progress: concurrent packages keep separate 已上／剩. */}
                        <div className="mt-1 text-sm font-medium text-ink/80">
                          已上 {(p.lessons_attended ?? 0) + (p.legacy_prior_lessons ?? 0)} 堂
                          {p.total_lessons != null
                            ? `，剩 ${Math.max(0, (Number(p.total_lessons) || 0) - (p.lessons_attended ?? 0))} 堂`
                            : ""}
                        </div>
                        <div className="mt-1 text-xs text-ink/55">
                          首課（基準）{p.scheduled_start ? fmtDateTime(p.scheduled_start) : "—"}
                          {p.series_end_date ? ` · 預計最後一堂 ${p.series_end_date}` : ""}
                        </div>
                        <div className="mt-2 font-mono text-base font-semibold tracking-wide text-ink">
                          課堂 PIN：{p.checkin_pin}
                        </div>
                        {/* [F003][S002] Persisted course confirmation remains accessible after closing checkout. */}
                        <ul className="mt-2 space-y-2">
                          {(p.installment_segments?.length ? p.installment_segments : ([{ installment_no: 1, pin: p.checkin_pin, paid: false }] as InstallmentSegmentPinDto[])).map((segment) => {
                            const isRealSegment = (p.installment_segments?.length ?? 0) > 0;
                            const isLegacyPackage = Boolean(p.legacy_installment_plan_id || p.legacy_category_enrollment_id);
                            const noUpload = (p.no_upload_installment_nos ?? []).includes(segment.installment_no);
                            /**
                             * [F004][S002]
                             * Feature: Admin Reports & Financials
                             * Step: 「唔需要上傳文件」 tick on unpaid course periods
                             * Logic: Admin may tick any unpaid period (new or old package) —
                             * do not gate on lessons attended; cash can clear before that block starts.
                             */
                            const tickable = !segment.paid;
                            /** [F004][S002] Confirm only with uploaded proof or 「唔需要上傳文件」 tick. */
                            const canConfirm = noUpload || segment.has_pending_payment === true;
                            const showNoUploadCheckbox = !segment.paid && (isRealSegment || isLegacyPackage || segment.installment_no === 1);
                            return (
                              <li key={segment.installment_no} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                <span>
                                  第 {segment.installment_no} 期 PIN：{segment.pin || "待確認付款後發出"} ·{" "}
                                  {segment.paid
                                    ? "已確認付款"
                                    : noUpload
                                      ? "唔需要上傳文件 · 待 Admin 確認付款"
                                      : segment.installment_no === 1
                                        ? "付款待確認（首期可先上堂）"
                                        : "付款待確認"}
                                </span>
                                {isAdmin && !p.deleted && !segment.paid ? (
                                  <>
                                    {showNoUploadCheckbox ? (
                                      <label
                                        className="flex items-center gap-1 text-ink/70"
                                        title="剔咗之後，Admin 確認付款唔使再上傳收據；確認後發 WhatsApp 俾學生（含 PIN）及教練（不含 PIN）"
                                      >
                                        <input
                                          type="checkbox"
                                          className="rounded border-ink/20"
                                          checked={noUpload}
                                          disabled={!tickable || noUploadBusy !== null}
                                          onChange={(event) => void toggleCourseNoUpload(p.course_id, segment.installment_no, event.target.checked)}
                                        />
                                        唔需要上傳文件
                                      </label>
                                    ) : null}
                                    <button
                                      type="button"
                                      className="text-primary underline decoration-primary/40 underline-offset-2 hover:opacity-90"
                                      onClick={() =>
                                        focusReceiptForCoursePeriod(
                                          p.course_id,
                                          p.course_title,
                                          segment.installment_no,
                                          p.legacy_installment_plan_id
                                        )
                                      }
                                    >
                                      （上傳收據）
                                    </button>
                                    <button
                                      type="button"
                                      disabled={paymentConfirmBusy !== null || !canConfirm}
                                      title={
                                        canConfirm
                                          ? undefined
                                          : "請先上傳收據，或剔「唔需要上傳文件」"
                                      }
                                      onClick={() => {
                                        const hkd = Number(segment.amount_hkd);
                                        if (
                                          p.legacy_installment_plan_id &&
                                          !(hkd > 0) &&
                                          noUpload
                                        ) {
                                          window.alert(
                                            "舊 package 請先在下方「種類報讀紀錄」輸入金額，或於課程卡分期已有金額後再確認。"
                                          );
                                          return;
                                        }
                                        void confirmCoursePayment(
                                          p.course_id,
                                          p.course_title,
                                          segment.installment_no,
                                          p.legacy_installment_plan_id,
                                          hkd > 0 ? hkd : undefined
                                        );
                                      }}
                                    >
                                      {paymentConfirmBusy === `${p.course_id}:${segment.installment_no}` ? "確認中…" : "Admin 確認付款"}
                                    </button>
                                  </>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                        {isAdmin && !p.deleted ? (
                          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-ink/10 pt-3">
                            <label className="text-xs text-ink/55">
                              轉教練（Admin）
                              <select
                                value={transferCoachPick[p.course_id] ?? p.coach_id ?? ""}
                                onChange={(e) =>
                                  setTransferCoachPick((prev) => ({
                                    ...prev,
                                    [p.course_id]: e.target.value ? Number(e.target.value) : ""
                                  }))
                                }
                                className="mt-1 block rounded-lg border border-ink/15 bg-surface px-2 py-1.5 text-sm"
                              >
                                <option value="">選擇教練</option>
                                {coaches.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.full_name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <button
                              type="button"
                              disabled={transferBusy === p.course_id}
                              onClick={() => void onTransferCoach(p.course_id)}
                              className="rounded-lg bg-primary/90 px-3 py-1.5 text-xs font-semibold text-black disabled:opacity-50"
                            >
                              {transferBusy === p.course_id ? "…" : "確認轉教練"}
                            </button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {tab === "現有課程" && isMaster && <details className="rounded-xl border border-primary/35 bg-primary/5 p-4">
                <summary className="cursor-pointer text-sm font-semibold">新增／調整舊課程</summary>
              <div className="mt-3">
                <h3 className="mb-3 text-sm font-semibold text-ink">從課程種類入帳堂數（Admin）</h3>
                <p className="mb-3 text-xs text-ink/60">
                  選擇種類及總堂數；如該種類已存在會調整堂數差額。會建立分期計劃（期數可自由填寫，不可多於總堂數）。
                  匯入舊 package 時，請填「以上堂數」，系統會從餘堂扣減。
                </p>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
                  <label className="block text-xs text-ink/55">
                    課程種類
                    <select
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-2 py-2 text-sm text-ink"
                      value={catId === "" ? "" : String(catId)}
                      onChange={(e) => setCatId(e.target.value ? Number(e.target.value) : "")}
                    >
                      <option value="">—</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs text-ink/55">
                    負責教練
                    <select
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-2 py-2 text-sm text-ink"
                      value={categoryCoachId === "" ? "" : String(categoryCoachId)}
                      onChange={(e) =>
                        setCategoryCoachId(e.target.value ? Number(e.target.value) : "")
                      }
                      disabled={categoryCoachOptions.length === 0}
                    >
                      <option value="">—</option>
                      {categoryCoachOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name}
                          {c.branch_name ? ` · ${c.branch_name}` : ""}
                        </option>
                      ))}
                    </select>
                    <span className="mt-1 block text-[11px] text-ink/45">
                      預設跟登記教練；PIN／WhatsApp 用此教練。
                    </span>
                  </label>
                  <label className="block text-xs text-ink/55">
                    總堂數
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder="例如 30"
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-2 py-2 text-sm"
                      value={lessonsText}
                      onChange={(e) => {
                        const next = e.target.value.replace(/\D/g, "").slice(0, 3);
                        setLessonsText(next);
                        const nextLessons = Number(next);
                        if (Number.isInteger(nextLessons) && nextLessons >= 1) {
                          setPriorLessonsText((p) => {
                            const prior = Number(p || "0");
                            return prior > nextLessons ? String(nextLessons) : p;
                          });
                        }
                      }}
                    />
                  </label>
                  <label className="block text-xs text-ink/55">
                    堂數（已上）
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder="0"
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-2 py-2 text-sm"
                      value={priorLessonsText}
                      onChange={(e) =>
                        setPriorLessonsText(e.target.value.replace(/\D/g, "").slice(0, 3))
                      }
                    />
                    <span className="mt-1 block text-[11px] text-ink/45">
                      剩餘 = 總堂數 − 以上堂數
                    </span>
                  </label>
                  {showPartnerPhoneField ? (
                    <label className="block text-xs text-ink/55 md:col-span-2">
                      同伴電話（學生 B）· 必填
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder="8 位手機"
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-2 py-2 text-sm"
                        value={partnerPhoneText}
                        onChange={(e) =>
                          setPartnerPhoneText(e.target.value.replace(/\D/g, "").slice(0, 11))
                        }
                      />
                      <span className="mt-1 block text-[11px] text-ink/45">
                        收款及分期只記在主學生（本頁學生）；B 會見唯讀鏡像。
                      </span>
                    </label>
                  ) : null}
                  <label className="block text-xs text-ink/55">
                    分期數（可自由填寫）
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder="例如 7"
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-2 py-2 text-sm"
                      value={installmentsText}
                      onChange={(e) => setInstallmentsText(e.target.value.replace(/\D/g, ""))}
                    />
                    <span className="mt-1 block text-[11px] text-ink/45">
                      不可多於總堂數；儲存後逐期出現「上傳收據」（最多分12期）
                    </span>
                  </label>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={
                        saving || categorySaveBlockedForPartnerPhone || categoryCoachId === ""
                      }
                      onClick={() => void onSaveCategoryEnrollment()}
                      className="w-full rounded-lg bg-primary/90 py-2 text-sm font-medium text-black disabled:opacity-50"
                    >
                      {saving ? "…" : "儲存"}
                    </button>
                  </div>
                </div>
              </div>
              </details>}

              {visibleCategoryEnrollments.length > 0 && <details className="rounded-xl border border-ink/10 p-4">
                <summary className="cursor-pointer text-sm font-semibold">課程帳面及分期管理</summary>
              <div className="mt-3">
                <h3 className="mb-3 text-sm font-semibold text-ink">種類報讀紀錄（帳面）· 分期</h3>
                {duoPrimaryRows.length > 0 ? (
                  <div className="mb-3 flex flex-wrap gap-2">
                    {duoPrimaryRows.map((row) => (
                      <button
                        key={`duo-jump-${row.id}`}
                        type="button"
                        className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-black"
                        onClick={() =>
                          document
                            .getElementById(`category-enrollment-${row.id}`)
                            ?.scrollIntoView({ behavior: "smooth", block: "start" })
                        }
                      >
                        開啟 1 對 2 package · {row.category_name}
                      </button>
                    ))}
                  </div>
                ) : null}
                {duoPartnerReadOnly ? (
                  <p className="mb-3 text-xs text-amber-900/80">
                    此學生為 1 對 2 同伴：下方 package 唯讀；請到主學生頁面確認付款或改金額。
                  </p>
                ) : null}
                {catEnr.length === 0 ? (
                  <p className="text-sm text-ink/55">暫無</p>
                ) : (
                  <ul className="space-y-4">
                    {visibleCategoryEnrollments.map((c) => (
                      <CategoryEnrollmentCard
                        key={c.duo_mirrored ? `mirror-${c.id}` : String(c.id)}
                        row={c}
                        canConfirm={isAdmin && !c.duo?.read_only}
                        paymentConfirmBusy={paymentConfirmBusy}
                        onReceiptForInstallment={focusReceiptForInstallment}
                        onToggleNoDocument={toggleCategoryNoDocument}
                        onConfirmPayment={confirmCategoryPayment}
                        onUnconfirmPayment={unconfirmCategoryPayment}
                        onSetAmount={setCategoryInstallmentAmount}
                        noUploadBusy={noUploadBusy}
                      />
                    ))}
                  </ul>
                )}
              </div>
              </details>}

              <details className="rounded-xl border border-ink/10 p-4">
                <summary className="cursor-pointer text-sm font-semibold">收據／上傳憑證</summary>
              <div className="mt-3">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">收據／上傳憑證</h3>
                    <p className="mt-1 text-xs text-ink/55">上傳付款收據或補回分期憑證；詳細付款紀錄見「付款紀錄」分頁。</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openReceiptModal(receiptInstallmentCtx ?? undefined)}
                    className="rounded-lg bg-primary/90 px-4 py-2 text-sm font-medium text-black shadow-sm hover:bg-primary"
                  >
                    上傳收據
                  </button>
                </div>
                {receiptInstallmentCtx ? (
                  <p className="mb-3 text-xs text-ink/55">
                    待補：{receiptInstallmentCtx.kind === "course" ? "Course" : "種類"} · 第 {receiptInstallmentCtx.installmentNo} 期（{receiptInstallmentCtx.categoryName}）
                    <button
                      type="button"
                      className="ml-2 underline decoration-ink/30"
                      onClick={() => setReceiptInstallmentCtx(null)}
                    >
                      清除分期對應
                    </button>
                  </p>
                ) : null}
                {(data.receipts ?? []).length === 0 ? (
                  <p className="text-sm text-ink/55">暫無收據檔案。</p>
                ) : (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {(data.receipts ?? []).map((r) => {
                      const abs = apiAssetUrl(r.file_url ?? undefined) ?? "#";
                      return (
                        <li key={r.id} className="rounded-lg border border-ink/10 bg-canvas p-3 text-sm">
                          <div className="font-medium text-ink">
                            {r.source} · {r.payment_method ?? "付款方式未填"}
                          </div>
                          <div className="mt-1 text-xs text-ink/55">
                            {r.amount != null ? `HKD ${r.amount}` : "金額 —"} · {fmtDateTime(r.created_at)}
                          </div>
                          {r.note ? <p className="mt-1 text-xs text-ink/60">{r.note}</p> : null}
                          <ReceiptThumb fileUrl={abs} label={`receipt-${r.id}`} />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              </details>
            </div>
          )}
          {tab === "付款紀錄" && data && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-ink">付款紀錄 Payment Record</h3>
                <p className="mt-1 text-xs text-ink/55">續會／報 Course、獨立收據、種類分期 — 含缺收據狀態。</p>
                {duoPartnerReadOnly ? (
                  <p className="mt-2 text-xs text-amber-900/85">
                    1 對 2 同伴唯讀：資料鏡像自主學生 package，不可在此確認付款或上傳收據。
                  </p>
                ) : null}
              </div>
              <PaymentRecordsTable
                rows={data.payment_records ?? []}
                onRequestReceiptUpload={handlePaymentRowReceiptUpload}
                onReceiptUploaded={reload}
                onPaymentConfirmed={reload}
                canConfirmPayment={isAdmin && !duoPartnerReadOnly}
                receiptUploadBusyId={receiptUploadPromptBusyId}
              />
            </div>
          )}
          {tab === "活動紀錄" && data && (
            <div className="space-y-2">
              {(data.activity_log ?? []).length === 0 ? (
                <p className="text-sm text-ink/55">暫無記錄</p>
              ) : (
                <ul className="divide-y divide-ink/10 rounded-xl border border-ink/10 bg-canvas">
                  {(data.activity_log ?? []).map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                      <span className="font-medium text-ink">{a.type === "checkin" ? "學生簽到（Check-in）" : a.type === "manual_attendance" ? "Master 補登堂數" : activityTypeLabel(a.type)}
                        {a.course_title && <span className="mt-1 block text-xs font-normal text-ink/65">{a.course_title}{a.session_date ? ` · 上課日期 ${a.session_date}` : ""}</span>}
                      </span>
                      <time className="text-xs text-ink/55">{fmtDateTime(a.created_at)}</time>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      {receiptModalOpen ? (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/40 px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-upload-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeReceiptModal();
          }}
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-ink/15 bg-surface p-5 text-ink shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="receipt-upload-title" className="text-lg font-semibold text-ink">
                  收據／上傳憑證
                  {receiptInstallmentCtx
                    ? ` — 第 ${receiptInstallmentCtx.installmentNo} 期（${receiptInstallmentCtx.categoryName}）`
                    : ""}
                </h2>
                {receiptInstallmentCtx ? (
                  <p className="mt-1 text-xs text-ink/55">
                    上傳後系統會於備註自動加上「分期第{receiptInstallmentCtx.installmentNo}期」標籤。
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={closeReceiptModal}
                className="rounded-lg border border-ink/15 px-2 py-1 text-sm text-ink/70 hover:bg-canvas"
                aria-label="關閉"
              >
                ✕
              </button>
            </div>
            <form onSubmit={(event) => void onUploadReceipt(event)} className="grid gap-3 text-sm">
              <label className="block text-xs text-ink/55">
                上傳收據（圖片／PDF）
                <input
                  name="file"
                  type="file"
                  accept="image/*,.pdf,application/pdf"
                  required
                  className="mt-1 block w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs text-ink/55">
                  金額（選填）
                  <input
                    name="amount"
                    inputMode="decimal"
                    placeholder="例如 7932"
                    className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink"
                  />
                </label>
                <label className="block text-xs text-ink/55">
                  付款方式（選填）
                  <input
                    name="payment_method"
                    placeholder="cash / fps / card"
                    className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink"
                  />
                </label>
              </div>
              <label className="flex items-start gap-2 text-xs text-ink/70">
                <input type="checkbox" name="send_whatsapp" className="mt-0.5" />
                <span>上傳後即發 WhatsApp（預設關閉；正常請用「Admin 確認付款」只發一次）</span>
              </label>
              <label className="flex items-start gap-2 text-xs text-ink/70">
                <input type="checkbox" name="notify_coach" className="mt-0.5" />
                <span>同時通知教練（僅上項開啟時）</span>
              </label>
              <label className="block text-xs text-ink/55">
                備註（選填）
                <input
                  name="note"
                  placeholder="例如：補回第一期收據"
                  className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink"
                />
              </label>
              <label className="block text-xs text-ink/55">
                對應 Course / Category 備註（選填）
                <select
                  name="context"
                  disabled={receiptInstallmentCtx != null}
                  className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink disabled:opacity-60"
                >
                  <option value="">不指定</option>
                  {uniqueReceiptContexts.map((ctx) => (
                    <option key={ctx} value={ctx}>
                      {ctx}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  disabled={receiptUploading}
                  className="rounded-lg bg-primary/90 px-4 py-2 text-sm font-medium text-black disabled:opacity-50"
                >
                  {receiptUploading ? "上傳中…" : "上傳收據"}
                </button>
                <button
                  type="button"
                  onClick={closeReceiptModal}
                  className="rounded-lg border border-ink/15 px-4 py-2 text-sm text-ink/75 hover:bg-canvas"
                >
                  取消
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {receiptUploadSuccess ? (
        <div
          className="fixed inset-0 z-[160] flex items-center justify-center bg-black/40 px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-success-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeReceiptSuccessModal();
          }}
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-emerald-200 bg-surface p-5 text-ink shadow-xl">
            <div>
              <h2 id="receipt-success-title" className="text-lg font-semibold text-emerald-800">
                {receiptUploadSuccess.isInstallment ? "收據已上傳（分期）" : "收據已上傳（全數付款）"}
              </h2>
              <p className="mt-2 text-sm text-ink/75">
                {receiptUploadSuccess.isInstallment
                  ? "已按分期範本產生 WhatsApp 訊息；請確認後 Send 俾學生。"
                  : "已按全數付款範本產生 WhatsApp 訊息；請確認後 Send 俾學生。"}
              </p>
              {receiptUploadSuccess.pinUnlocked && receiptUploadSuccess.pinUnlocked !== "—" ? (
                <p className="mt-2 rounded-lg border border-primary/25 bg-primary/10 px-3 py-2 text-sm font-medium text-ink">
                  課堂 PIN：{receiptUploadSuccess.pinUnlocked}
                </p>
              ) : null}
            </div>
            {receiptUploadSuccess.studentMessage ? (
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-ink/10 bg-canvas p-3 text-xs text-ink/80">
                {receiptUploadSuccess.studentMessage}
              </pre>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {receiptUploadSuccess.studentWaUrl ? (
                <WhatsAppButton
                  href={receiptUploadSuccess.studentWaUrl}
                  label="WhatsApp 訊息（學生）"
                  className="w-full justify-center sm:w-auto"
                />
              ) : null}
              {receiptUploadSuccess.coachWaUrl ? (
                <WhatsAppButton
                  href={receiptUploadSuccess.coachWaUrl}
                  label="WhatsApp 訊息（教練）"
                  className="w-full justify-center sm:w-auto"
                />
              ) : null}
              <button
                type="button"
                onClick={closeReceiptSuccessModal}
                className="w-full rounded-lg bg-primary/90 px-4 py-2 text-sm font-semibold text-black sm:ml-auto sm:w-auto"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </BackendShell>
  );
}

function CategoryEnrollmentCard({
  row,
  canConfirm,
  paymentConfirmBusy,
  onReceiptForInstallment,
  onToggleNoDocument,
  onConfirmPayment,
  onUnconfirmPayment,
  onSetAmount,
  noUploadBusy
}: {
  row: CategoryEnrollmentRow;
  canConfirm: boolean;
  paymentConfirmBusy: string | null;
  onReceiptForInstallment: (payload: {
    installmentNo: number;
    categoryName: string;
    installmentPlanId: number;
  }) => void;
  /** [F004][S002] Admin 「唔需要上傳文件」 tick per unpaid period. */
  onToggleNoDocument: (planId: number, installmentNo: number, value: boolean) => void;
  onConfirmPayment: (
    planId: number,
    installmentNo: number,
    categoryName: string,
    amount?: number | null
  ) => void;
  /** [F004][S002] Undo a mistaken paid mark on one period only. */
  onUnconfirmPayment: (planId: number, installmentNo: number, categoryName: string) => void;
  /** [F004][S002] Admin fills「未設定金額」without changing paid status. */
  onSetAmount: (planId: number, installmentNo: number, amount: number) => void;
  noUploadBusy: string | null;
}) {
  const plans = row.installment_plans ?? [];
  const categoryName = row.category_name;
  const duo = row.duo;
  const readOnly = duo?.read_only === true;
  const canAct = canConfirm && !readOnly;
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const partnerHref = adminStudentDetailHref(duo?.partner_student_hkid);
  const primaryHref = adminStudentDetailHref(duo?.primary_student_hkid);
  return (
    <li
      id={`category-enrollment-${row.id}`}
      className={`rounded-xl border bg-canvas p-4 ${
        readOnly ? "border-amber-200/80" : "border-ink/10"
      }`}
    >
      {duo ? (
        <div className="mb-2 space-y-1 text-xs">
          <span
            className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${
              duo.role === "primary"
                ? "bg-primary/15 text-black"
                : "bg-amber-100 text-amber-950"
            }`}
          >
            1 對 2 · {duo.role === "primary" ? "主學生" : "同伴（唯讀）"}
          </span>
          {duo.role === "primary" ? (
            <p className="text-ink/70">
              同伴：{" "}
              {partnerHref ? (
                <Link href={partnerHref} className="font-medium text-primary underline">
                  {duo.partner_student_name}
                </Link>
              ) : (
                <span className="font-medium">{duo.partner_student_name}</span>
              )}
              {duo.partner_student_phone ? (
                <span className="text-ink/55"> · {duo.partner_student_phone}</span>
              ) : null}
            </p>
          ) : (
            <>
              <p className="text-ink/70">
                主學生：{" "}
                {primaryHref ? (
                  <Link href={primaryHref} className="font-medium text-primary underline">
                    {duo.primary_student_name}
                  </Link>
                ) : (
                  <span className="font-medium">{duo.primary_student_name}</span>
                )}
                {duo.primary_student_phone ? (
                  <span className="text-ink/55"> · {duo.primary_student_phone}</span>
                ) : null}
              </p>
              <p className="text-ink/50">收款及更改付款請到主學生 A 的 package。</p>
            </>
          )}
        </div>
      ) : null}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-ink">{row.category_name}</span>
        <span className="text-xs text-ink/50">{row.status}</span>
      </div>
      <p className="mt-1 text-xs text-ink/60">
        總堂 {row.total_lessons} · 開始 {row.started_at}
      </p>
      {/* [F002][S003] Category imports do not include unallocated check-ins. */}
      {row.lessons_already_taken != null && row.remaining_from_paper != null ? (
        <>
          <p className="mt-1 text-xs font-medium text-ink/75">
            已上 {row.lessons_already_taken} 堂 · 剩 {row.remaining_from_paper} 堂
          </p>
          <p className="mt-1 text-xs text-ink/55">未包括其他簽到或扣堂；最新可扣堂餘額見上方。</p>
        </>
      ) : null}
      {plans.length === 0 ? (
        <p className="mt-2 text-xs text-ink/50">未有分期計劃</p>
      ) : (
        <ul className="mt-3 space-y-3 border-t border-ink/10 pt-3">
          {plans.map((pl) => (
            <li key={pl.id} className="text-xs">
              <div className="font-medium text-ink/80">
                分期方案 · 共 {pl.total_installments} 期 · {pl.status}
              </div>
              <ul className="mt-2 space-y-1 pl-2">
                {pl.payments.map((pay) => {
                  const busyKey = `cat:${pl.id}:${pay.installment_no}`;
                  const amountKey = `${pl.id}:${pay.installment_no}`;
                  /**
                   * [F004][S002]
                   * Feature: Admin Reports & Financials
                   * Step: Editable amount while unpaid (incl. after 改回未付款)
                   * Logic: Prefill existing amount; Admin can set or change until paid.
                   */
                  const currentAmount = Number(pay.amount);
                  const amountUnset = !(currentAmount > 0);
                  const canEditAmount = Boolean(canAct && !pay.paid_at);
                  const draftAmount =
                    amountDrafts[amountKey] ?? (currentAmount > 0 ? String(currentAmount) : "");
                  const parsedDraft = Number(String(draftAmount).replace(/,/g, "").trim());
                  const amountChanged =
                    !Number.isFinite(parsedDraft) ||
                    Math.abs(parsedDraft - (Number.isFinite(currentAmount) ? currentAmount : 0)) >
                      0.0001;
                  const canSaveAmount =
                    canEditAmount &&
                    Number.isFinite(parsedDraft) &&
                    parsedDraft > 0 &&
                    (amountUnset || amountChanged);
                  /** [F004][S002] Confirm must send typed amount — not only DB row (Admin may skip 儲存金額). */
                  const amountForConfirm =
                    Number.isFinite(parsedDraft) && parsedDraft > 0
                      ? parsedDraft
                      : currentAmount > 0
                        ? currentAmount
                        : undefined;
                  const amountBusy = paymentConfirmBusy === `cat-amt:${pl.id}:${pay.installment_no}`;
                  const canConfirmThis =
                    canAct &&
                    !pay.paid_at &&
                    (Boolean(pay.proof_receipt_id) || pay.no_document_required === true);
                  return (
                    <li
                      key={pay.id}
                      className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-ink/70"
                    >
                      <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                        <span>第 {pay.installment_no} 期 ·</span>
                        {canEditAmount ? (
                          <>
                            <span className="text-ink/55">HKD</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`第 ${pay.installment_no} 期金額`}
                              placeholder="輸入金額"
                              value={draftAmount}
                              disabled={amountBusy || paymentConfirmBusy !== null}
                              onChange={(e) =>
                                setAmountDrafts((prev) => ({
                                  ...prev,
                                  [amountKey]: e.target.value
                                }))
                              }
                              className="w-24 rounded border border-ink/20 bg-surface px-2 py-0.5 text-xs text-ink"
                            />
                            <button
                              type="button"
                              disabled={!canSaveAmount || paymentConfirmBusy !== null}
                              className="rounded border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-black disabled:opacity-40"
                              onClick={() => onSetAmount(pl.id, pay.installment_no, parsedDraft)}
                            >
                              {amountBusy ? "儲存中…" : "儲存金額"}
                            </button>
                          </>
                        ) : (
                          <span>{installmentAmountLabel(pay.amount)}</span>
                        )}
                        <span>· 到期 {pay.due_date}</span>
                      </span>
                      <span
                        className={
                          pay.paid_at
                            ? "text-emerald-700"
                            : pay.proof_receipt_id
                              ? "text-sky-800"
                              : "text-amber-800"
                        }
                      >
                        {pay.paid_at ? (
                          <>
                            {paymentStatusLabel(pay.status, pay.paid_at)}{" "}
                            {canAct ? (
                              <button
                                type="button"
                                disabled={paymentConfirmBusy !== null}
                                className="text-amber-800 underline decoration-amber-600/40 underline-offset-2 disabled:opacity-40"
                                title="只取消呢一期已付款狀態，方便改錯"
                                onClick={() =>
                                  onUnconfirmPayment(pl.id, pay.installment_no, categoryName)
                                }
                              >
                                {paymentConfirmBusy === `cat-un:${pl.id}:${pay.installment_no}`
                                  ? "還原中…"
                                  : "改回未付款"}
                              </button>
                            ) : null}
                          </>
                        ) : (
                          <>
                            {pay.proof_receipt_id
                              ? "待 Admin 確認（已上載收據）"
                              : pay.no_document_required
                                ? "唔需要上傳文件 · 待 Admin 確認付款"
                                : paymentStatusLabel(pay.status, pay.paid_at)}{" "}
                            {canAct ? (
                              <>
                                <label
                                  className="inline-flex items-center gap-1 text-ink/60"
                                  title="剔咗之後，Admin 確認付款唔使再上傳收據；確認後發 WhatsApp 俾學生（含 PIN）及教練（不含 PIN）"
                                >
                                  <input
                                    type="checkbox"
                                    className="rounded border-ink/20"
                                    checked={pay.no_document_required === true}
                                    disabled={noUploadBusy !== null}
                                    onChange={(event) =>
                                      onToggleNoDocument(pl.id, pay.installment_no, event.target.checked)
                                    }
                                  />
                                  唔需要上傳文件
                                </label>{" "}
                                <button
                                  type="button"
                                  className="text-primary underline decoration-primary/40 underline-offset-2 hover:opacity-90"
                                  onClick={() =>
                                    onReceiptForInstallment({
                                      installmentNo: pay.installment_no,
                                      categoryName,
                                      installmentPlanId: pl.id
                                    })
                                  }
                                >
                                  （上傳收據）
                                </button>{" "}
                              </>
                            ) : null}
                            {canAct ? (
                              <button
                                type="button"
                                disabled={paymentConfirmBusy !== null || !canConfirmThis}
                                className="font-semibold text-emerald-800 underline decoration-emerald-600/40 underline-offset-2 disabled:opacity-40"
                                title={
                                  canConfirmThis
                                    ? undefined
                                    : "請先上傳收據，或剔「唔需要上傳文件」"
                                }
                                onClick={() => {
                                  if (amountForConfirm === undefined) {
                                    window.alert("請先輸入本期金額（可按「儲存金額」或確認時一併送出）。");
                                    return;
                                  }
                                  onConfirmPayment(
                                    pl.id,
                                    pay.installment_no,
                                    categoryName,
                                    amountForConfirm
                                  );
                                }}
                              >
                                {paymentConfirmBusy === busyKey ? "確認中…" : "Admin 確認付款"}
                              </button>
                            ) : null}
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
