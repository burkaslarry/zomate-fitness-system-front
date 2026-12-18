"use client";

/**
 * [F004][S001]
 * Feature: Admin Reports & Financials
 * Step: (see Logic)
 * Logic: Admin dashboard: KPI summary and shortcuts.
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import BackendShell from "../../components/backend-shell";
import CoachCancelConfirmDialog from "../../components/coach-cancel-confirm-dialog";
import { api, formatApiError } from "../../lib/api";
import { getAuthSession } from "../../lib/auth";
import type { CoachSessionRow } from "../../lib/coach-sessions";

type Summary = Record<string, unknown>;

function summaryValue(summary: Summary, keys: string[]) {
  for (const key of keys) {
    if (typeof summary[key] === "number") return summary[key] as number;
  }
  return 0;
}

/** [F008][S007] Use Hong Kong's calendar date without depending on the device timezone. */
function hongKongToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong" }).format(new Date());
}

/** [F008][S007] Render a readable selected day in the Hong Kong timezone. */
function bookedScheduleDateLabel(day: string): string {
  if (!day) return "";
  return new Intl.DateTimeFormat("zh-HK", {
    timeZone: "Asia/Hong_Kong",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(`${day}T12:00:00+08:00`));
}

type CheckinDay = { date: string; count: number };

/** [F004][S001] Confirmation-based amounts are optional until the backend summary is available. */
type PaymentSummary = {
  date: string;
  month: string;
  confirmed_today: number;
  confirmed_this_month: number;
  pending_amount: number;
  pending_unknown_amount_count: number;
  confirmed_undated_count: number;
};

/** [F004][S001] Match attendance cards while keeping unavailable financial data distinct from zero. */
function AdminPaymentSummary({ data }: { data?: PaymentSummary }) {
  const money = new Intl.NumberFormat("en-HK", { style: "currency", currency: "HKD", currencyDisplay: "code" });
  return (
    <section aria-labelledby="payment-summary-title" className="rounded-2xl border-2 border-emerald-200/70 bg-surface p-5 shadow-sm md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="payment-summary-title" className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">收款總覽</h2>
          <p className="mt-1 text-[13px] leading-5 text-ink/70">按 Admin 確認收款日期及香港時間計算；待確認金額包含所有日期。</p>
        </div>
        <Link href="/admin/payments" className="rounded-lg border border-emerald-300/60 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-emerald-100">付款紀錄 →</Link>
      </div>
      <dl className="mt-4 space-y-2">
        {[
          { label: "本月已確認（有確認日期）", amount: data?.confirmed_this_month, date: data?.month },
          { label: "今日已確認", amount: data?.confirmed_today, date: data?.date },
          { label: "待確認總額", amount: data?.pending_amount, date: "所有日期" },
        ].map((card) => (
          <div key={card.label} className="flex flex-wrap items-baseline gap-x-2 text-base">
            <dt>{card.label}：</dt>
            <dd className="font-semibold tabular-nums">{card.amount === undefined ? "—" : money.format(card.amount)}</dd>
          </div>
        ))}
      </dl>
      {!data ? <p role="status" className="mt-3 text-xs text-ink/60">收款摘要暫未載入，可到付款紀錄查看。</p> : null}
      {data && data.pending_unknown_amount_count > 0 ? <p className="mt-3 text-xs text-amber-800">另有 {data.pending_unknown_amount_count} 筆待確認付款未填金額，未計入總額。</p> : null}
      {data && data.confirmed_undated_count > 0 ? <p className="mt-3 text-xs text-ink/60">{data.confirmed_undated_count} 筆歷史已確認付款缺少確認日期，未計入每日／每月金額。</p> : null}
    </section>
  );
}

type DashboardCard =
  | { kind: "number"; label: string; value: number; href?: string; linkLabel?: string }
  | {
      kind: "ratio";
      label: string;
      detail: string;
      unpaid: number;
      total: number;
      ratioHint: string;
      href: string;
    };

/**
 * [F008][S007]
 * Feature: Coach Session Management
 * Step: Admin homepage booked-student schedule
 * Logic: Read all coaches' confirmed session rows for any chosen Hong Kong date.
 *        The sessions endpoint omits cancelled enrollments and cancelled lesson slots.
 */
function AdminBookedSchedule() {
  const [isMaster, setIsMaster] = useState(false);
  const [checkingIn, setCheckingIn] = useState<number | null>(null);
  // [F003][S009] Serialize proxy actions while a cancellation is in flight.
  const [cancelling, setCancelling] = useState<number | null>(null);
  // [F003][S009] In-page confirmation works even when Safari suppresses native dialogs.
  const [cancelSession, setCancelSession] = useState<CoachSessionRow | null>(null);
  const [checkinMessage, setCheckinMessage] = useState("");
  const [selectedDay, setSelectedDay] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [result, setResult] = useState<{
    day: string;
    refreshKey: number;
    sessions: CoachSessionRow[];
    error: string;
  } | null>(null);

  // [F008][S007] Set today's date after mount so prerendering cannot freeze the default date.
  useEffect(() => {
    setSelectedDay(hongKongToday());
    // [F003][S010] Server auth metadata controls visibility; API enforces Master authorization.
    const syncMaster = () => setIsMaster(getAuthSession()?.isMasterAdmin === true);
    syncMaster();
    window.addEventListener("zomate_auth_session_changed", syncMaster);
    return () => window.removeEventListener("zomate_auth_session_changed", syncMaster);
  }, []);

  // [F008][S007] Ignore obsolete requests when users change dates or leave the page.
  useEffect(() => {
    if (!selectedDay) return;
    let active = true;
    api.coachSessions("all", { day: selectedDay })
      .then((data) => {
        if (!Array.isArray(data)) throw new Error("Invalid session response");
        if (!active) return;
        const sessions = (data as CoachSessionRow[])
          .filter((session) => session.session_date === selectedDay && session.coach_time_confirmed === true)
          .sort((a, b) => a.start_time.localeCompare(b.start_time)
            || (a.coach_name || "").localeCompare(b.coach_name || "")
            || a.student_name.localeCompare(b.student_name));
        setResult({ day: selectedDay, refreshKey, sessions, error: "" });
      })
      .catch(() => {
        if (active) setResult({
          day: selectedDay,
          refreshKey,
          sessions: [],
          error: "無法載入已預約學生排程，請確認網絡及登入狀態後重試。",
        });
      });
    return () => { active = false; };
  }, [selectedDay, refreshKey]);

  // [F008][S007] Never show the previous date's rows or counts while another date is loading.
  const loading = !selectedDay || result?.day !== selectedDay || result?.refreshKey !== refreshKey;
  const sessions = loading ? [] : result?.sessions ?? [];
  const error = loading ? "" : result?.error ?? "";
  const studentCount = new Set(sessions.map((session) => session.student_id)).size;

  /** [F003][S010] Confirm the selected booking and refresh attendance after a Master proxy debit. */
  async function masterCheckin(session: CoachSessionRow) {
    if (checkingIn !== null || !window.confirm(`確認替 ${session.student_name} 簽到？\n${session.session_date} ${session.start_time}–${session.end_time}\n${session.course_title}\n將按此預約正常扣堂，並記錄 Master 操作。`)) return;
    setCheckingIn(session.enrollment_id);
    setCheckinMessage("");
    try {
      await api.masterSessionCheckin(session.enrollment_id, session.session_date);
      setCheckinMessage(`已替 ${session.student_name} 簽到。`);
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setCheckinMessage(formatApiError(error));
    } finally {
      setCheckingIn(null);
    }
  }

  /** [F003][S009] Cancel the original booked date, including unchecked past sessions. */
  async function proxyCancel(session: CoachSessionRow) {
    if (checkingIn !== null || cancelling !== null) return;
    setCancelling(session.enrollment_id);
    setCheckinMessage("");
    try {
      await api.coachCancelSession(session.enrollment_id, session.original_session_date || session.session_date, { coach_id: session.coach_id ?? undefined });
      setCancelSession(null);
      setCheckinMessage(`已替 ${session.student_name} 取消這一堂。`);
      setRefreshKey(value => value + 1);
    } catch (error) { setCheckinMessage(formatApiError(error)); }
    finally { setCancelling(null); }
  }

  return (
    <section aria-labelledby="booked-schedule-title" className="rounded-2xl border-2 border-primary/25 bg-surface p-5 shadow-sm md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="booked-schedule-title" className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">已預約學生排程</h2>
          <p className="mt-1 text-[13px] leading-5 text-ink/70">全部教練 · 只顯示已確認預約 · 日期及時間以香港時間計算。</p>
        </div>
        <Link href="/admin/coach-schedule" className="rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-semibold text-ink hover:border-primary/45">查看完整課表 →</Link>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-0 text-xs font-medium text-ink/70">
          預約日期（香港）
          <input
            type="date"
            value={selectedDay}
            onChange={(event) => {
              // [F008][S007] Retain a valid selection if the native date field is cleared.
              if (event.target.value) setSelectedDay(event.target.value);
            }}
            className="mt-1 block max-w-full rounded-lg border border-ink/20 bg-canvas px-3 py-2 text-sm text-ink"
          />
        </label>
        <button type="button" onClick={() => setSelectedDay(hongKongToday())} className="rounded-lg border border-ink/15 px-3 py-2 text-sm text-ink hover:bg-canvas">今日</button>
        <button type="button" disabled={loading} onClick={() => setRefreshKey((value) => value + 1)} className="rounded-lg border border-primary/40 bg-primary/15 px-3 py-2 text-sm font-medium text-ink hover:bg-primary/25 disabled:opacity-50">{loading ? "載入中…" : error ? "重試" : "重新整理"}</button>
      </div>
      <div className="mt-4" aria-busy={loading} aria-live="polite">
        {checkinMessage && <p role="status" className="mb-3 rounded-lg border border-primary/30 bg-canvas px-3 py-2 text-sm text-ink">{checkinMessage}</p>}
        {loading ? (
          <p role="status" className="rounded-xl bg-canvas px-4 py-6 text-sm text-ink/60">正在載入已預約學生排程…</p>
        ) : error ? (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-800">{error}</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-ink/70">{bookedScheduleDateLabel(selectedDay)} · {sessions.length} 個預約 · {studentCount} 位學生</p>
            {sessions.length === 0 ? (
              <p className="rounded-xl bg-canvas px-4 py-6 text-sm text-ink/60">此日期沒有已確認的學生預約，可選其他日期或重新整理。</p>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2">
                {sessions.map((session) => (
                  <li key={`${session.enrollment_id}:${session.student_id}:${session.original_session_date || session.session_date}:${session.start_time}`} className="min-w-0 rounded-xl border border-ink/10 bg-canvas p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="break-words text-sm font-semibold text-ink">{session.student_name}</h3>
                      <span className="text-sm font-semibold tabular-nums text-ink">{session.start_time.slice(0, 5)}–{session.end_time.slice(0, 5)}</span>
                    </div>
                    <p className="mt-2 break-words text-sm text-ink/75">{session.category_name} · {session.course_title}</p>
                    <p className="mt-1 break-words text-xs text-ink/60">教練：{session.coach_name || "未指派"} · 分店：{session.branch_name || "—"}</p>
                    <p className="mt-2 text-xs text-ink/60">{session.attendance_status || "未簽到"}</p>
                    {/* [F003][S010] Same-day exception handling belongs exclusively to Master. */}
                    {isMaster && session.session_date === hongKongToday() && session.attendance_status !== "已簽到" && (
                      <button type="button" disabled={checkingIn !== null || cancelling !== null} onClick={() => void masterCheckin(session)} className="mt-3 rounded-lg border border-primary/40 bg-primary/15 px-4 py-2 text-sm font-semibold text-ink hover:bg-primary/25 disabled:opacity-50">
                        {checkingIn === session.enrollment_id ? "簽到中…" : "代簽到（Master）"}
                      </button>
                    )}
                    {/* [F003][S009] Authenticated staff can correct unchecked bookings after time has passed. */}
                    {session.attendance_status !== "已簽到" && !session.personal_block_id && <button type="button" disabled={checkingIn !== null || cancelling !== null} onClick={() => { setCheckinMessage(""); setCancelSession(session); }} className="mt-3 ml-2 min-h-11 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-800 disabled:opacity-50">{cancelling === session.enrollment_id ? "取消中…" : "代取消"}</button>}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      {/* [F003][S009] Keep API failures visible inside the confirmation rather than behind its overlay. */}
      <CoachCancelConfirmDialog open={cancelSession !== null} scope="session" studentName={cancelSession?.student_name || ""} courseTitle={cancelSession?.course_title || ""} sessionLabel={cancelSession ? `${cancelSession.session_date} ${cancelSession.start_time}–${cancelSession.end_time}` : ""} busy={cancelling !== null} error={checkinMessage} onClose={() => setCancelSession(null)} onConfirm={() => { if (cancelSession) void proxyCancel(cancelSession); }} />
    </section>
  );
}

export default function AdminPage() {
  const [summary, setSummary] = useState<Summary>({});
  const [status, setStatus] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    api
      .summary()
      .then((data) => {
        setSummary(data as Summary);
        setStatus("");
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        setStatus(
          msg.trimStart().startsWith("<!DOCTYPE") || msg.includes("<html")
            ? "無法載入後台摘要（請確認已登入，或將 NEXT_PUBLIC_API_BASE_URL 指向 FastAPI）。"
            : msg
        );
      });
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const installmentStudentsUnpaid = summaryValue(summary, ["installment_students_unpaid"]);
  const installmentStudentsTotal = summaryValue(summary, ["installment_students_total"]);
  const medicalPending = summaryValue(summary, ["medical_clearance_pending"]);
  const missingReceipts = summaryValue(summary, ["missing_receipt_registrations"]);
  const checkinsToday = summaryValue(summary, ["checkins_today"]);
  const checkinsMonth = summaryValue(summary, ["checkins_this_month"]);
  const checkinsTotal = summaryValue(summary, ["total_checkins", "checkins_total", "checkins", "checkins_count"]);
  const checkinDays = Array.isArray(summary.checkins_last_7_days)
    ? (summary.checkins_last_7_days as CheckinDay[])
    : [];
  const checkinWeekTotal = checkinDays.reduce((sum, day) => sum + (Number(day.count) || 0), 0);
  const checkinWeekMax = Math.max(1, ...checkinDays.map((day) => Number(day.count) || 0));

  const cards: DashboardCard[] = [
    {
      kind: "number",
      label: "學生總數",
      value: summaryValue(summary, ["students_total", "total_students", "students"])
    },
    {
      kind: "number",
      label: "活躍學生",
      value: summaryValue(summary, ["active_students", "students_active"]),
      href: "/admin/students?active=1",
      linkLabel: "查看活躍學生"
    },
    {
      kind: "number",
      label: "簽到總數",
      value: checkinsTotal
    },
    // [F004][S001] Fill the fourth mobile KPI slot with the actionable confirmation queue.
    {
      kind: "number",
      label: "待 Admin 確認付款",
      value: summaryValue(summary, ["pending_payment_confirmations"]),
      href: "/admin/payments?status=pending_confirmation",
      linkLabel: "查看待確認付款"
    },
    {
      kind: "ratio",
      label: "分期付款學生",
      detail: "與付款紀錄同步 · 按此查看分期付款學生",
      unpaid: installmentStudentsUnpaid,
      total: installmentStudentsTotal,
      ratioHint:
        installmentStudentsUnpaid === 0 && installmentStudentsTotal > 0
          ? "全部已付清，無需跟進"
          : "未付清學生數 · 分期學生總數",
      href: "/admin/installments"
    },
    {
      kind: "number",
      label: "PAR-Q 候補（待醫生證明）",
      value: medicalPending,
      href: "/admin/students?medical_pending=1",
      linkLabel: "查看候補名單"
    },
    {
      kind: "number",
      label: "缺收據報名",
      value: missingReceipts,
      href: "/admin/payments?status=missing_receipt",
      linkLabel: "查看缺收據"
    },
    {
      kind: "number",
      label: "WhatsApp 訊息（7 日）",
      value: summaryValue(summary, ["whatsapp_messages_7d", "whatsapp_messages"]),
      href: "/admin/settings/whatsapp",
      linkLabel: "WhatsApp 設定"
    }
  ];

  const onboardUrl = origin ? `${origin}/student/onboard` : "";
  const checkinUrl = origin ? `${origin}/student/checkin?from=qr` : "";
  const onboardQr = onboardUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(onboardUrl)}`
    : "";
  const checkinQr = checkinUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(checkinUrl)}`
    : "";

  async function downloadQrPdf(kind: "onboard" | "checkin") {
    try {
      const blob = await api.qrcodePdfBlob(kind, origin);
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = kind === "onboard" ? "zomate_onboarding_qrcode.pdf" : "zomate_checkin_qrcode.pdf";
      a.click();
      URL.revokeObjectURL(href);
    } catch (err) {
      setStatus(String(err));
    }
  }

  return (
    <BackendShell title="管理系統">
      <div className="mx-auto w-full max-w-7xl space-y-6">
        {status && (
          <p className="rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-2 text-sm text-ink">{status}</p>
        )}

        {/* [F004][S001] Reference dashboard hierarchy uses four readable KPI columns. */}
        <div><h2 className="text-3xl font-semibold tracking-tight">營運總覽</h2><p className="mt-2 text-sm text-ink/60">學生、課堂與收款概況</p></div>
        <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {cards.map((card) => {
            const cardClass =
              "min-h-32 rounded-2xl border border-ink/10 bg-surface p-5 sm:p-6";
            const shell = (
              <>
                <p className="text-[11px] leading-4 tracking-[0.02em] text-ink/60 sm:text-[12px]">{card.label}</p>
                {card.kind === "number" ? (
                  <p className="mt-1.5 text-[22px] font-semibold leading-none tracking-[-0.02em] text-ink sm:mt-2 sm:text-[30px]">
                    {card.value}
                  </p>
                ) : (
                  <>
                    <p className="mt-1.5 text-[22px] font-semibold tabular-nums leading-none tracking-[-0.02em] text-ink sm:mt-2 sm:text-[28px]">
                      {card.total}
                    </p>
                    <p className="mt-1 text-[12px] tabular-nums leading-5 text-ink/70 sm:text-[13px]">
                      未付清 {card.unpaid}
                      {card.unpaid === 0 && card.total > 0 ? (
                        <span className="text-emerald-700"> · 全部已付清</span>
                      ) : null}
                    </p>
                    <p className="mt-1.5 hidden text-[11px] leading-4 text-ink/55 sm:block">{card.ratioHint}</p>
                    <p className="mt-1 hidden text-[11px] leading-4 text-ink/45 sm:block">{card.detail}</p>
                    <p className="mt-1.5 flex items-center gap-1 text-[10px] font-medium text-primary sm:mt-2 sm:text-[11px]">
                      <span aria-hidden>→</span> 分期付款學生
                    </p>
                  </>
                )}
              </>
            );

            if (card.kind === "ratio") {
              return (
                <Link
                  key={card.label}
                  href={card.href}
                  className={`${cardClass} col-span-2 transition hover:border-primary/45 hover:ring-primary/20 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary xl:col-span-1`}
                >
                  {shell}
                </Link>
              );
            }

            if (card.href) {
              return (
                <Link
                  key={card.label}
                  href={card.href}
                  className={`${cardClass} transition hover:border-amber-300/60 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
                >
                  {shell}
                  <p className="mt-1.5 flex items-center gap-1 text-[10px] font-medium text-primary sm:mt-2 sm:text-[11px]">
                    <span aria-hidden>→</span>
                    <span className="sm:hidden">{card.linkLabel?.slice(0, 4) ?? "詳情"}</span>
                    <span className="hidden sm:inline">{card.linkLabel ?? "查看詳情"}</span>
                  </p>
                </Link>
              );
            }

            return (
              <article key={card.label} className={cardClass}>
                {shell}
              </article>
            );
          })}
        </section>

        <div className="grid items-start gap-5 xl:grid-cols-2"><AdminBookedSchedule /><AdminPaymentSummary data={summary.payment_summary as PaymentSummary | undefined} /></div>

        {/* [F004][S001] Primary workflows follow the reference's high-frequency shortcut row. */}
        <section className="rounded-2xl border border-ink/10 bg-surface p-6">
          <h2 className="text-xl font-semibold">高頻捷徑</h2>
          <div className="mt-5 flex flex-wrap gap-3">{[
            { href: "/register", label: "新會員入會" }, { href: "/regCourse", label: "報課收費" },
            { href: "/admin/course-set", label: "套餐開課" }, { href: "/admin/attendance/qr-console", label: "QR 中心" },
            { href: "/admin/students", label: "學生名單" }, { href: "/admin/payments", label: "付款紀錄" }
          ].map((item, index) => <Link key={item.href} href={item.href} className={`inline-flex min-h-12 items-center rounded-lg border px-5 py-3 font-semibold ${index < 2 ? "btn-primary" : "border-primary bg-primary/40 text-ink"}`}>{item.label}</Link>)}</div>
        </section>

        <section className="rounded-2xl border-2 border-sky-200/70 bg-surface p-5 shadow-sm md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">簽到次數</h2>
              <p className="mt-1 text-[13px] leading-5 text-ink/70">
                QR 簽到紀錄，按香港時間計算每日／每月次數。
              </p>
            </div>
            <Link
              href="/admin/attendance/qr-console"
              className="rounded-lg border border-sky-300/60 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-sky-100"
            >
              QR 簽到中心 →
            </Link>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-ink/10 bg-canvas p-3 sm:p-4">
              <dt className="text-[11px] text-ink/55 sm:text-xs">每日（今日）</dt>
              <dd className="mt-1 text-[22px] font-semibold tabular-nums leading-none text-ink sm:text-[28px]">
                {checkinsToday}
              </dd>
            </div>
            <div className="rounded-xl border border-ink/10 bg-canvas p-3 sm:p-4">
              <dt className="text-[11px] text-ink/55 sm:text-xs">每月（本月）</dt>
              <dd className="mt-1 text-[22px] font-semibold tabular-nums leading-none text-ink sm:text-[28px]">
                {checkinsMonth}
              </dd>
            </div>
            <div className="rounded-xl border border-ink/10 bg-canvas p-3 sm:p-4">
              <dt className="text-[11px] text-ink/55 sm:text-xs">過去 7 日</dt>
              <dd className="mt-1 text-[22px] font-semibold tabular-nums leading-none text-ink sm:text-[28px]">
                {checkinWeekTotal}
              </dd>
            </div>
            <div className="rounded-xl border border-ink/10 bg-canvas p-3 sm:p-4">
              <dt className="text-[11px] text-ink/55 sm:text-xs">累計簽到</dt>
              <dd className="mt-1 text-[22px] font-semibold tabular-nums leading-none text-ink sm:text-[28px]">
                {checkinsTotal}
              </dd>
            </div>
          </dl>
          {checkinDays.length > 0 ? (
            <div className="mt-4">
              <p className="text-[11px] text-ink/50">過去 7 日每日簽到</p>
              <ul className="mt-2 grid grid-cols-7 items-end gap-1.5 sm:gap-2">
                {checkinDays.map((day) => {
                  const count = Number(day.count) || 0;
                  return (
                    <li key={day.date} className="flex min-w-0 flex-col items-center gap-1">
                      <span className="text-[10px] font-medium tabular-nums text-ink/70 sm:text-[11px]">{count}</span>
                      <div
                        className="w-full rounded-t bg-sky-400/80"
                        style={{ height: `${Math.max(4, (count / checkinWeekMax) * 56)}px` }}
                        title={`${day.date} · ${count} 次`}
                      />
                      <span className="text-[9px] text-ink/45 sm:text-[10px]">{day.date.slice(5)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </section>

        <section
          data-course-management-section
          className="rounded-2xl border-2 border-primary/25 bg-canvas p-5 shadow-sm md:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">Course Management</h2>
              <p className="mt-1 text-[13px] leading-5 text-ink/70">
                建立 1:1 / 1:2 課程套餐、查看教練課表、簽到 QR 與堂數 ledger。
              </p>
            </div>
            <span className="rounded-full border border-primary/40 bg-primary/15 px-3 py-1 text-xs font-medium text-black">
              {summaryValue(summary, ["courses", "courses_total", "total_courses"])} courses
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:mt-5 sm:gap-3 md:grid-cols-3">
            <Link
              href="/admin/branches"
              className="rounded-xl border border-amber-200/70 bg-amber-50/90 px-3 py-2.5 text-xs font-semibold text-ink shadow-sm ring-1 ring-ink/[0.04] hover:bg-amber-100/90 sm:px-4 sm:py-3 sm:text-sm"
            >
              分店/課堂類別管理
              <span className="mt-1 block text-[10px] font-normal leading-4 text-ink/65 sm:text-xs">分店、課堂種類</span>
            </Link>
            <Link
              href="/admin/course-set"
              className="rounded-xl border border-violet-200/70 bg-violet-50/90 px-3 py-2.5 text-xs font-semibold text-ink shadow-sm ring-1 ring-ink/[0.04] hover:bg-violet-100/90 sm:px-4 sm:py-3 sm:text-sm"
            >
              Course 套餐開課
              <span className="mt-1 block text-[10px] font-normal leading-4 text-ink/65 sm:text-xs">堂數、星期、最後一堂</span>
            </Link>
            <Link
              href="/coach/calendar"
              className="col-span-2 rounded-xl border border-sky-200/70 bg-sky-50/90 px-3 py-2.5 text-xs font-semibold text-ink shadow-sm ring-1 ring-ink/[0.04] hover:bg-sky-100/90 sm:px-4 sm:py-3 sm:text-sm md:col-span-1"
            >
              教練日程
              <span className="mt-1 block text-[10px] font-normal leading-4 text-ink/65 sm:text-xs">月曆查看課堂與簽到</span>
            </Link>
          </div>
        </section>

        <section className="rounded-2xl border-2 border-ink/10 bg-surface p-5 shadow-sm md:p-6">
          <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">QR 功能中心</h2>
          <p className="mt-1 text-[13px] leading-5 text-ink/70">
            整合 Core 1（入職）與 Core 3（簽到）流程；版面與左側選單同一暖色調。
          </p>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <article className="rounded-xl border border-ink/10 bg-canvas p-4 shadow-sm ring-1 ring-primary/10">
              <h3 className="text-[15px] font-semibold leading-6 text-ink">Core 1 · 數碼入職 QR</h3>
              <p className="mt-1 text-xs leading-5 text-ink/65">學生掃描後直接進入登記頁，系統自動派發 PIN。</p>
              {onboardQr && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={onboardQr}
                  alt="Onboarding QR"
                  width={160}
                  height={160}
                  className="mt-3 rounded-lg border border-ink/10 bg-white p-2 shadow-sm"
                />
              )}
              <button
                type="button"
                onClick={() => void downloadQrPdf("onboard")}
                className="mt-3 rounded-lg border border-ink/10 bg-primary px-4 py-2 text-sm font-medium text-black shadow-sm hover:bg-primary/90"
              >
                匯出 onboarding PDF
              </button>
            </article>
            <article className="rounded-xl border border-ink/10 bg-canvas p-4 shadow-sm ring-1 ring-primary/10">
              <h3 className="text-[15px] font-semibold leading-6 text-ink">Core 3 · 簽到 QR</h3>
              <p className="mt-1 text-xs leading-5 text-ink/65">掃碼後直接進入簽到流程（姓名搜尋 + PIN 扣堂）。</p>
              {checkinQr && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={checkinQr}
                  alt="Check-in QR"
                  width={160}
                  height={160}
                  className="mt-3 rounded-lg border border-ink/10 bg-white p-2 shadow-sm"
                />
              )}
              <button
                type="button"
                onClick={() => void downloadQrPdf("checkin")}
                className="mt-3 rounded-lg border border-ink/10 bg-primary px-4 py-2 text-sm font-medium text-black shadow-sm hover:bg-primary/90"
              >
                匯出 checkin PDF
              </button>
            </article>
          </div>
        </section>
      </div>
    </BackendShell>
  );
}
