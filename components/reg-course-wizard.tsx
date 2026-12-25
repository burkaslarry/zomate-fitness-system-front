"use client";

/**
 * [F002][S003]
 * Feature: Course Entry & Automation
 * Step: Shared reg-course — package size, today's first attendance, payment / installments
 * Logic: Look up member → branch/category/lessons → checkout + course/PIN + optional attendance.
 */

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { alertApiError, api } from "../lib/api";
import { preferDefaultBranchId } from "../lib/branches";
import { waMeLink } from "../lib/whatsapp-utils";
import type { BranchDto, CoachDto, CourseCategoryDto, InstallmentSegmentPinDto, MemberProfile } from "../types/api";
import FileUpload from "./forms/file-upload";
import MobileRadioList from "./mobile-radio-list";
import PaymentMethodRadio from "./forms/payment-method-radio";
import WhatsAppButton from "./whatsapp-button";

function inputToLookupPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 8) return `+852${digits}`;
  if (digits.length === 11 && digits.startsWith("852")) return `+${digits}`;
  return raw.trim();
}

function displayHongKongPhone(raw: string): string {
  const d = raw.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("852")) return d.slice(3);
  if (d.length === 8) return d;
  return raw.trim();
}

function isValidRenewalAmount(raw: string): boolean {
  const t = raw.trim().replace(/,/g, "");
  if (!t) return false;
  const n = Number(t);
  return Number.isFinite(n) && n > 0;
}

