/**
 * [F007][S002]
 * Feature: Backend platform (FastAPI & PostgreSQL)
 * Step: (see Logic)
 * Logic: Frontend typings mirroring API DTOs.
 */

export type MemberProfile = {
  id: number;
  hkid: string | null;
  full_name: string;
  phone: string;
  used_mobile_number?: string | null;
  email: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  emergency_contact_name: string | null;
  emergency_contact_relationship?: string | null;
  emergency_contact_phone: string | null;
  lesson_balance: number;
  coach_trial_quota_remaining?: number;
  photo_path: string | null;
  photo_url: string | null;
  signature_image_url?: string | null;
  is_active: boolean;
  current_course_package_status?: string;
  last_checkin_at?: string | null;
  created_at: string;
  medical_clearance_status?: "not_required" | "pending" | "received";
  parq_any_yes?: boolean;
  onboarding_coach_id?: number | null;
  onboarding_coach_name?: string | null;
  /** [F002][S003] Course kind chosen at /register (e.g. 新學生一對一) — coach reg-course locks this. */
  onboarding_course_category_id?: number | null;
  onboarding_course_category_name?: string | null;
};

export type MedicalClearanceHealth = {
  parq: Record<string, boolean> | null;
  parq_any_yes: boolean;
  medical_clearance_status: "not_required" | "pending" | "received";
  medical_clearance_path: string | null;
  medical_clearance_url: string | null;
};

export type InstallmentSegmentPinDto = {
  installment_no: number;
  lesson_from: number;
  lesson_to: number;
  pin: string;
  /** False until staff marks installment paid (scheduled package PIN gating). */
  paid?: boolean;
  /** Default WhatsApp reminder lesson, e.g. 9 / 19 / 29 for a 30-lesson package. */
  reminder_lesson?: number | null;
  /** HKD due for this installment tranche (when staff split total across periods). */
  amount_hkd?: number | null;
  /** [F004][S002] Uploaded receipt exists in pending state — Admin 確認付款 is allowed. */
  has_pending_payment?: boolean;
};

export type CourseCheckinPinRow = {
  course_id: number;
  course_title: string;
  branch_id?: number;
  branch_name: string;
  coach_name?: string;
  coach_id?: number;
  scheduled_start?: string;
  series_end_date?: string | null;
  checkin_pin: string;
  total_lessons?: number;
  installment_segments?: InstallmentSegmentPinDto[];
  /** [F004][S002] Periods ticked 「唔需要上傳文件」 by Admin. */
  no_upload_installment_nos?: number[];
  /** [F004][S002] Attendance on this course only — concurrent packages each keep their own count. */
  lessons_attended?: number;
  /** [F003][S007] Imported paper ledger lessons already taken (converted legacy package). */
  legacy_prior_lessons?: number;
  /** [F004][S002] Linked category ledger for imported old packages. */
  legacy_category_enrollment_id?: number | null;
  /** [F004][S002] Active category installment plan mirrored onto the old-package course card. */
  legacy_installment_plan_id?: number | null;
  /** [F004][S002] Removed package (soft delete, visible N) — kept so payment records stay readable. */
  deleted?: boolean;
};

/** Response from POST /api/trial-classes */
export type TrialClassCreateResponse = {
  id: number;
  member: MemberProfile;
  course_checkin_pins?: CourseCheckinPinRow[];
};

export type PackageDto = {
  id: number;
  name: string;
  sessions: number;
  price: number;
  active: boolean;
};

/** Mirrors GET /api/admin/course-categories rows (soft-delete flags vary by backend). */
export type CourseCategoryDto = {
  id: number;
  name: string;
  course_ratio?: "1:1" | "1:2" | null;
  deleted_at?: string | null;
  is_deleted?: boolean;
  is_active?: boolean;
  created_by_role?: string;
  created_at?: string;
};

export type CoachEnrolledStudentDto = {
  id: number;
  full_name: string;
  phone: string;
};

export type CoachDto = {
  id: number;
  full_name: string;
  phone: string;
  specialty?: string | null;
  active: boolean;
  branch_id: number | null;
  branch_name?: string | null;
  hire_date?: string | null;
  login_username?: string | null;
  enrolled_students?: CoachEnrolledStudentDto[];
  skill_category_ids?: number[];
};

export type CoachSkillsDto = {
  coach_id: number;
  course_category_ids: number[];
};

export type CoachInstallmentPeriodDto = {
  installment_no: number;
  lesson_from: number;
  lesson_to: number;
  paid: boolean;
  reminder_lesson: number | null;
};

export type CoachStudentPackageDto = {
  amount_total?: number | null;
  amount_paid?: number | null;
  enrollment_id: number;
  course_title: string;
  branch_name: string | null;
  branch_code: string | null;
  total_lessons: number;
  used_lessons: number;
  remaining_lessons: number;
  coach_time_confirmed: boolean;
  payment_status: string;
  installment_status: string;
  installment_periods?: CoachInstallmentPeriodDto[];
  next_installment_no?: number | null;
  next_reminder_lesson?: number | null;
  legacy_prior_lessons?: number;
};

