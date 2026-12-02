"use client";

/**
 * [F003][S002]
 * Feature: Coach Dashboard
 * Step: Expandable selected-day agenda above the calendar
 */

import { useEffect, useRef } from "react";
import { formatDateLabel } from "../lib/coach-schedule-dates";
import { calendarChipClass, formatSessionLine, type CoachSessionRow } from "../lib/coach-sessions";
import { sessionBalanceLabel } from "../lib/coach-sessions";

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
  // [F008][S005] Phone calendar stays primary; expand lesson actions on demand.
  useEffect(() => {
    if (disclosureRef.current) disclosureRef.current.open = alwaysOpen || window.matchMedia("(min-width: 640px)").matches;
  }, [alwaysOpen]);
  const sorted = [...sessions].sort(
    (a, b) => a.start_time.localeCompare(b.start_time) || a.student_name.localeCompare(b.student_name)
  );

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
              {!isPastDay && s.attendance_status !== "已簽到" && (onReschedule || onCancel) ? (
                <div className="flex w-full gap-2 sm:w-auto">
                  {onReschedule && !s.personal_block_id ? (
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
                      {s.personal_block_id ? "移除事項" : "取消今堂"}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
