/**
 * [F008][S002]
 * Feature: Coach Session Management
 * Step: Shared session row helpers — 教練上堂 / 學生上堂 / 教練出勤 single source
 * Logic: All coach views derive from GET /api/coach/sessions rows.
 */

export type CoachSessionRow = {
  enrollment_id: number;
  /** [F008][S006] Note for this booking, not the student's other lessons. */
  booking_remark?: string;
  student_id: number;
  student_name: string;
  student_phone: string;
  coach_id?: number | null;
  coach_name?: string | null;
  category_id: number | null;
  category_name: string;
  session_date: string;
  start_time: string;
  end_time: string;
  branch_name: string;
  branch_code?: string | null;
  checkin_pin: string;
  coach_time_confirmed: boolean;
  attendance_status: string;
  course_title: string;
  /** 1-based index within the enrollment package series */
  lesson_no?: number | null;
  /** Total lessons in the enrollment package */
  total_lessons?: number | null;
  /** [F008][S005] Current balance of this package, not all student packages combined. */
  remaining_lessons?: number | null;
  /** Immutable generated lesson date used by one-session cancel/reschedule APIs. */
  original_session_date?: string | null;
  session_override?: "rescheduled" | null;
  /** [F003][S003] Personal-block / 跨日 metadata (lessons leave these unset). */
  all_day?: boolean;
  end_date?: string | null;
  span_start_date?: string | null;
  personal_block_id?: number | null;
  event_color?: string;
};

/** [F008][S005] Calendar cards show the scheduled lesson ordinal, independent of current balance. */
export function sessionBalanceLabel(session: CoachSessionRow): string | null {
  if (session.personal_block_id) return null;
  if (session.lesson_no == null || session.total_lessons == null) return "堂次未記錄";
  return `第 ${session.lesson_no}/${session.total_lessons} 堂`;
}

/** [F003][S005] Imported paper attendance belongs in the display total, never in remaining credits. */
export function packageCreditLabel(p: { remaining_lessons: number; total_lessons: number; legacy_prior_lessons?: number }) {
  return `${p.remaining_lessons}/${p.total_lessons + (p.legacy_prior_lessons ?? 0)}`;
}

export type CoachDayCourse = {
  id: number;
  title: string;
  scheduled_start: string;
  scheduled_end: string;
  coach_time_confirmed?: boolean;
  enrollments: { student_id: number; student_name: string }[];
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Build ISO local datetime for a session on its calendar date (HKT wall clock). */
export function sessionScheduledStartIso(session: CoachSessionRow): string {
  const [h, m] = session.start_time.split(":").map((x) => parseInt(x, 10) || 0);
  return `${session.session_date}T${pad2(h)}:${pad2(m)}:00`;
}

export function sessionScheduledEndIso(session: CoachSessionRow): string {
  const [h, m] = session.end_time.split(":").map((x) => parseInt(x, 10) || 0);
  return `${session.session_date}T${pad2(h)}:${pad2(m)}:00`;
}

export function groupSessionsByDate(sessions: CoachSessionRow[]): Map<string, CoachSessionRow[]> {
  const map = new Map<string, CoachSessionRow[]>();
  for (const s of sessions) {
    const list = map.get(s.session_date) ?? [];
    list.push(s);
    map.set(s.session_date, list);
  }
  for (const [, list] of map) {
    list.sort((a, b) => a.start_time.localeCompare(b.start_time) || a.student_name.localeCompare(b.student_name));
  }
  return map;
}

export function sessionCountsByDate(
  sessions: CoachSessionRow[],
  options?: { confirmedOnly?: boolean }
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const s of sessions) {
    if (options?.confirmedOnly && !s.coach_time_confirmed) continue;
    counts[s.session_date] = (counts[s.session_date] ?? 0) + 1;
  }
  return counts;
}

/** [F003][S002] Confirmed sessions on a calendar day, sorted by start time. */
export function sessionsForDay(
  sessions: CoachSessionRow[],
  day: string,
  options?: { confirmedOnly?: boolean }
): CoachSessionRow[] {
  return sessions
    .filter((s) => s.session_date === day && (!options?.confirmedOnly || s.coach_time_confirmed))
    .sort((a, b) => a.start_time.localeCompare(b.start_time) || a.student_name.localeCompare(b.student_name));
}

export const CALENDAR_CHIP_PALETTE = [
  "border-blue-200/80 bg-blue-50 text-blue-950",
  "border-emerald-200/80 bg-emerald-50 text-emerald-950",
  "border-violet-200/80 bg-violet-50 text-violet-950",
  "border-amber-200/80 bg-amber-50 text-amber-950",
  "border-rose-200/80 bg-rose-50 text-rose-950",
  "border-cyan-200/80 bg-cyan-50 text-cyan-950"
] as const;

/**
 * [F008][S007] Solid calendar block colours for Admin multi-coach board (一教練一色).
 * Index 0 leans red so a coach can land on the familiar “red = this coach” look.
 */
export const COACH_EVENT_SOLID_PALETTE = [
  "bg-rose-700 border-rose-700 text-white",
  "bg-blue-700 border-blue-700 text-white",
  "bg-emerald-700 border-emerald-700 text-white",
  "bg-violet-700 border-violet-700 text-white",
  "bg-amber-700 border-amber-700 text-white",
  "bg-cyan-800 border-cyan-800 text-white",
  "bg-orange-700 border-orange-700 text-white",
  "bg-teal-700 border-teal-700 text-white"
] as const;