export type CoachStudentCategoryDto = {
  id: number;
  category_name: string;
  total_lessons: number;
  lessons_already_taken: number;
  remaining_from_paper: number;
  scheduled_enrollment_id?: number | null;
  scheduled_once?: boolean;
};

export type CoachStudentBriefDto = {
  student_id: number;
  full_name: string;
  phone: string;
  lesson_balance: number;
  lesson_credits_available?: number;
  allowed_duration_hours?: number[];
  enrollment_count: number;
  pending_schedule: boolean;
  packages?: CoachStudentPackageDto[];
  category_packages?: CoachStudentCategoryDto[];
};

export type CoachStudentRecordDto = {
  student_id: number;
  full_name: string;
  phone: string;
  lesson_balance: number;
  lesson_credits_available?: number;
  allowed_duration_hours?: number[];
  date_of_birth?: string | null;
  /** [F008][S005] Saved onboarding basics, scoped to the authenticated coach. */
  hkid?: string | null;
  email?: string | null;
  chinese_name?: string | null;
  nickname?: string | null;
  gender?: string | null;
  health_notes?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_relationship?: string | null;
  emergency_contact_phone?: string | null;
  enrollments: {
    /** [F003][S005] Course-specific eligibility and authenticated official receipt. */
    remaining_lessons?: number;
    receipt_available?: boolean;
    amount_total?: number | null;
    amount_paid?: number | null;
    payment_records?: { reference: string; amount: number | null; paid_at: string | null; recorded_at: string | null; payment_method: string | null; status: string; receipt_id?: number | null; no_document_required?: boolean }[];
    enrollment_id: number;
    course_title: string;
    branch_id?: number | null;
    branch_name?: string | null;
    branch_code?: string | null;
    scheduled_start: string;
    scheduled_end: string;
    total_lessons: number;
    coach_time_confirmed: boolean;
    payment_status: string;
    installment_status: string;
    next_installment_no?: number | null;
    next_reminder_lesson?: number | null;
    installment_periods?: CoachInstallmentPeriodDto[];
    legacy_prior_lessons?: number;
    /** [F003][S007] Linked paper ledger id — hide matching ledger in 揀 Package. */
    legacy_category_enrollment_id?: number | null;
  }[];
  category_enrollments?: CoachStudentCategoryDto[];
  checkins: { id: number; channel: string; remarks: string | null; created_at: string }[];
  attendance: {
    id: number;
    course_id: number | null;
    course_title: string | null;
    session_calendar_date: string;
    attended_at: string;
  }[];
  receipts?: {
    id: number;
    source: string;
    amount: number | null;
    payment_method: string | null;
    note: string | null;
    file_url: string;
    created_at: string;
  }[];
};

export type CoachRemindPaymentDto = {
  ok: boolean;
  message: string;
  wa_link: string;
  logged: boolean;
};

export type CoachStudentFollowUpDto = {
  student_id: number;
  full_name: string;
  phone: string;
  courses: string;
  attendance_status: string;
  next_lesson: string;
  payment_reminder: string | null;
};

export type TrialClassKindDto = {
  id: number;
  code: string;
  label_zh: string;
  sort_order: number;
  active: boolean;
};

export type BranchDto = {
  id: number;
  name: string;
  address: string;
  code: string;
  active: boolean;
  business_start_time?: string;
  business_end_time?: string;
  remarks?: string | null;
};

export type InstallmentPaymentRow = {
  id: number;
  installment_no: number;
  amount: number;
  due_date: string;
  paid_at: string | null;
  status: string;
  /** [F004][S002] Coach-uploaded proof waiting for Admin 確認付款. */
  proof_receipt_id?: number | null;
  proof_uploaded_at?: string | null;
  /** [F004][S002] Admin ticked 「唔需要上傳文件」 — confirm allowed without a proof. */
  no_document_required?: boolean;
};

export type InstallmentPlanRow = {
  id: number;
  total_installments: number;
  status: string;
  created_at: string;
  payments: InstallmentPaymentRow[];
};

/** [F002][S003] 1-on-2 shared package — payment on primary A; B read-only mirror. */
export type CategoryDuoMeta = {
  group_id: number;
  role: "primary" | "partner";
  read_only: boolean;
  primary_student_id: number;
  primary_student_name: string;
  primary_student_hkid?: string | null;
  primary_student_phone?: string | null;
  partner_student_id: number;
  partner_student_name: string;
  partner_student_hkid?: string | null;
  partner_student_phone?: string | null;
  anchor_category_enrollment_id?: number | null;
};

export type CategoryEnrollmentRow = {
  id: number;
  course_category_id: number;
  category_name: string;
  status: string;
  total_lessons: number;
  lessons_already_taken?: number;
  remaining_from_paper?: number;
  started_at: string;
  installment_plans?: InstallmentPlanRow[];
  duo?: CategoryDuoMeta | null;
  /** [F002][S003] Shown on student B — data from A's ledger, not a second editable row. */
  duo_mirrored?: boolean;
};

