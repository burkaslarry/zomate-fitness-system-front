/**
 * [F003][S003]
 * Feature: Coach Dashboard
 * Step: Expand personal blocks（其他事項）across calendar days for 跨日 display
 */

import { formatDateKey, parseDateKey, shiftDay } from "./coach-schedule-dates";
import type { CoachSessionRow } from "./coach-sessions";

export type PersonalBlockDto = {
  color?: string;
  id: number;
  title: string;
  notes?: string | null;
  kind?: string;
  student_phone?: string | null;
  start_at: string;
  end_at: string;
  all_day?: boolean;
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Parse API datetime as wall-clock components (HKT naive or offset). */
export function parseBlockWallClock(iso: string): {
  dateKey: string;
  hour: number;
  minute: number;
  atMidnight: boolean;
} {
  const m = iso.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/
  );
  if (m) {
    const hour = Number(m[4]);
    const minute = Number(m[5]);
    return {
      dateKey: `${m[1]}-${m[2]}-${m[3]}`,
      hour,
      minute,
      atMidnight: hour === 0 && minute === 0
    };
  }
  const d = new Date(iso);
  return {
    dateKey: formatDateKey(d),
    hour: d.getHours(),
    minute: d.getMinutes(),
    atMidnight: d.getHours() === 0 && d.getMinutes() === 0
  };
}

/** Inclusive last calendar day covered by [start, end). Midnight end → previous day. */
export function inclusiveEndDateKey(startAt: string, endAt: string): string {
  const start = parseBlockWallClock(startAt);
  const end = parseBlockWallClock(endAt);
  if (end.atMidnight && end.dateKey > start.dateKey) {
    return shiftDay(end.dateKey, -1);
  }
  return end.dateKey;
}

export function isAllDayBlock(startAt: string, endAt: string, flagged?: boolean): boolean {
  if (flagged) return true;
  const start = parseBlockWallClock(startAt);
  const end = parseBlockWallClock(endAt);
  return start.atMidnight && end.atMidnight && end.dateKey > start.dateKey;
}

function eachDateKey(from: string, to: string): string[] {
  const out: string[] = [];
  let cur = from;
  while (cur <= to) {
    out.push(cur);
    cur = shiftDay(cur, 1);
  }
  return out;
}

function clipTimesForDay(
  day: string,
  startAt: string,
  endAt: string,
  allDay: boolean
): { start_time: string; end_time: string } {
  if (allDay) {
    return { start_time: "00:00", end_time: "23:59" };
  }
  const start = parseBlockWallClock(startAt);
  const end = parseBlockWallClock(endAt);
  const startTime =
    day === start.dateKey
      ? `${pad2(start.hour)}:${pad2(start.minute)}`
      : "00:00";
  let endTime: string;
  if (day === end.dateKey && !end.atMidnight) {
    endTime = `${pad2(end.hour)}:${pad2(end.minute)}`;
  } else if (end.atMidnight && day === shiftDay(end.dateKey, -1)) {
    endTime = "23:59";
  } else if (day < end.dateKey) {
    endTime = "23:59";
  } else {
    endTime = `${pad2(end.hour)}:${pad2(end.minute)}`;
  }
  return { start_time: startTime, end_time: endTime };
}

/** Map one API personal block into one CoachSessionRow per overlapped day. */
export function personalBlockToSessionRows(b: PersonalBlockDto): CoachSessionRow[] {
  const allDay = isAllDayBlock(b.start_at, b.end_at, b.all_day);
  const start = parseBlockWallClock(b.start_at);
  const endInclusive = inclusiveEndDateKey(b.start_at, b.end_at);
  const isTrial = b.kind === "trial";
  const days = eachDateKey(start.dateKey, endInclusive);
  return days.map((day) => {
    const times = clipTimesForDay(day, b.start_at, b.end_at, allDay);
    return {
      enrollment_id: -b.id,
      student_id: 0,
      student_name: isTrial ? b.title : "其他事項",
      student_phone: b.student_phone ?? "",
      category_id: null,
      category_name: isTrial ? "試堂" : "其他事項",
      session_date: day,
      start_time: times.start_time,
      end_time: times.end_time,
      branch_name: "",
      checkin_pin: "",
      coach_time_confirmed: true,
      attendance_status: isTrial ? "試堂" : "personal",
      course_title: isTrial ? b.notes || "新學生試堂" : b.title || "其他事項",
      all_day: allDay,
      end_date: endInclusive !== start.dateKey ? endInclusive : null,
      span_start_date: start.dateKey,
      personal_block_id: b.id,
      event_color: b.color ?? "slate"
    };
  });
}

/** Month-view spanning segments for a week row (Google-style bars). */
export type SpanBar = {
  key: string;
  enrollment_id: number;
  label: string;
  startCol: number; // 0–6
  colSpan: number;
  session: CoachSessionRow;
};

export function multiDaySpanBarsForWeek(
  week: (string | null)[],
  rows: CoachSessionRow[]
): SpanBar[] {
  const weekDays = week.filter((d): d is string => !!d);
  if (weekDays.length === 0) return [];
  const weekStart = weekDays[0]!;
  const weekEnd = weekDays[weekDays.length - 1]!;

  const seen = new Set<number>();
  const bars: SpanBar[] = [];

  for (const s of rows) {
    if (s.attendance_status !== "personal" && s.attendance_status !== "試堂") continue;
    const spanStart = s.span_start_date || s.session_date;
    const spanEnd = s.end_date || s.session_date;
    if (spanEnd <= spanStart) continue; // single-day — use normal chips
    if (seen.has(s.enrollment_id)) continue;
    if (spanEnd < weekStart || spanStart > weekEnd) continue;
    seen.add(s.enrollment_id);

    const clippedStart = spanStart < weekStart ? weekStart : spanStart;
    const clippedEnd = spanEnd > weekEnd ? weekEnd : spanEnd;
    const startCol = week.findIndex((d) => d === clippedStart);
    const endCol = week.findIndex((d) => d === clippedEnd);
    if (startCol < 0 || endCol < 0) continue;
    bars.push({
      key: `${s.enrollment_id}-${weekStart}`,
      enrollment_id: s.enrollment_id,
      label: s.all_day ? s.student_name : `${s.student_name} ${s.start_time}`,
      startCol,
      colSpan: endCol - startCol + 1,
      session: { ...s, session_date: clippedStart }
    });
  }
  return bars;
}

export function isMultiDaySession(s: CoachSessionRow): boolean {
  return !!(s.end_date && s.span_start_date && s.end_date > s.span_start_date);
}

/** Avoid double-counting multi-day blocks as per-day chips in month cells. */
export function singleDayRowsForDate(rows: CoachSessionRow[], day: string): CoachSessionRow[] {
  return rows.filter((s) => {
    if (s.session_date !== day) return false;
    if (isMultiDaySession(s)) return false;
    return true;
  });
}

export function multiDayTouchesDate(rows: CoachSessionRow[], day: string): CoachSessionRow[] {
  const byId = new Map<number, CoachSessionRow>();
  for (const s of rows) {
    if (!isMultiDaySession(s)) continue;
    const start = s.span_start_date!;
    const end = s.end_date!;
    if (day >= start && day <= end) {
      byId.set(s.enrollment_id, s);
    }
  }
  return [...byId.values()];
}

export function daysBetween(from: string, to: string): number {
  const a = parseDateKey(from).getTime();
  const b = parseDateKey(to).getTime();
  return Math.round((b - a) / 86400000);
}
