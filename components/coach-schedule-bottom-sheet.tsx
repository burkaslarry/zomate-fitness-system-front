"use client";

/**
 * [F003][S003]
 * Feature: Coach Dashboard
 * Step: Schedule bottom sheet — date, dropdown start time (15-min), duration, occupied list
 * Logic: 「其他事項」mode also supports 全天 + 結束日期（跨日）
 */

import CoachBottomSheet from "./coach-bottom-sheet";
import CoachDateStepper from "./coach-date-stepper";
import CoachSlotDurationSelect from "./coach-slot-duration-select";
import CoachStartTimeSelect from "./coach-start-time-select";
import {
  type CoachSlotDuration,
  type CoachStartMinute,
  type HourRange,
  COACH_START_HOURS,
  COACH_START_MINUTES,
  durationAllowedForCredits,
  formatHourMinute,
  slotWouldConflict,
  startSlotDecimal
} from "../lib/coach-schedule-duration";
import { compareDateKeys, isPastDay, todayDateKey } from "../lib/coach-schedule-dates";

type DayCourse = {
  id: number;
  title: string;
  scheduled_start: string;
  scheduled_end: string;
  enrollments: { student_id: number; student_name: string }[];
};

type Props = {
  open: boolean;
  studentName: string;
  courseTitle: string;
  selectedDay: string;
  minDate?: string;
  dayCourses: DayCourse[];
  occupiedRanges: HourRange[];
  startHour: number;
  startMinute: CoachStartMinute;
  durationHours: CoachSlotDuration;
  scheduling: boolean;
  /** [F008][S006] Optional note saved atomically with the student booking. */
  bookingRemark?: string;
  onBookingRemarkChange?: (value: string) => void;
  confirmLabel?: string;
  onClose: () => void;
  onDayChange: (day: string) => void;
  onStartTimeChange: (hour: number, minute: CoachStartMinute) => void;
  onDurationChange: (hours: CoachSlotDuration) => void;
  onConfirm: () => void;
  /** Re-open student / 其他事項 picker. */
  onChangeSelection?: () => void;
  maxLessonCredits?: number;
  /** [F003][S003] Enable 全天 / 結束日期 for private「其他事項」blocks. */
  personalRangeMode?: boolean;
  /** [F003][S003] Custom calendar text for a private event. */
  personalTitle?: string;
  personalColor?: string;
  onPersonalColorChange?: (value: string) => void;
  onPersonalTitleChange?: (value: string) => void;
  allDay?: boolean;
  onAllDayChange?: (value: boolean) => void;
  endDay?: string;
  onEndDayChange?: (day: string) => void;
  endHour?: number;
  endMinute?: CoachStartMinute;
  onEndTimeChange?: (hour: number, minute: CoachStartMinute) => void;
};

function formatCourseLine(c: DayCourse): string {
  const time = new Date(c.scheduled_start).toLocaleTimeString("zh-HK", {
    hour: "2-digit",
    minute: "2-digit"
  });
  const end = new Date(c.scheduled_end).toLocaleTimeString("zh-HK", {
    hour: "2-digit",
    minute: "2-digit"
  });
  const names = c.enrollments.map((e) => e.student_name).join("、");
  return `${time}–${end} · ${c.title} · ${names}`;
}