/** [F002][S003] Installments may be zero; the package total must remain positive. */
function parseAmount(raw: string): number | null {
  const t = raw.trim().replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function splitInstallmentAmounts(total: number, count: 2 | 3 | 5): string[] {
  const per = Math.floor(total / count);
  const remainder = total - per * count;
  const amounts = Array.from({ length: count }, () => per);
  amounts[count - 1] += remainder;
  return amounts.map(String);
}

function amountsMatchTotal(parts: string[], totalRaw: string): boolean {
  const total = parseAmount(totalRaw);
  if (total == null || total <= 0) return false;
  if (!parts.every((raw) => parseAmount(raw) != null)) return false;
  const sum = parts.reduce((acc, raw) => acc + (parseAmount(raw) ?? 0), 0);
  return Math.abs(sum - total) < 0.01;
}

function digitsOnlyLessons(raw: string): string {
  // [F002][S003] Free-form package size (1–999); no longer locked to 10–30.
  return raw.replace(/\D/g, "").slice(0, 3);
}

function pythonWeekdayFromDate(d: Date): number {
  return (d.getDay() + 6) % 7;
}

function buildAutoCoursePayload(opts: {
  title: string;
  branchId: number;
  coachId: number;
  studentId: number;
  totalLessons: number;
  firstLessonCompletedToday?: boolean;
  totalInstallments: number;
  installmentAmounts?: number[];
  remarks?: string;
  courseCategoryId?: number;
  partnerPhone?: string;
}) {
  const now = new Date();
  const start = new Date(now);
  start.setHours(10, 0, 0, 0);
  const end = new Date(start);
  end.setHours(11, 0, 0, 0);
  return {
    title: opts.title,
    branch_id: opts.branchId,
    coach_id: opts.coachId,
    scheduled_start: start.toISOString(),
    scheduled_end: end.toISOString(),
    student_ids: [opts.studentId],
    course_start_date: now.toISOString().slice(0, 10),
    lesson_weekdays: [pythonWeekdayFromDate(now)],
    total_lessons: opts.totalLessons,
    first_lesson_completed_today: opts.firstLessonCompletedToday ?? false,
    total_installments: opts.totalInstallments,
    installment_amounts: opts.installmentAmounts,
    coach_schedule_note: opts.remarks?.trim() || undefined,
    course_category_id: opts.courseCategoryId,
    partner_phone: opts.partnerPhone
  };
}

const NEW_STUDENT_CATEGORY_PREFIX = "新學生";

type PurchaseSummary = {
  studentId: number;
  studentName: string;
  studentPhone: string;
  packageName: string;
  coursePackageType: string;
  amountPaid: string;
  totalAmount: string;
  approvedMessage: string;
  remainingBalance: number | null;
  firstLessonCheckedIn: boolean;
  paymentMethod: string;
  coachName: string;
  branchName: string;
  totalInstallments: number;
  checkinPin: string;
  installmentSegments: InstallmentSegmentPinDto[];
  enrollmentId: number | null;
};

type WizardStep = 0 | 1 | 2 | 3;

export type RegCourseWizardProps = {
  mode: "staff" | "coach";
  lockedCoachId?: number;
  lockedCoachName?: string;
  lockedBranchId?: number | null;
  homeHref?: string;
};

export default function RegCourseWizard({
  mode,
  lockedCoachId,
  lockedCoachName,
  lockedBranchId,
  homeHref = mode === "coach" ? "/coach-portal" : "/admin"
}: RegCourseWizardProps) {
  const [phone, setPhone] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [member, setMember] = useState<MemberProfile | null>(null);
  const [step, setStep] = useState<WizardStep>(0);
  const [coaches, setCoaches] = useState<CoachDto[]>([]);
  const [coachId, setCoachId] = useState<number | "">(lockedCoachId ?? "");
  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [branchId, setBranchId] = useState<number | "">(lockedBranchId ?? "");
  const [categories, setCategories] = useState<CourseCategoryDto[]>([]);
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [lessonsText, setLessonsText] = useState("10");
  const [amount, setAmount] = useState("");
  const [lookupHint, setLookupHint] = useState("");
  const [renewalSubmitting, setRenewalSubmitting] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [purchaseSummary, setPurchaseSummary] = useState<PurchaseSummary | null>(null);
  const [fullPay, setFullPay] = useState(true);
  const [installmentPay, setInstallmentPay] = useState(false);
  const [installmentCount, setInstallmentCount] = useState<2 | 3 | 5>(3);
  const [installmentAmounts, setInstallmentAmounts] = useState<string[]>(["", "", ""]);
  const [installmentAmountsTouched, setInstallmentAmountsTouched] = useState(false);
  /** [F002][S003] Today's first lesson is explicit; historical packages use the import screen. */
  const [firstLessonCompletedToday, setFirstLessonCompletedToday] = useState(false);
  const [remarks, setRemarks] = useState("");
  /** [F002][S003] Companion B — required when category is 一對二. */
  const [partnerPhoneText, setPartnerPhoneText] = useState("");
  const [partnerProfile, setPartnerProfile] = useState<MemberProfile | null>(null);
  const [partnerLookupBusy, setPartnerLookupBusy] = useState(false);
  const [partnerLookupHint, setPartnerLookupHint] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const seededPhone = params.get("student");
    if (!seededPhone) return;
    setPhone(seededPhone);
    // [F002][S003] Prefill from coach student roster — auto lookup so coach can fill package next.
    const q = inputToLookupPhone(seededPhone);
    const digits = q.replace(/\D/g, "");
    if (digits.length < 8) return;
    let cancelled = false;
    setLookupBusy(true);
    void api
      .memberLookupByPhone(q)
      .then((row) => {
        if (cancelled) return;
        applyMemberAfterLookup(row as MemberProfile);
      })
      .catch((err) => {
        if (!cancelled) alertApiError(err);
      })
      .finally(() => {
        if (!cancelled) setLookupBusy(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed once from URL on mount
  }, []);

  useEffect(() => {
    if (mode === "coach" && lockedCoachId) {
      setCoachId(lockedCoachId);
      return;
    }
    void api.publicCoaches().then((rows) => {
      setCoaches(Array.isArray(rows) ? (rows as CoachDto[]) : []);
    });
  }, [mode, lockedCoachId]);

  useEffect(() => {
    void api.publicBranches().then((rows) => {
      const list = Array.isArray(rows) ? (rows as BranchDto[]) : [];
      setBranches(list);
      setBranchId((prev) => {
        if (typeof prev === "number" && list.some((b) => b.id === prev)) return prev;
        if (lockedBranchId != null && list.some((b) => b.id === lockedBranchId)) return lockedBranchId;
        /** [F007][S002] Default student course branch → 尖沙咀分店 (TST). */
        return preferDefaultBranchId(list);
      });
    });
  }, [lockedBranchId]);

  const selectedBranch = useMemo(
    () => branches.find((b) => b.id === branchId) ?? null,
    [branches, branchId]
  );

  const selectedCoach = useMemo(() => {
    if (mode === "coach" && lockedCoachId) {
      return { id: lockedCoachId, full_name: lockedCoachName ?? "教練", branch_id: lockedBranchId ?? null } as CoachDto;
    }
    return coaches.find((c) => c.id === coachId) ?? null;
  }, [mode, lockedCoachId, lockedCoachName, lockedBranchId, coaches, coachId]);

  const lockedOnboardingCategoryId = member?.onboarding_course_category_id ?? null;
  const lockedOnboardingCategoryName = member?.onboarding_course_category_name ?? null;
  const categoryLockedFromRegister = Boolean(lockedOnboardingCategoryId);

  const filteredCategories = useMemo(() => {
    if (!member) return [];
    const hasPaidBefore = member.lesson_balance > 0 || member.current_course_package_status !== "No active package";
    const list = categories.filter((kind) => {
      if (kind.is_active === false) return false;
      if (hasPaidBefore && kind.name.startsWith(NEW_STUDENT_CATEGORY_PREFIX)) return false;
      return true;
    });
    // [F002][S003] Keep register-chosen category visible even if filtered out of coach skills list.
    if (
      lockedOnboardingCategoryId != null &&
      !list.some((k) => k.id === lockedOnboardingCategoryId) &&
      lockedOnboardingCategoryName
    ) {
      list.unshift({
        ...categories.find((kind) => kind.id === lockedOnboardingCategoryId),
        id: lockedOnboardingCategoryId,
        name: lockedOnboardingCategoryName,
        is_active: true
      } as CourseCategoryDto);
    }
    return list;
  }, [categories, member, lockedOnboardingCategoryId, lockedOnboardingCategoryName]);

  function applyMemberAfterLookup(profile: MemberProfile) {
    setMember(profile);
    setStep(mode === "coach" ? 2 : 1);
    if (mode !== "coach") setCoachId(profile.onboarding_coach_id ?? lockedCoachId ?? "");
    setCategoryId(profile.onboarding_course_category_id ?? "");
    setLessonsText("");
    setAmount("");
    if (lockedBranchId != null) setBranchId(lockedBranchId);
    selectFullPay();
    setInstallmentCount(3);
    setInstallmentAmounts(["", "", ""]);
    setInstallmentAmountsTouched(false);
    setFirstLessonCompletedToday(false);
    setRemarks("");
    setPartnerPhoneText("");
    setPartnerProfile(null);
    setPartnerLookupHint("");
    setPurchaseSummary(null);
  }

  // [F002][S003] The API configuration alone controls companion lookup and validation.
  const selectedCategory = categories.find((kind) => kind.id === categoryId);
  const duoCategorySelected = selectedCategory?.course_ratio === "1:2";

  const primaryPhoneLocal = useMemo(
    () => (member ? displayHongKongPhone(member.phone) : ""),
    [member]
  );

  const partnerPhoneLocal = useMemo(
    () => partnerPhoneText.replace(/\D/g, "").slice(-8),
    [partnerPhoneText]
  );

  const duoPartnerValid = useMemo(() => {
    if (!duoCategorySelected) return true;
    if (partnerPhoneLocal.length !== 8) return false;
    if (primaryPhoneLocal && partnerPhoneLocal === primaryPhoneLocal) return false;
    return partnerProfile != null;
  }, [duoCategorySelected, partnerPhoneLocal, primaryPhoneLocal, partnerProfile]);

  useEffect(() => {
    if (!duoCategorySelected || !member) {
      setPartnerProfile(null);
      setPartnerLookupHint("");
      return;
    }
    if (partnerPhoneLocal.length < 8) {
      setPartnerProfile(null);
      setPartnerLookupHint(partnerPhoneLocal.length > 0 ? "請輸入香港 8 位手機號碼。" : "");
      return;
    }
    if (primaryPhoneLocal && partnerPhoneLocal === primaryPhoneLocal) {
      setPartnerProfile(null);
      setPartnerLookupHint("同伴不能與主學生相同。");
      return;
    }
    let cancelled = false;
    setPartnerLookupBusy(true);
    setPartnerLookupHint("");
    void api
      .memberLookupByPhone(inputToLookupPhone(partnerPhoneLocal))
      .then((row) => {
        if (cancelled) return;
        setPartnerProfile(row as MemberProfile);
        setPartnerLookupHint("");
      })
      .catch(() => {
        if (cancelled) return;
        setPartnerProfile(null);
        setPartnerLookupHint("搵唔到該電話的學生，請先登記或檢查號碼。");
      })
      .finally(() => {
        if (!cancelled) setPartnerLookupBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [duoCategorySelected, member, partnerPhoneLocal, primaryPhoneLocal]);

  const totalInstallments = installmentPay ? installmentCount : 1;

  const installmentSum = useMemo(
    () => installmentAmounts.reduce((acc, raw) => acc + (parseAmount(raw) ?? 0), 0),
    [installmentAmounts]
  );

  const installmentAmountsValid = useMemo(() => {
    if (!installmentPay) return true;
    return amountsMatchTotal(installmentAmounts, amount);
  }, [installmentPay, installmentAmounts, amount]);

  useEffect(() => {
    if (!installmentPay || installmentAmountsTouched) return;
    const total = parseAmount(amount);
    if (total == null) return;
    setInstallmentAmounts(splitInstallmentAmounts(total, installmentCount));
  }, [amount, installmentCount, installmentPay, installmentAmountsTouched]);

  function selectFullPay() {
    setFullPay(true);
    setInstallmentPay(false);
    setInstallmentAmountsTouched(false);
  }

  function selectInstallmentPay() {
    setFullPay(false);
    setInstallmentPay(true);
    setInstallmentAmountsTouched(false);
  }

  function selectInstallmentCount(n: 2 | 3 | 5) {
    setInstallmentCount(n);
    setInstallmentAmounts((prev) => Array.from({ length: n }, (_, i) => prev[i] ?? ""));
    setInstallmentAmountsTouched(false);
  }

  function updateInstallmentAmount(index: number, raw: string) {
    setInstallmentAmountsTouched(true);
    setInstallmentAmounts((prev) => {
      const next = [...prev];
      next[index] = raw.replace(/[^\d.]/g, "");
      return next;
    });
  }

  async function lookup() {
    const q = inputToLookupPhone(phone);
    const digits = q.replace(/\D/g, "");
    if (digits.length < 8) {
      setLookupHint("請輸入香港 8 位手機號碼。");
      return;
    }
    setLookupBusy(true);
    setLookupHint("");
    try {
      applyMemberAfterLookup((await api.memberLookupByPhone(q)) as MemberProfile);
    } catch (err) {
      setMember(null);
      setStep(0);
      alertApiError(err);
    } finally {
      setLookupBusy(false);
    }
  }

  useEffect(() => {
    const cid = typeof coachId === "number" ? coachId : lockedCoachId;
    if (!cid) {
      setCategories([]);
      return;
    }
    // [F002][S003] Resolve a locked onboarding category even outside the coach's current skills.
    let cancelled = false;
    void api.publicCourseCategories(cid).then(async (rows) => {
      const list = Array.isArray(rows) ? (rows as CourseCategoryDto[]) : [];
      const onboardId = member?.onboarding_course_category_id;
      if (onboardId && !list.some((kind) => kind.id === onboardId)) {
        const all = await api.publicCourseCategories();
        const locked = (Array.isArray(all) ? (all as CourseCategoryDto[]) : []).find((kind) => kind.id === onboardId);
        if (locked) list.unshift(locked);
      }
      if (cancelled) return;
      setCategories(list);
      setCategoryId((prev) => {
        // Prefer register-chosen category; never overwrite a locked onboarding pick.
        const onboardId = member?.onboarding_course_category_id;
        if (onboardId) return onboardId;
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? "";
      });
    }).catch((error) => {
      if (!cancelled) alertApiError(error);
    });
    return () => { cancelled = true; };
  }, [coachId, lockedCoachId, member?.onboarding_course_category_id]);

  function goCoachNext() {
    if (!coachId) {
      alertApiError(new Error("請選擇負責教練"));
      return;
    }
    const coach = coaches.find((c) => c.id === coachId);
    if (coach?.branch_id && branches.some((b) => b.id === coach.branch_id)) {
      setBranchId(coach.branch_id);
    }
    setStep(2);
  }

  function goCategoryNext() {
    const lessons = Number(lessonsText);
    if (!branchId) {
      alertApiError(new Error("請選擇上課分店"));
      return;
    }
    if (!categoryId) {
      alertApiError(new Error("請選擇課堂種類"));
      return;
    }
    if (!Number.isFinite(lessons) || lessons < 1 || lessons > 999) {
      alertApiError(new Error("請輸入堂數（1–999）"));
      return;
    }
    if (duoCategorySelected) {
      if (partnerPhoneLocal.length !== 8) {
        alertApiError(new Error("一對二 package 必須填寫同伴香港手機（8 位數字）。"));
        return;
      }
      if (!partnerProfile) {
        alertApiError(new Error(partnerLookupHint || "請輸入已登記的同伴學生電話。"));
        return;
      }
    }
    setStep(3);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!member || !coachId || !categoryId) return;
    const selectedKind = filteredCategories.find((k) => k.id === categoryId);
    if (!selectedKind) return;
    // [F002][S003] Never silently treat missing category configuration as a single-student course.
    if (!selectedKind.course_ratio) {
      alertApiError(new Error("課堂比例未設定，請聯絡管理員。"));
      return;
    }
    if (!isValidRenewalAmount(amount)) {
      alertApiError(new Error("請輸入有效應付總金額"));
      return;
    }
    if (installmentPay && !installmentAmountsValid) {
      alertApiError(new Error("各期金額加總須等於應付總金額"));
      return;
    }
    if (!whatsappOptIn) {
      alertApiError(new Error("請同意接收 WhatsApp 預約確認及上課提醒"));
      return;
    }
    const form = new FormData(event.currentTarget);
    const method = String(form.get("payment_method") ?? "").trim();
    if (!method) {
      alertApiError(new Error("請選擇付款方式"));
      return;
    }
    if (installmentPay) {
      const firstReceipt = form.get("receipt");
      if (!(firstReceipt instanceof File && firstReceipt.name)) {
        alertApiError(new Error("分期報名必須上載第 1 期付款記錄"));
        return;
      }
      if (totalInstallments > Number(lessonsText)) {
        alertApiError(new Error("分期數不可多於總堂數"));
        return;
      }
    }
    const lessons = Number(lessonsText);
    const resolvedBranchId = typeof branchId === "number" ? branchId : null;
    if (!resolvedBranchId) {
      alertApiError(new Error("請選擇上課分店"));
      return;
    }
    if (selectedKind.course_ratio === "1:2") {
      if (partnerPhoneLocal.length !== 8 || !partnerProfile) {
        alertApiError(new Error(partnerLookupHint || "一對二必須填寫有效同伴電話。"));
        return;
      }
    }
    const receipt = form.get("receipt");
    const totalAmount = amount.trim().replace(/,/g, "");
    const firstInstallmentAmount = installmentPay ? (installmentAmounts[0]?.trim().replace(/,/g, "") || totalAmount) : totalAmount;
    const installmentBreakdown = installmentPay
      ? installmentAmounts.map((raw, i) => `第${i + 1}期 HKD ${parseAmount(raw) ?? 0}`).join(" + ")
      : null;
    const noteParts = [`[${selectedKind.name}] 教練 ${selectedCoach?.full_name ?? coachId}`];
    if (remarks.trim()) noteParts.push(remarks.trim());
    if (firstLessonCompletedToday) noteParts.push("今日首堂已完成，提交時簽到");
    if (installmentPay) {
      noteParts.push(`分期 ${totalInstallments} 期 · 總 HKD ${totalAmount}（${installmentBreakdown}）`);
    } else {
      noteParts.push("一次付清");
    }
    try {
      setRenewalSubmitting(true);
      const checkout = (await api.createRenewal({
        student_id: member.id,
        total_lessons: lessons,
        coach_id: Number(coachId),
        branch_id: resolvedBranchId,
        amount: firstInstallmentAmount,
        payment_method: method,
        transaction_type: selectedKind.name.startsWith(NEW_STUDENT_CATEGORY_PREFIX) ? "new_package" : "renewal",
        course_package_type_code: `cat_${selectedKind.id}`,
        course_package_type_label: selectedKind.name,
        note: noteParts.join(" · "),
        receipt: receipt instanceof File && receipt.name ? receipt : null,
        skip_lesson_ledger: true,
        send_whatsapp: false,
        whatsapp_reminder_opt_in: true
      })) as { renewal_id: number };
      const coursePayload = buildAutoCoursePayload({
        title: selectedKind.name,
        branchId: resolvedBranchId,
        coachId: Number(coachId),
        studentId: member.id,
        totalLessons: lessons,
        firstLessonCompletedToday,
        totalInstallments,
        installmentAmounts: installmentPay
          ? installmentAmounts.map((raw) => parseAmount(raw) ?? 0)
          : undefined,
        remarks,
        courseCategoryId: Number(categoryId),
        partnerPhone: selectedKind.course_ratio === "1:2" ? partnerPhoneLocal : undefined
      });
      // [F002][S001] Send once after the new course/PIN and its checkout are linked.
      Object.assign(coursePayload, {
        whatsapp_reminder_opt_in: whatsappOptIn,
        payment_renewal_id: checkout.renewal_id,
        payment_total_amount: parseAmount(totalAmount),
        payment_received: false
      });
      const courseRes = (await (mode === "coach"
        ? api.coachRegisterCourse(coursePayload)
        : api.createCourse(coursePayload))) as {
        id: number;
        payment_whatsapp?: { student?: { message?: string } };
        enrollments?: Array<{
          checkin_pin?: string;
          installment_segments?: InstallmentSegmentPinDto[];
        }>;
      };
      const enr = courseRes.enrollments?.[0];
      // [F002][S003] Coach must not see student check-in PIN — only staff / student surfaces show it.
      const hidePin = mode === "coach";
      setPurchaseSummary({
        studentId: member.id,
        studentName: member.full_name,
        studentPhone: member.phone,
        packageName: `${lessons} 堂`,
        coursePackageType: selectedKind.name,
        amountPaid: firstInstallmentAmount,
        totalAmount,
        approvedMessage: hidePin ? "" : (courseRes.payment_whatsapp?.student?.message ?? ""),
        remainingBalance: lessons - (firstLessonCompletedToday ? 1 : 0),
        firstLessonCheckedIn: firstLessonCompletedToday,
        paymentMethod: method,
        coachName: selectedCoach?.full_name ?? "—",
        branchName: selectedBranch?.name ?? "—",
        totalInstallments,
        checkinPin: hidePin ? "" : (enr?.checkin_pin ?? "—"),
        installmentSegments: hidePin
          ? []
          : (enr?.installment_segments ?? []),
        enrollmentId: courseRes.id ?? null
      });
    } catch (err) {
      alertApiError(err);
    } finally {
      setRenewalSubmitting(false);
    }
  }

  const stepLabels =
    mode === "coach"
      ? ["查找學員", "課堂種類 · 堂數", "確認付款"]
      : ["查找學員", "負責教練", "課堂種類 · 堂數", "確認付款"];

  const displayStep = mode === "coach" && step >= 2 ? step - 1 : step;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 sm:space-y-5">
      <p className="text-sm text-ink/65">
        {mode === "coach"
          ? "記錄付款並替學員開課。課堂 PIN 只顯示俾學生；教練完成後可返學員頁跟進排程。"
          : "確認付款後即時開課並顯示 PIN；學生詳情「已開課程」亦會見到。分期第 2 期起須上載該期付款記錄，經 Admin 確認後才可簽到。"}
      </p>

      <ol className="flex flex-wrap gap-1.5 text-[11px] sm:gap-2 sm:text-xs">
        {stepLabels.map((label, i) => (
          <li
            key={label}
            className={`rounded-full px-2.5 py-1 sm:px-3 ${
              displayStep === i
                ? "bg-primary/90 font-semibold text-black"
                : displayStep > i
                  ? "bg-emerald-100 text-emerald-900"
                  : "bg-ink/5 text-ink/45"
            }`}
          >
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section className="rounded-xl border border-ink/10 bg-surface p-4 shadow-sm sm:p-5">
          <p className="mb-3 text-sm text-ink/65">以電話查找學員（8 位香港手機）</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="91234567"
              inputMode="tel"
              className="flex-1 rounded-lg border border-ink/10 bg-canvas px-3 py-2.5 text-base sm:text-sm"
              autoComplete="tel"
            />
            <button
              type="button"
              disabled={lookupBusy}
              onClick={() => void lookup()}
              className="rounded-md bg-primary/90 px-4 py-2.5 text-sm font-medium text-black disabled:opacity-60"
            >
              {lookupBusy ? "…" : "搜尋"}
            </button>
          </div>
          {lookupHint ? <p className="mt-2 text-sm text-amber-800">{lookupHint}</p> : null}
        </section>
      )}

      {member && step >= (mode === "coach" ? 2 : 1) && !purchaseSummary && (
        <p className="rounded-lg border border-ink/10 bg-surface px-3 py-2 text-sm">
          學員：<strong>{member.full_name}</strong> · {displayHongKongPhone(member.phone)}
          {mode === "coach" && lockedCoachName ? (
            <span className="mt-1 block text-xs text-ink/55 sm:ml-2 sm:mt-0 sm:inline">教練：{lockedCoachName}</span>
          ) : null}
        </p>
      )}

      {member && step === 1 && mode !== "coach" && (
        <section className="space-y-4 rounded-xl border border-ink/10 bg-surface p-4 shadow-sm sm:p-5">
          <h2 className="text-sm font-semibold">Step 1 · 負責教練</h2>
          <MobileRadioList
            name="reg-course-coach"
            legend="揀教練"
            value={coachId}
            options={coaches.map((c) => ({ value: c.id, label: c.full_name }))}
            onChange={setCoachId}
            emptyLabel="暫無教練"
          />
          <button
            type="button"
            onClick={goCoachNext}
            className="w-full rounded-md bg-primary/90 px-4 py-3 text-sm font-semibold text-black"
          >
            下一步
          </button>
        </section>
      )}

      {member && step === 2 && !purchaseSummary && (
        <section className="space-y-4 rounded-xl border border-ink/10 bg-surface p-4 shadow-sm sm:p-5">
          <h2 className="text-sm font-semibold">
            {mode === "coach" ? "Step 1" : "Step 2"} ·{" "}
            {categoryLockedFromRegister ? "堂數 · 付款資料" : "課堂種類 · 堂數"}
          </h2>
          <MobileRadioList
            name="reg-course-branch"
            legend="上課分店"
            value={branchId}
            options={branches.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))}
            onChange={setBranchId}
            emptyLabel="暫無分店 — 請 ADMIN 於分店管理新增"
          />
          {categoryLockedFromRegister ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-950">
              <p className="text-xs font-medium text-emerald-800/80">登記時已選課堂種類（毋須再揀）</p>
              <p className="mt-0.5 font-semibold">
                {lockedOnboardingCategoryName ??
                  filteredCategories.find((c) => c.id === lockedOnboardingCategoryId)?.name ??
                  "—"}
              </p>
            </div>
          ) : (
            <MobileRadioList
              name="reg-course-category"
              legend="所屬教練可授的課堂種類"
              value={categoryId}
              options={filteredCategories.map((k) => ({ value: k.id, label: k.name }))}
              onChange={setCategoryId}
              emptyLabel="暫無課程種類"
            />
          )}
          <label className="block text-sm">
            <span className="text-ink/70">堂數（可任填 1–999）</span>
            <input
              inputMode="numeric"
              pattern="[0-9]*"
              value={lessonsText}
              onChange={(e) => setLessonsText(digitsOnlyLessons(e.target.value))}
              placeholder="例如 12"
              className="mt-1 w-full rounded-lg border border-ink/10 bg-canvas px-3 py-2.5 text-base sm:text-sm"
            />
          </label>
          {/* [F002][S003] Explicit same-day attendance replaces the ambiguous prior-count field. */}
          <label className="flex items-start gap-3 rounded-lg border border-ink/10 p-3 text-sm">
            <input
              type="checkbox"
              checked={firstLessonCompletedToday}
              onChange={(e) => setFirstLessonCompletedToday(e.target.checked)}
              className="mt-1 h-4 w-4"
            />
            <span>
              今日學生付款時已完成首堂（1 小時），提交時同時簽到
              <span className="mt-1 block text-xs text-ink/60">
                提交後會以香港當日及提交時間記錄簽到，扣 1 堂（1 小時），並計入教練出勤。未上首堂請勿勾選。舊 package 請使用舊課程匯入介面。
              </span>
            </span>
          </label>
          {duoCategorySelected ? (
            <label className="block text-sm">
              <span className="text-ink/70">同伴學生電話 · 必填</span>
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                value={partnerPhoneText}
                onChange={(e) =>
                  setPartnerPhoneText(e.target.value.replace(/\D/g, "").slice(0, 11))
                }
                placeholder="香港 8 位手機"
                className="mt-1 w-full rounded-lg border border-ink/10 bg-canvas px-3 py-2.5 text-base sm:text-sm"
              />
              <span className="mt-1 block text-xs text-ink/50">
                {partnerLookupBusy
                  ? "正在查找學生…"
                  : partnerProfile
                    ? `已找到：${partnerProfile.full_name}`
                    : partnerLookupHint || "輸滿 8 位數字後自動查找"}
              </span>
            </label>
          ) : null}
          <label className="block text-sm">
            <span className="text-ink/70">備註（選填）</span>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={2}
              className="mt-1 w-full rounded-lg border border-ink/10 bg-canvas px-3 py-2 text-sm"
              placeholder="例如：學員約首堂時間、特殊安排…"
            />
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            {mode !== "coach" ? (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex-1 rounded-md border border-ink/15 px-4 py-2.5 text-sm"
              >
                上一步
              </button>
            ) : null}
            <button
              type="button"
              disabled={!duoPartnerValid}
              onClick={goCategoryNext}
              className="flex-1 rounded-md bg-primary/90 px-4 py-3 text-sm font-semibold text-black disabled:opacity-50"
            >
              下一步
            </button>
          </div>
        </section>
      )}

      {member && step === 3 && !purchaseSummary && (
        <form onSubmit={submit} className="space-y-4 rounded-xl border border-ink/10 bg-surface p-4 shadow-sm sm:p-5">
          <h2 className="text-sm font-semibold">
            {mode === "coach" ? "Step 2" : "Step 3"} · 確認付款
          </h2>
          <p className="text-xs text-ink/55">
            {filteredCategories.find((c) => c.id === categoryId)?.name} · {lessonsText} 堂
            {firstLessonCompletedToday ? " · 今日首堂已完成，提交後簽到及扣 1 堂" : ""}
          </p>

          <label className="block text-sm">
            <span className="text-ink/70">應付總金額（HKD）</span>
            <input
              inputMode="decimal"
              required
              placeholder="例如 21000"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setInstallmentAmountsTouched(false);
              }}
              className="mt-1 w-full rounded-lg border border-ink/10 bg-canvas px-3 py-2.5 text-base sm:text-sm"
            />
          </label>

          <fieldset className="space-y-2 rounded-lg border border-ink/10 bg-canvas/50 p-3 text-sm">
            <legend className="px-1 text-ink/70">付款安排</legend>
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="radio"
                name="payment_plan"
                checked={fullPay}
                onChange={selectFullPay}
                className="h-4 w-4 border-ink/20"
              />
              一次付清（Full pay）— 開課後出 PIN 俾學生簽到
            </label>
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="radio"
                name="payment_plan"
                checked={installmentPay}
                onChange={selectInstallmentPay}
                className="h-4 w-4 border-ink/20"
              />
              分期付款（Installment）
            </label>
            {installmentPay ? (
              <div className="ml-1 space-y-3 border-l-2 border-amber-200 pl-4 pt-1">
                <div className="flex flex-wrap gap-4">
                  {([2, 3, 5] as const).map((n) => (
                    <label key={n} className="flex cursor-pointer items-center gap-2 text-xs sm:text-sm">
                      <input
                        type="radio"
                        name="installment_count"
                        checked={installmentCount === n}
                        onChange={() => selectInstallmentCount(n)}
                        className="h-4 w-4 border-ink/20"
                      />
                      {n} 期
                    </label>
                  ))}
                </div>
                <div className="space-y-2">
                  <p className="text-xs text-ink/60">
                    各期金額（可填 0；加總須等於應付總金額）
                  </p>
                  {installmentAmounts.slice(0, installmentCount).map((raw, index) => (
                    <label key={index} className="flex items-center gap-2 text-sm">
                      <span className="w-14 shrink-0 text-ink/65">第 {index + 1} 期</span>
                      <input
                        inputMode="decimal"
                        value={raw}
                        onChange={(e) => updateInstallmentAmount(index, e.target.value)}
                        className="flex-1 rounded-lg border border-ink/10 bg-white px-3 py-2 text-base sm:text-sm"
                        placeholder={parseAmount(amount) != null ? String(Math.floor(parseAmount(amount)! / installmentCount)) : "HKD"}
                      />
                    </label>
                  ))}
                  <p
                    className={`text-xs ${installmentAmountsValid ? "text-emerald-800" : "text-rose-700"}`}
                  >
                    各期加總：HKD {installmentSum.toLocaleString("en-HK")}
                    {parseAmount(amount) != null
                      ? ` · 應付總金額 HKD ${parseAmount(amount)!.toLocaleString("en-HK")}`
                      : ""}
                    {!installmentAmountsValid && parseAmount(amount) != null ? " — 金額不符" : ""}
                  </p>
                </div>
                <p className="text-xs text-amber-900/85">
                  第 1 期付款後可開課；第 2 期起每次收款都要上載該期付款記錄（教練工作台 → 付款紀錄），經 Admin 確認後才可簽到。
                </p>
              </div>
            ) : null}
          </fieldset>

          <PaymentMethodRadio />
          {installmentPay ? (
            <div className="space-y-2">
              <FileUpload name="receipt" label="第 1 期付款記錄（必填，PDF / PNG）" required />
              <p className="text-xs text-ink/55">第 2 期起每次收款時，到教練工作台「付款紀錄」上載該期付款記錄，經 Admin 確認後才可簽到。</p>
            </div>
          ) : (
            <FileUpload name="receipt" label="收據上傳（選填，可候補）" />
          )}

          <label className="flex items-start gap-3 rounded-lg border border-ink/12 bg-canvas p-3 text-sm text-ink">
            <input
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
            />
            <span>我同意接收 Zomate Fitness 經 WhatsApp 發出嘅預約確認及上課提醒</span>
          </label>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => setStep(2)} className="flex-1 rounded-md border border-ink/15 px-4 py-2.5 text-sm">
              上一步
            </button>
            <button
              type="submit"
              disabled={
                renewalSubmitting ||
                !isValidRenewalAmount(amount) ||
                !installmentAmountsValid ||
                !whatsappOptIn
              }
              className="flex-1 rounded-md bg-emerald-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {renewalSubmitting ? "提交中…" : "確認報名"}
            </button>
          </div>
        </form>
      )}

      {purchaseSummary ? (
        <section className="space-y-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 shadow-sm sm:p-5">
          <h2 className="text-lg font-semibold text-emerald-900">
            {mode === "coach" ? "已替學員報 Course" : "已記錄付款 · 簽到 PIN"}
          </h2>

          {mode === "staff" ? (
            <div className="rounded-xl border-2 border-emerald-700/30 bg-white px-4 py-5 text-center shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-ink/55">課堂 PIN</p>
              <p className="mt-1 font-mono text-3xl font-bold tracking-[0.2em] text-ink sm:text-4xl">
                {purchaseSummary.checkinPin}
              </p>
              {purchaseSummary.totalInstallments > 1 ? (
                <p className="mt-2 text-xs text-amber-900">
                  分期 {purchaseSummary.totalInstallments} 期 — 第 1 期 PIN 可簽到；第 2 期起須上載付款記錄並經 Admin 確認後才可簽到。
                </p>
              ) : (
                <p className="mt-2 text-xs text-emerald-800">一次付清 — 此 PIN 可立即用於簽到。</p>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-700/20 bg-white px-4 py-4 text-sm text-emerald-950">
              <p className="font-medium text-emerald-900">課堂 PIN 只顯示俾學生</p>
              <p className="mt-1 text-xs text-ink/65">
                學員可於學生端／WhatsApp 查看簽到 PIN；教練端唔顯示 PIN，請用學員頁跟進排程。
              </p>
            </div>
          )}

          {mode === "staff" && purchaseSummary.installmentSegments.length > 1 ? (
            <ul className="space-y-1.5 text-xs">
              {purchaseSummary.installmentSegments.map((seg) => (
                <li
                  key={seg.installment_no}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                    seg.paid ? "border-emerald-300 bg-white" : "border-amber-300 bg-amber-50"
                  }`}
                >
                  <span>
                    第 {seg.installment_no} 期 · 第 {seg.lesson_from}–{seg.lesson_to} 堂
                    {seg.amount_hkd != null ? ` · HKD ${seg.amount_hkd.toLocaleString("en-HK")}` : ""}
                  </span>
                  <span className="font-mono font-semibold text-ink">{seg.pin || "待 Admin 確認付款後發出"}</span>
                  <span className="text-[10px]">{seg.paid ? "已付／可簽到" : seg.installment_no === 1 ? "首期可先上堂；付款待確認" : "待付款"}</span>
                </li>
              ))}
            </ul>
          ) : null}

          <dl className="grid gap-2 text-sm text-emerald-950">
            <div className="flex justify-between gap-2">
              <dt className="text-emerald-800/70">學員</dt>
              <dd className="font-medium">{purchaseSummary.studentName}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-emerald-800/70">種類</dt>
              <dd>{purchaseSummary.coursePackageType}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-emerald-800/70">申報金額（待 Admin 確認）</dt>
              <dd>HKD {purchaseSummary.amountPaid}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-emerald-800/70">課程總額</dt>
              <dd>HKD {purchaseSummary.totalAmount}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-emerald-800/70">餘額</dt>
              <dd>{purchaseSummary.remainingBalance ?? "—"} 堂</dd>
            </div>
            {purchaseSummary.firstLessonCheckedIn ? (
              <div>
                <dt className="text-ink/55">今日首堂</dt>
                <dd className="font-medium text-emerald-700">已簽到，已扣 1 堂（1 小時）</dd>
              </div>
            ) : null}
          </dl>

          {mode === "staff" && purchaseSummary.studentPhone && purchaseSummary.approvedMessage ? (
            <WhatsAppButton
              href={waMeLink(
                purchaseSummary.studentPhone,
                purchaseSummary.approvedMessage
              )}
              label="WhatsApp 發 PIN 俾學生"
              className="w-full py-3 text-sm"
            />
          ) : null}

          {mode === "staff" ? (
            <Link
              href={`/admin/students/${purchaseSummary.studentId}`}
              className="block w-full rounded-md bg-ink px-4 py-3 text-center text-sm font-semibold text-white"
            >
              查看學生詳情（已開課程 · PIN）
            </Link>
          ) : (
            <Link
              href="/coach-portal?tab=students"
              className="block w-full rounded-md bg-ink px-4 py-3 text-center text-sm font-semibold text-white"
            >
              返回學員（排程／跟進）
            </Link>
          )}
          {mode === "staff" ? (
            <Link
              href="/admin/course-set"
              className="block w-full rounded-md border border-ink/20 bg-white px-4 py-2.5 text-center text-sm font-medium text-ink"
            >
              調整開課時間（選填）
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setPurchaseSummary(null);
              setMember(null);
              setStep(0);
              setPhone("");
            }}
            className="block w-full rounded-md border border-emerald-600/40 bg-white px-4 py-3 text-center text-sm font-medium text-emerald-900"
          >
            完成 · 替另一位學員報名
          </button>
          <Link href={homeHref} className="block w-full rounded-md border border-ink/15 px-4 py-2.5 text-center text-sm text-ink/80">
            返回主頁
          </Link>
        </section>
      ) : null}
    </div>
  );
}