/** [F008][S007] Filter chip colours — same index as COACH_EVENT_SOLID_PALETTE. */
export const COACH_FILTER_CHIP_PALETTE = [
  { idle: "border-rose-400 bg-rose-100 text-rose-950", active: "border-rose-800 bg-rose-700 font-semibold text-white ring-2 ring-rose-300" },
  { idle: "border-blue-400 bg-blue-100 text-blue-950", active: "border-blue-800 bg-blue-700 font-semibold text-white ring-2 ring-blue-300" },
  { idle: "border-emerald-400 bg-emerald-100 text-emerald-950", active: "border-emerald-800 bg-emerald-700 font-semibold text-white ring-2 ring-emerald-300" },
  { idle: "border-violet-400 bg-violet-100 text-violet-950", active: "border-violet-800 bg-violet-700 font-semibold text-white ring-2 ring-violet-300" },
  { idle: "border-amber-400 bg-amber-100 text-amber-950", active: "border-amber-800 bg-amber-700 font-semibold text-white ring-2 ring-amber-300" },
  { idle: "border-cyan-400 bg-cyan-100 text-cyan-950", active: "border-cyan-800 bg-cyan-800 font-semibold text-white ring-2 ring-cyan-300" },
  { idle: "border-orange-400 bg-orange-100 text-orange-950", active: "border-orange-800 bg-orange-700 font-semibold text-white ring-2 ring-orange-300" },
  { idle: "border-teal-400 bg-teal-100 text-teal-950", active: "border-teal-800 bg-teal-700 font-semibold text-white ring-2 ring-teal-300" }
] as const;

/** [F008][S007] Stable coach colour key — prefer id, else display name. */
export function coachColorKey(coachId?: number | null, coachName?: string | null): string {
  if (coachId != null && Number.isFinite(coachId) && coachId > 0) return `id:${coachId}`;
  return `name:${(coachName || "未指派教練").trim()}`;
}

function coachPaletteIndex(key: string, length: number): number {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (Math.imul(31, h) + key.charCodeAt(i)) | 0;
  return Math.abs(h) % length;
}

/** [F008][S007] Solid block class for a coach (calendar events). */
export function coachEventSolidClass(coachId?: number | null, coachName?: string | null): string {
  const i = coachPaletteIndex(coachColorKey(coachId, coachName), COACH_EVENT_SOLID_PALETTE.length);
  return COACH_EVENT_SOLID_PALETTE[i] ?? COACH_EVENT_SOLID_PALETTE[0];
}

/** [F008][S007] Filter chip class — idle tint / active solid matching calendar blocks. */
export function coachFilterChipClass(
  coachId: number | null | undefined,
  coachName: string,
  active: boolean
): string {
  const i = coachPaletteIndex(coachColorKey(coachId, coachName), COACH_FILTER_CHIP_PALETTE.length);
  const row = COACH_FILTER_CHIP_PALETTE[i] ?? COACH_FILTER_CHIP_PALETTE[0];
  return active ? row.active : row.idle;
}

export function calendarChipClass(studentId: number, attendanceStatus?: string): string {
  // [F003][S003] 新學生試堂 always renders red so it stands apart from enrolled lessons.
  if (attendanceStatus === "試堂") return "border-red-300/80 bg-red-100 text-red-950";
  return CALENDAR_CHIP_PALETTE[Math.abs(studentId) % CALENDAR_CHIP_PALETTE.length] ?? CALENDAR_CHIP_PALETTE[0];
}

export function calendarChipLabel(session: CoachSessionRow): string {
  const time = session.start_time.slice(0, 5);
  const name = session.student_name.trim();
  const short = name.length > 8 ? `${name.slice(0, 7)}…` : name;
  return `${time} ${short}`;
}

export function calendarCellPreview(
  sessions: CoachSessionRow[],
  day: string,
  maxVisible = 5,
  options?: { confirmedOnly?: boolean }
): { visible: CoachSessionRow[]; overflow: number; total: number } {
  const daySessions = sessionsForDay(sessions, day, options);
  return {
    visible: daySessions.slice(0, maxVisible),
    overflow: Math.max(0, daySessions.length - maxVisible),
    total: daySessions.length
  };
}

/** Map session rows on *day* into CourseOut-shaped cards for hourly calendar components. */
export function sessionsToDayCourses(sessions: CoachSessionRow[], day: string): CoachDayCourse[] {
  return sessions
    .filter((s) => s.session_date === day)
    .map((s) => ({
      id: s.enrollment_id,
      title: s.course_title,
      scheduled_start: sessionScheduledStartIso(s),
      scheduled_end: sessionScheduledEndIso(s),
      coach_time_confirmed: s.coach_time_confirmed,
      enrollments: [{ student_id: s.student_id, student_name: s.student_name }]
    }));
}

export function formatSessionLine(session: CoachSessionRow): string {
  return `${session.start_time} – ${session.end_time} · ${session.student_name} · ${session.category_name}`;
}

export function sessionRedeemedPairKey(enrollmentId: number, studentId: number): string {
  return `${enrollmentId}:${studentId}`;
}

/** WS may include session_calendar_date — match a specific lesson date on the calendar. */
export function sessionRedeemedDayKey(
  enrollmentId: number,
  studentId: number,
  sessionDate: string
): string {
  return `${enrollmentId}:${studentId}:${sessionDate}`;
}

export function sessionIsCheckedIn(
  session: CoachSessionRow,
  redeemedPairs: Set<string>
): boolean {
  if (session.attendance_status === "已簽到") return true;
  if (redeemedPairs.has(sessionRedeemedDayKey(session.enrollment_id, session.student_id, session.session_date))) {
    return true;
  }
  return redeemedPairs.has(sessionRedeemedPairKey(session.enrollment_id, session.student_id));
}