export default function CoachScheduleBottomSheet({
  open,
  studentName,
  courseTitle,
  selectedDay,
  minDate = todayDateKey(),
  dayCourses,
  occupiedRanges,
  startHour,
  startMinute,
  durationHours,
  scheduling,
  bookingRemark = "",
  onBookingRemarkChange,
  confirmLabel = "確認排程",
  onClose,
  onDayChange,
  onStartTimeChange,
  onDurationChange,
  onConfirm,
  onChangeSelection,
  maxLessonCredits,
  personalRangeMode = false,
  personalTitle = "",
  personalColor = "slate",
  onPersonalColorChange,
  onPersonalTitleChange,
  allDay = false,
  onAllDayChange,
  endDay,
  onEndDayChange,
  endHour = 10,
  endMinute = 0,
  onEndTimeChange
}: Props) {
  const resolvedEndDay = endDay && endDay >= selectedDay ? endDay : selectedDay;
  const crossDay = personalRangeMode && compareDateKeys(resolvedEndDay, selectedDay) > 0;
  const startDecimal = startSlotDecimal(startHour, startMinute);
  const endDecimal = personalRangeMode && (allDay || crossDay)
    ? startSlotDecimal(endHour, endMinute)
    : startDecimal + durationHours;

  const sameDayTimedConflict =
    !personalRangeMode || (!allDay && !crossDay)
      ? slotWouldConflict(occupiedRanges, startDecimal, durationHours)
      : false;
  const crossDayTimeInvalid =
    personalRangeMode &&
    !allDay &&
    crossDay &&
    compareDateKeys(resolvedEndDay, selectedDay) === 0 &&
    endDecimal <= startDecimal;
  const rangeEndBeforeStart =
    personalRangeMode && compareDateKeys(resolvedEndDay, selectedDay) < 0;
  const conflict =
    sameDayTimedConflict ||
    crossDayTimeInvalid ||
    rangeEndBeforeStart ||
    (maxLessonCredits != null &&
      !personalRangeMode &&
      !durationAllowedForCredits(maxLessonCredits, durationHours));

  const confirmDisabled =
    scheduling ||
    conflict ||
    isPastDay(selectedDay) ||
    selectedDay < minDate ||
    (personalRangeMode && isPastDay(resolvedEndDay));

  return (
    <CoachBottomSheet
      open={open}
      onClose={onClose}
      title={personalRangeMode ? "加入其他事項" : "揀時段排程"}
      ariaLabelledBy="coach-schedule-sheet-title"
      heightClass="h-[min(88vh,720px)] max-h-[88vh]"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-3">
          <div className="rounded-lg border border-primary/25 bg-primary/10 px-3 py-2 text-xs text-black">
            <div className="flex items-start justify-between gap-2">
              <p>
                已揀 <strong>{studentName}</strong>
                {courseTitle ? <> · {courseTitle}</> : null}
              </p>
              {onChangeSelection ? (
                <button
                  type="button"
                  onClick={onChangeSelection}
                  className="shrink-0 text-[11px] font-semibold text-primary underline"
                >
                  更換
                </button>
              ) : null}
            </div>
          </div>

          {!personalRangeMode && onBookingRemarkChange && <label className="block text-sm font-medium">Booking 備註（選填）<textarea maxLength={2000} rows={3} value={bookingRemark} onChange={e => onBookingRemarkChange(e.target.value)} className="mt-1 w-full rounded-xl border border-ink/15 p-3" placeholder="只用於今次 Booking" /></label>}
          {/* [F003][S003] Per-event palette is saved with the private calendar block. */}
          {personalRangeMode && <label className="block text-sm font-medium">事項顏色<select aria-label="事項顏色" value={personalColor} onChange={event => onPersonalColorChange?.(event.target.value)} className="ml-2 rounded-lg border p-2">
            {Object.entries({ slate: "灰色", blue: "藍色", green: "綠色", purple: "紫色", orange: "橙色", pink: "粉紅色", red: "紅色" }).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>}
          {personalRangeMode ? (
            <label className="block text-sm font-medium text-ink">
              事項內容
              <textarea
                value={personalTitle}
                onChange={(e) => onPersonalTitleChange?.(e.target.value)}
                maxLength={200}
                rows={3}
                placeholder="例如：開會、私人安排"
                className="mt-1 w-full rounded-xl border border-ink/15 bg-canvas px-3 py-2 text-sm"
              />
            </label>
          ) : null}

          {personalRangeMode ? (
            <label className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 bg-canvas px-3 py-2.5">
              <span className="text-sm font-medium text-ink">全天</span>
              <input
                type="checkbox"
                className="h-5 w-5 accent-primary"
                checked={allDay}
                onChange={(e) => onAllDayChange?.(e.target.checked)}
                aria-label="全天"
              />
            </label>
          ) : null}

          <div>
            <p className="mb-1 text-xs font-medium text-ink/70">
              {personalRangeMode ? "開始日期" : "日期"}
            </p>
            <CoachDateStepper
              value={selectedDay}
              onChange={(day) => {
                onDayChange(day);
                if (personalRangeMode && resolvedEndDay < day) {
                  onEndDayChange?.(day);
                }
              }}
              minDate={minDate}
            />
            {!personalRangeMode ? (
              <p className="mt-1.5 text-[11px] text-ink/55">
                教練首次排堂可選今日未完結時段，排堂後可於當日簽到。
              </p>
            ) : null}
          </div>

          {personalRangeMode ? (
            <div>
              <p className="mb-1 text-xs font-medium text-ink/70">結束日期</p>
              <CoachDateStepper
                value={resolvedEndDay}
                onChange={(day) => onEndDayChange?.(day < selectedDay ? selectedDay : day)}
                minDate={selectedDay}
              />
              <p className="mt-1.5 text-[11px] text-ink/55">
                結束日期可同日或跨日；跨日會在月曆顯示連續色條。
              </p>
            </div>
          ) : null}

          {!allDay ? (
            <>
              {personalRangeMode && crossDay ? (
                <div className="space-y-3 rounded-xl border border-ink/10 bg-canvas p-3">
                  <div>
                    <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-ink/50">
                      開始時間
                    </p>
                    <div className="flex gap-2">
                      <select
                        aria-label="開始時"
                        className="min-h-11 flex-1 rounded-lg border border-ink/15 bg-white px-2 text-sm"
                        value={startHour}
                        onChange={(e) =>
                          onStartTimeChange(Number(e.target.value), startMinute)
                        }
                      >
                        {COACH_START_HOURS.map((h) => (
                          <option key={h} value={h}>
                            {String(h).padStart(2, "0")} 時
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="開始分"
                        className="min-h-11 flex-1 rounded-lg border border-ink/15 bg-white px-2 text-sm"
                        value={startMinute}
                        onChange={(e) =>
                          onStartTimeChange(startHour, Number(e.target.value) as CoachStartMinute)
                        }
                      >
                        {COACH_START_MINUTES.map((m) => (
                          <option key={m} value={m}>
                            {String(m).padStart(2, "0")} 分
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-ink/50">
                      結束時間
                    </p>
                    <div className="flex gap-2">
                      <select
                        aria-label="結束時"
                        className="min-h-11 flex-1 rounded-lg border border-ink/15 bg-white px-2 text-sm"
                        value={endHour}
                        onChange={(e) =>
                          onEndTimeChange?.(Number(e.target.value), endMinute)
                        }
                      >
                        {COACH_START_HOURS.map((h) => (
                          <option key={h} value={h}>
                            {String(h).padStart(2, "0")} 時
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="結束分"
                        className="min-h-11 flex-1 rounded-lg border border-ink/15 bg-white px-2 text-sm"
                        value={endMinute}
                        onChange={(e) =>
                          onEndTimeChange?.(
                            endHour,
                            Number(e.target.value) as CoachStartMinute
                          )
                        }
                      >
                        {COACH_START_MINUTES.map((m) => (
                          <option key={m} value={m}>
                            {String(m).padStart(2, "0")} 分
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <CoachStartTimeSelect
                    startHour={startHour}
                    startMinute={startMinute}
                    durationHours={durationHours}
                    occupiedRanges={occupiedRanges}
                    onChange={onStartTimeChange}
                  />

                  <div className="rounded-xl border border-ink/10 bg-canvas p-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="min-w-[4.5rem]">
                        <p className="text-[10px] font-medium uppercase tracking-wide text-ink/50">
                          開始
                        </p>
                        <p className="text-base font-semibold tabular-nums text-black">
                          {formatHourMinute(startDecimal)}
                        </p>
                      </div>
                      <span className="text-lg text-ink/25" aria-hidden>
                        →
                      </span>
                      <div className="min-w-[4.5rem]">
                        <p className="text-[10px] font-medium uppercase tracking-wide text-ink/50">
                          結束
                        </p>
                        <p className="text-base font-semibold tabular-nums text-black">
                          {formatHourMinute(endDecimal)}
                        </p>
                      </div>
                      <div className="min-w-[6.5rem] flex-1">
                        <CoachSlotDurationSelect
                          startHour={startDecimal}
                          durationHours={durationHours}
                          occupiedRanges={occupiedRanges}
                          onChange={onDurationChange}
                          maxLessonCredits={personalRangeMode ? undefined : maxLessonCredits}
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
            </>
          ) : (
            <p className="rounded-xl border border-ink/10 bg-canvas px-3 py-2 text-xs text-ink/65">
              全天事項：{selectedDay}
              {crossDay ? ` → ${resolvedEndDay}` : ""}
            </p>
          )}

          {dayCourses.length > 0 ? (
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink/70">此日已排課程</p>
              <ul className="space-y-1.5 text-xs text-ink/75">
                {dayCourses.map((c) => (
                  <li
                    key={c.id}
                    className="rounded-lg border border-ink/10 bg-canvas/70 px-3 py-2"
                  >
                    {formatCourseLine(c)}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-ink/45">此日暫無其他已排課程。</p>
          )}
        </div>

        <div className="shrink-0 border-t border-ink/10 bg-surface px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={confirmDisabled}
            onClick={onConfirm}
            className="w-full rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-black disabled:opacity-50"
          >
            {scheduling ? "提交中…" : confirmLabel}
          </button>
        </div>
      </div>
    </CoachBottomSheet>
  );
}