/** [F004][S008] One due period inside a course or category installment plan. */
export type InstallmentLedgerPeriod = {
  /** [F004][S008] Confirmed partial receipts remain distinct from full period settlement. */
  received_amount?: number | null;
  outstanding_amount?: number | null;
  partially_paid?: boolean;
  installment_no: number;
  amount: number | null;
  paid: boolean;
  paid_at?: string | null;
  due_date?: string | null;
  lesson_from?: number | null;
  lesson_to?: number | null;
  /** [F004][S002] Coach-uploaded proof waiting for the Admin confirmation button. */
  proof_receipt_id?: number | null;
  pending_confirmation?: boolean;
};

/** [F004][S008] GET /api/admin/installments row — one enrollment/plan per student. */
export type InstallmentLedgerRow = {
  id: string;
  source: "course" | "category";
  source_id: number;
  student_id: number;
  student_name: string;
  student_phone: string;
  label: string;
  coach_name?: string | null;
  branch_id?: number | null;
  branch_name?: string | null;
  branch_code?: string | null;
  total_installments: number;
  paid_installments: number;
  unpaid_installments: number;
  total_amount: number | null;
  paid_amount: number | null;
  outstanding_amount: number | null;
  next_installment_no?: number | null;
  next_due_date?: string | null;
  status: "active" | "completed";
  course_enrollment_id?: number | null;
  category_enrollment_id?: number | null;
  installment_plan_id?: number | null;
  periods: InstallmentLedgerPeriod[];
};

export type InstallmentLedgerSummary = {
  students_total: number;
  students_unpaid: number;
  periods_total: number;
  periods_unpaid: number;
  periods_paid: number;
  outstanding_amount: number;
};

export type InstallmentLedgerResponse = {
  rows: InstallmentLedgerRow[];
  summary: InstallmentLedgerSummary;
};

export type PaymentRecordRow = {
  note?: string | null;
  id: string;
  record_type: "renewal" | "receipt" | "installment";
  ref_id: number;
  student_id: number;
  student_name: string;
  student_phone: string;
  amount: number | null;
  payment_method: string | null;
  /** paid = Admin 已確認；pending_confirmation = 收據／金額待 Admin 確認 */
  status: "paid" | "outstanding" | "missing_receipt" | "pending_confirmation";
  coach_id?: number | null;
  coach_name?: string | null;
  label: string;
  category_name?: string | null;
  receipt_id?: number | null;
  receipt_url?: string | null;
  /** Relative storage path under uploads/ (e.g. receipts/HKID/file.png). */
  receipt_file_path?: string | null;
  /** Authenticated download path for portal / admin (Content-Disposition attachment). */
  download_url?: string | null;
  installment_no?: number;
  installment_plan_id?: number;
  category_enrollment_id?: number;
  /** Linked CourseEnrollment for Admin 確認付款 from 付款紀錄詳情. */
  course_enrollment_id?: number | null;
  /** [F004][S002] SW / TST from renewal / course / student home branch. */
  branch_id?: number | null;
  branch_name?: string | null;
  branch_code?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
  created_at: string;
};

export type MemberFull = {
  profile: MemberProfile;
  health?: MedicalClearanceHealth;
  payment_records?: PaymentRecordRow[];
  receipts: Array<{
    id: number;
    file_url: string | null;
    amount: number | null;
    payment_method: string | null;
    note: string | null;
    source: string;
    created_at: string;
  }>;
  packages: Array<{
    id: number;
    package_id?: number | null;
    coach_id?: number | null;
    branch_id?: number | null;
    name: string;
    category_name?: string | null;
    lessons: number;
    coach: string | null;
    amount: number | null;
    payment_method: string | null;
    remarks?: string | null;
    renewal_date?: string;
    created_at: string;
  }>;
  trial_classes: Array<{
    id: number;
    type: string;
    coach_id?: number | null;
    coach_name?: string | null;
    branch_id?: number | null;
    branch_name?: string | null;
    trial_kind_id?: number | null;
    trial_kind_label_zh?: string | null;
    class_date: string;
    note: string | null;
    created_at: string;
  }>;
  activity_log: Array<{
    id: number;
    type: string;
    ref_id?: number | null;
    created_at: string;
    course_title?: string | null;
    session_date?: string | null;
  }>;
  course_checkin_pins?: CourseCheckinPinRow[];
  category_enrollments?: CategoryEnrollmentRow[];
};

export type FinanceSummary = {
  total_income: number;
  total_expense: number;
  net: number;
  txn_count: number;
  by_payment_method: Array<{ key: string; amount: number }>;
  by_branch: Array<{ key: string; amount: number }>;
  by_coach: Array<{ key: string; amount: number }>;
  daily_income: Array<{ date: string; amount: number }>;
};
