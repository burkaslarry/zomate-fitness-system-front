"use client";

/**
 * [F003][S002]
 * Feature: Coach Dashboard
 * Step: Expandable selected-day agenda above the calendar
 */

import { useEffect, useRef, useState } from "react";
import { formatDateLabel } from "../lib/coach-schedule-dates";
import { calendarChipClass, formatSessionLine, type CoachSessionRow } from "../lib/coach-sessions";
import { sessionBalanceLabel } from "../lib/coach-sessions";
import CoachBookingRemark from "./coach-booking-remark";
import LessonWhatsAppReminder from "./lesson-whatsapp-reminder";

type Props = {
  selectedDay: string;
  sessions: CoachSessionRow[];
  isPastDay: boolean;
  onReschedule?: (session: CoachSessionRow) => void;
  onCancel?: (session: CoachSessionRow) => void;
  alwaysOpen?: boolean;
};

export default function CoachScheduleDayAgenda({
  selectedDay,
  sessions,
  isPastDay,
  onReschedule,
  onCancel,
  alwaysOpen = false
}: Props) {
  const disclosureRef = useRef<HTMLDetailsElement>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  // [F008][S005] Phone calendar stays primary; expand lesson actions on demand.
  useEffect(() => {
    if (disclosureRef.current) disclosureRef.current.open = alwaysOpen || window.matchMedia("(min-width: 640px)").matches;
  }, [alwaysOpen]);
  const sorted = [...sessions].sort(
    (a, b) => a.start_time.localeCompare(b.start_time) || a.student_name.localeCompare(b.student_name)
  );

  // [F008][S005] Reference-style daily cards keep actions behind an explicit overflow control.
  if (alwaysOpen) return <section aria-label="當日課堂" className="space-y-3">
    <header className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold">{new Date(`${selectedDay}T12:00:00+08:00`).toLocaleDateString("zh-HK", { weekday: "long", timeZone: "Asia/Hong_Kong" })}</h2><p className="mt-1 text-sm text-ink/55">{selectedDay}</p></div><span className="text-sm text-ink/55">{sorted.filter(s => !s.personal_block_id).length} 堂課</span></header>
    {!sorted.length ? <p className="rounded-2xl border border-dashed border-ink/15 p-8 text-center text-sm text-ink/55">此日暫無排程 — 按 + 新增上堂時間</p> : <ul className="space-y-3">{sorted.map(s => {
      const key = `${s.enrollment_id}-${s.session_date}`;
      const attended = s.attendance_status === "已簽到";
      const personal = Boolean(s.personal_block_id);
      const status = attended ? "已出席" : s.attendance_status === "未簽到" ? "已排定" : s.attendance_status;
      return <li key={key} className={`overflow-hidden rounded-2xl border ${attended ? "border-emerald-200 bg-emerald-50" : personal ? "border-slate-200 bg-slate-100" : "border-blue-200 bg-blue-50"}`}>
        <div className="flex min-h-24 items-center gap-3 p-2">
          <div className="flex min-w-16 shrink-0 flex-col items-center rounded-xl bg-white/75 px-2 py-3 text-sm font-bold tabular-nums">{s.all_day ? "全天" : <><span>{s.start_time}</span><span className="font-normal text-ink/40">↓</span><span>{s.end_time}</span></>}</div>
          <div className="min-w-0 flex-1"><h3 className="break-words text-base font-semibold">{s.student_name}</h3><p className="mt-1 text-sm text-ink/55">{sessionBalanceLabel(s)}</p><p className="mt-1 text-sm font-semibold text-blue-900">{s.branch_code?.toUpperCase() || s.branch_name || (s.personal_block_id ? "" : "分店未記錄")}</p><p className="mt-1 truncate text-xs text-ink/50">{s.course_title}</p></div>
          <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${attended ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800"}`}>{status}</span>
          <button type="button" aria-label={`${s.student_name}課堂選項`} aria-expanded={expanded === key} onClick={() => setExpanded(expanded === key ? null : key)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-xl text-blue-700">⋯</button>
        </div>
         {/* [F003][S009] Keep past unchecked lessons cancellable; rescheduling retains its date gate. */}
         {expanded === key && <div className="space-y-2 border-t border-black/5 p-3"><p className="text-sm">{s.course_title} · {s.branch_name} · {s.attendance_status}</p>{attended ? <p className="text-sm text-ink/55">已簽到課堂已鎖定。</p> : <div className="flex gap-2">{onReschedule && !personal && !isPastDay && <button type="button" onClick={() => onReschedule(s)} className="min-h-11 flex-1 rounded-xl border border-blue-200 bg-white px-3 text-sm">改期</button>}{onCancel && (!personal || !isPastDay) && <button type="button" onClick={() => onCancel(s)} className="min-h-11 flex-1 rounded-xl border border-red-200 bg-white px-3 text-sm text-red-800">{personal ? "移除事項" : "代取消"}</button>}</div>}</div>}
        <CoachBookingRemark session={s} actionsVisible={expanded === key} />
        {!isPastDay && !personal && <div className="px-3 pb-3"><LessonWhatsAppReminder session={s} /></div>}
      </li>;
    })}</ul>}
  </section>;

  return (
    <details ref={disclosureRef} open className="group mb-4 border-b border-ink/10 pb-4">
      {/* [F003][S002] Native disclosure supports keyboard and touch without extra fetching. */}
      <summary className="mb-3 flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <div>
          <h3 className="text-sm font-semibold text-ink">{formatDateLabel(selectedDay)}</h3>
          <p className="mt-0.5 text-xs text-ink/55">
            {sorted.length > 0
              ? `${sorted.length} 位學員上堂`
              : isPastDay
                ? "此日沒有已排課程"
                : "此日暫無排程 — 按 + 新增上堂時間"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-primary group-open:hidden">展開 ▾</span>
          <span className="hidden text-xs text-primary group-open:inline">收起 ▴</span>
          {sorted.length > 0 ? (
            <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-black">
              {sorted.length} 堂
            </span>
          ) : null}
        </div>
      </summary>

      {sorted.length === 0 ? (
        <p className="rounded-xl border border-dashed border-ink/15 bg-canvas/50 px-4 py-6 text-center text-sm text-ink/45">
          {isPastDay ? "可於下方日曆查閱其他日期。" : "揀學員後按右下角 + 排程。"}
        </p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((s) => (
            <li
              key={`${s.enrollment_id}-${s.session_date}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/10 bg-surface px-3 py-2.5 shadow-sm"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex max-w-full break-words rounded-md border px-2 py-1 text-base font-semibold ${calendarChipClass(s.student_id, s.attendance_status)}`}
                  >
                    {s.student_name}
                  </span>
                  {s.attendance_status === "已簽到" ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                      已簽到
                    </span>
                  ) : null}
                  {s.session_override === "rescheduled" ? (
                    <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-medium text-sky-800">
                      已改期
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-base text-ink/70">{formatSessionLine(s)}</p>
                {sessionBalanceLabel(s) ? <p className="mt-1 text-sm font-semibold">{sessionBalanceLabel(s)}</p> : null}
                <p className="mt-0.5 text-[11px] text-ink/45">{s.course_title} · {s.attendance_status}{s.attendance_status === "已簽到" ? "（已鎖定）" : ""}</p>
              </div>
              {/* [F003][S009] Cancellation remains available for past unchecked lessons. */}
              {(!isPastDay || !s.personal_block_id) && s.attendance_status !== "已簽到" && (onReschedule || onCancel) ? (
                <div className="flex w-full gap-2 sm:w-auto">
                  {onReschedule && !s.personal_block_id && !isPastDay ? (
                    <button
                      type="button"
                      onClick={() => onReschedule(s)}
                      className="min-h-11 flex-1 shrink-0 rounded-lg border border-primary/35 bg-primary/10 px-3 py-2 text-xs font-semibold text-black sm:flex-none"
                    >
                      改期
                    </button>
                  ) : null}
                  {onCancel ? (
                    <button
                      type="button"
                      onClick={() => onCancel(s)}
                      className="min-h-11 flex-1 shrink-0 rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs font-semibold text-red-900 sm:flex-none"
                    >
                      {s.personal_block_id ? "移除事項" : "代取消"}
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div className="w-full"><CoachBookingRemark session={s} /></div>
              {!isPastDay && <LessonWhatsAppReminder session={s} />}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
