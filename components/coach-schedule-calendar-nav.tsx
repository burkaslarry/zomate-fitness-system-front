"use client";

/** [F008][S005] Google Calendar-style day/week time grid and full month appointments. */
import { useEffect, useRef, useState } from "react";
import { formatDateKey, formatDateLabel, monthGrid, monthTitle, parseDateKey, shiftDay, shiftMonth, shiftWeek, weekDaysContaining, weekTitle } from "../lib/coach-schedule-dates";
import {
  isMultiDaySession,
  multiDaySpanBarsForWeek,
  singleDayRowsForDate
} from "../lib/coach-personal-blocks";
import { coachEventSolidClass, sessionBalanceLabel, type CoachSessionRow } from "../lib/coach-sessions";

/** [F008][S005] Reuse live package credits across calendar views; private items have no balance. */
function PackageBalance({ session }: { session: CoachSessionRow }) {
  const label = sessionBalanceLabel(session);
  return label ? <span className="block text-[10px] font-semibold">{label}</span> : null;
}

export type CalendarMode = "day" | "three-day" | "week" | "month" | "agenda";
type Props = {
  selectedDay: string; mode: CalendarMode; rangeSessions: CoachSessionRow[];
  onSelectDay: (day: string) => void; onModeChange: (mode: CalendarMode) => void;
  onNavigate: (day: string) => void;
  /** [F008][S007] Admin multi-coach view labels every block with its coach. */
  showCoach?: boolean;
  /** [F008][S005] Coach phone shows week dates above the selected-day agenda. */
  mobileWeekAgenda?: boolean;
  /** [F008][S005] Phone month cells open a full selected-day page. */
  onMonthDayOpen?: (day: string) => void;
  /** [F008][S007] Staff unified calendar exposes the requested month/day/agenda views. */
  viewOptions?: ReadonlyArray<readonly [CalendarMode, string]>;
  /** [F008][S007] Compact staff month previews open a complete selected-day agenda. */
  compactMonth?: boolean;
};

/** [F008][S005] Convert a wall-clock label into minutes for stable time-grid positioning. */
function minutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/** [F008][S005] Keep overlapping lessons in separate lanes instead of hiding events. */
function eventLanes(rows: CoachSessionRow[]) {
  const ends: number[] = [];
  return rows.map(session => {
    let lane = ends.findIndex(end => end <= minutes(session.start_time));
    if (lane < 0) lane = ends.length;
    ends[lane] = minutes(session.end_time);
    return { session, lane };
  }).map(item => ({ ...item, lanes: ends.length }));
}

/**
 * [F008][S005]/[S007]
 * Stable solid appointment colours.
   * Admin multi-coach (`byCoach`): 一教練一色. Single-coach portal: uniform blue.
 * 新學生試堂 always red; 其他事項 slate.
 */
function eventClass(session: CoachSessionRow, byCoach: boolean): string {
  if (session.attendance_status === "試堂") return "bg-red-600 border-red-600 text-white";
  if (session.attendance_status === "personal") return ({
    slate: "bg-slate-700 border-slate-700 text-white",
    blue: "bg-blue-700 border-blue-700 text-white",
    green: "bg-emerald-700 border-emerald-700 text-white",
    purple: "bg-violet-700 border-violet-700 text-white",
    orange: "bg-amber-700 border-amber-700 text-white",
    pink: "bg-pink-700 border-pink-700 text-white",
    red: "bg-red-600 border-red-600 text-white",
  }[session.event_color ?? "slate"] ?? "bg-slate-700 border-slate-700 text-white");
  if (byCoach) return coachEventSolidClass(session.coach_id, session.coach_name);
  return "bg-blue-700 border-blue-700 text-white";
}

function detailDateLabel(s: CoachSessionRow): string {
  if (s.all_day && s.span_start_date && s.end_date && s.end_date > s.span_start_date) {
    return `${s.span_start_date} → ${s.end_date} · 全天`;
  }
  if (s.all_day) return `${s.session_date} · 全天`;
  if (s.span_start_date && s.end_date && s.end_date > s.span_start_date) {
    return `${s.span_start_date} ${s.start_time} → ${s.end_date} ${s.end_time}`;
  }
  return `${s.session_date} · ${s.start_time}–${s.end_time}`;
}

/**
 * [F008][S005]
 * Feature: Coach schedule calendar
 * Step: Compact day / 3-day / week time grid (Google Calendar density)
 * Logic: Shorter hour rows + denser event chips so more of the day fits on screen.
 */
/** px per hour on day/week grids — denser than the previous 72px row. */
const HOUR_PX = 48;
const PX_PER_MIN = HOUR_PX / 60;
const TIME_GUTTER_PX = 44;

/** [F008][S005] One shared appointment source powers every calendar view and detail popup. */
export default function CoachScheduleCalendarNav({ selectedDay, mode, rangeSessions, onSelectDay, onModeChange, onNavigate, showCoach = false, mobileWeekAgenda = false, onMonthDayOpen, viewOptions, compactMonth = false }: Props) {
  const [detail, setDetail] = useState<CoachSessionRow | null>(null);
  const timeGridRef = useRef<HTMLDivElement>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const today = formatDateKey(new Date());
  const days = mode === "day" ? [selectedDay] : mode === "three-day" ? [selectedDay, shiftDay(selectedDay, 1), shiftDay(selectedDay, 2)] : weekDaysContaining(selectedDay);
  const rows = rangeSessions.filter(s => s.coach_time_confirmed).sort((a,b) => a.session_date.localeCompare(b.session_date) || a.start_time.localeCompare(b.start_time));
  /** [F008][S007] A date click opens all filtered events for that date without truncation. */
  function openDayAgenda(day: string) { onSelectDay(day); onModeChange("agenda"); }
  const agendaRows = rows.filter(s => compactMonth ? s.session_date === selectedDay : s.session_date.startsWith(selectedDay.slice(0, 7)));
  const timed = rows.filter(s => days.includes(s.session_date) && !s.all_day);
  const allDayByDay = (day: string) => rows.filter(s => s.session_date === day && s.all_day);
  const firstHour = Math.min(8, ...timed.map(s => Math.floor(minutes(s.start_time) / 60)));
  const lastHour = Math.max(21, ...timed.map(s => Math.ceil(minutes(s.end_time) / 60)));
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i);
  const height = (lastHour - firstHour) * HOUR_PX;
  const firstAppointment = timed.length ? Math.min(...timed.map(s => minutes(s.start_time))) : firstHour * 60;
  // [F008][S005] Open on today's current time (one hour of context), else near the first lesson.
  useEffect(() => {
    if (!timeGridRef.current) return;
    const showsToday = mode === "day"
      ? selectedDay === today
      : mode === "three-day"
        ? [selectedDay, shiftDay(selectedDay, 1), shiftDay(selectedDay, 2)].includes(today)
        : weekDaysContaining(selectedDay).includes(today);
    const now = new Date();
    const anchor = showsToday ? now.getHours() * 60 + now.getMinutes() : firstAppointment;
    timeGridRef.current.scrollTop = Math.max(0, (anchor - firstHour * 60 - 60) * PX_PER_MIN);
  }, [mode, selectedDay, firstAppointment, firstHour, today]);
  const title = mode === "day" || (compactMonth && mode === "agenda") ? formatDateLabel(selectedDay) : mode === "three-day" ? `${parseDateKey(selectedDay).toLocaleDateString('zh-HK',{month:'numeric',day:'numeric'})} – ${parseDateKey(shiftDay(selectedDay, 2)).toLocaleDateString('zh-HK',{month:'numeric',day:'numeric'})}` : mode === "week" ? weekTitle(selectedDay) : monthTitle(selectedDay);
  /** [F008][S005] Navigation advances exactly one visible period. */
  function navigate(delta: number) {
    onNavigate(mode === "day" || (compactMonth && mode === "agenda") ? shiftDay(selectedDay, delta) : mode === "three-day" ? shiftDay(selectedDay, delta * 3) : mode === "week" ? shiftWeek(selectedDay, delta) : shiftMonth(`${selectedDay.slice(0, 7)}-01`, delta));
  }
  /** [F008][S005] Expose full details without losing the selected calendar period. */
  function open(session: CoachSessionRow) { onSelectDay(session.session_date); setDetail(session); }
  return <div className="space-y-3 bg-white sm:bg-surface" aria-label="教練排程日曆">
    {mobileWeekAgenda && <div className="grid grid-cols-2 rounded-full bg-slate-200 p-1" aria-label="課堂週月檢視">{([['week', '週'], ['month', '月']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value} onClick={() => onModeChange(value)} className={`min-h-11 rounded-full border-0 text-base ${mode === value ? "bg-white font-bold text-ink shadow-sm" : "bg-transparent text-ink/55"}`}>{label}</button>)}</div>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className={mobileWeekAgenda ? "grid w-full grid-cols-[44px_1fr_44px] items-center gap-1" : "flex w-full min-w-0 items-center gap-1 sm:w-auto"}>
        <button type="button" onClick={() => onNavigate(today)} className={mobileWeekAgenda ? "col-start-2 row-start-2 mx-auto min-h-11 rounded-full border-0 bg-slate-200 px-4 text-sm" : "min-h-10 rounded-lg border border-ink/20 px-3 text-sm"}>今天</button>
        <button type="button" aria-label={compactMonth && mode === "week" ? "上一週" : "上一段"} onClick={() => navigate(-1)} className={mobileWeekAgenda ? "col-start-1 row-start-1 min-h-11 border-0 bg-transparent text-2xl" : "min-h-10 rounded-lg border border-ink/15 px-3"}>{compactMonth && mode === "week" ? "上一週" : "‹"}</button>
        <button type="button" aria-label={compactMonth && mode === "week" ? "下一週" : "下一段"} onClick={() => navigate(1)} className={mobileWeekAgenda ? "col-start-3 row-start-1 min-h-11 border-0 bg-transparent text-2xl" : "min-h-10 rounded-lg border border-ink/15 px-3"}>{compactMonth && mode === "week" ? "下一週" : "›"}</button>
        {mobileWeekAgenda ? <p className="col-start-2 row-start-1 text-center text-lg font-bold">{title}</p> : <button type="button" aria-label="展開迷你月曆" aria-expanded={monthOpen} onClick={() => setMonthOpen(!monthOpen)} className="min-h-11 min-w-0 flex-1 border-0 bg-transparent px-1 shadow-none text-left text-sm font-semibold">{title} <span aria-hidden="true">{monthOpen ? "▴" : "▾"}</span></button>}
      </div>
      {!mobileWeekAgenda && <div className="flex w-full rounded-xl border border-ink/15 bg-canvas p-1 sm:w-auto" aria-label="日曆檢視">
        {(viewOptions ?? ([['agenda','行程'],['day','日'],['three-day','3 日'],['week','週'],['month','月']] as const)).map(([value,label]) =>
          <button key={value} type="button" aria-pressed={mode === value} onClick={() => onModeChange(value)} className={`min-h-10 flex-1 rounded-lg px-3 text-sm font-semibold ${mode === value ? 'bg-primary text-black' : 'border-transparent bg-transparent text-ink/60 shadow-none'}`}>{label}</button>)}
      </div>}
    </div>
    {/* [F008][S005] Expandable month picker shares the loaded appointment range; no synthetic events. */}
    {monthOpen && <div aria-label="迷你月曆" className="rounded-xl border border-ink/10 p-2">
      <div className="mb-2 flex items-center justify-between"><button type="button" aria-label="迷你月曆上個月" className="h-11 w-11" onClick={() => onNavigate(shiftMonth(`${selectedDay.slice(0,7)}-01`, -1))}>‹</button><p className="text-sm font-semibold">{monthTitle(selectedDay)}</p><button type="button" aria-label="迷你月曆下個月" className="h-11 w-11" onClick={() => onNavigate(shiftMonth(`${selectedDay.slice(0,7)}-01`, 1))}>›</button></div>
      <div className="grid grid-cols-7 text-center text-xs text-ink/55">{['一','二','三','四','五','六','日'].map(d => <span key={d}>{d}</span>)}</div>
      {monthGrid(selectedDay).map((week,i) => <div key={i} className="grid grid-cols-7">{week.map((day,j) => day ? <button key={day} type="button" aria-label={formatDateLabel(day)} aria-pressed={day === selectedDay} onClick={() => onSelectDay(day)} className="flex min-h-11 flex-col items-center justify-center gap-1 border-0 bg-transparent p-0 shadow-none">
        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs ${day === selectedDay ? 'bg-primary font-bold text-black' : day === today ? 'bg-primary/20' : ''}`}>{parseDateKey(day).getDate()}</span>
        <span className="flex h-1 gap-0.5" aria-hidden="true">{rows.filter(s => s.session_date === day).slice(0,3).map(s => <span key={s.enrollment_id} className={`h-1 w-1 rounded-full border ${eventClass(s, showCoach)}`} />)}</span>
      </button> : <span key={`blank-${j}`} />)}</div>)}
    </div>}
    {!mobileWeekAgenda && <p className="text-xs text-ink/60">只顯示教練已確認嘅逐堂排程；點課堂查看完整資料。已簽到課堂已鎖定。</p>}
    {compactMonth && mode !== "month" && <p role="status" className="text-sm font-semibold text-black">{formatDateLabel(selectedDay)} · 共 {rows.filter(s => s.session_date === selectedDay).length} 項事項</p>}
    {/* [F008][S005] Coach lessons use date selection and daily cards at every viewport width. */}
    {mobileWeekAgenda && mode === "week" && <div className="grid grid-cols-7 gap-1 rounded-2xl bg-canvas p-2" aria-label="本週日期">{days.map(day => <button key={day} type="button" aria-pressed={day === selectedDay} onClick={() => onSelectDay(day)} className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border-0 px-0 text-sm ${day === selectedDay ? "bg-primary font-bold text-black" : "bg-transparent text-ink/65"}`}><span>{parseDateKey(day).toLocaleDateString("zh-HK", { weekday: "narrow" })}</span><strong className="text-lg">{parseDateKey(day).getDate()}</strong><span className="text-[10px]">{rows.filter(s => s.session_date === day && !s.personal_block_id).length} 堂</span></button>)}</div>}
    <div className={mobileWeekAgenda && mode !== "month" ? "hidden" : ""}>
    {mode === "agenda" ? <section aria-label="行程清單" className="space-y-5 py-2">
      {/* [F008][S005] Chronological month agenda retains full names and every appointment. */}
      {agendaRows.length === 0 && <p className="py-8 text-center text-sm text-ink/55">{compactMonth ? "當日暫無事項" : "本月暫無已排課堂"}</p>}
      {Array.from(new Set(agendaRows.map(s => s.session_date))).map(day => <section key={day} aria-label={formatDateLabel(day)} className="flex items-start gap-3">
        <button type="button" onClick={() => { onSelectDay(day); onModeChange('day'); }} className="sticky top-0 flex w-12 shrink-0 flex-col items-center gap-1 border-0 bg-transparent p-0 text-xs shadow-none"><span>{parseDateKey(day).toLocaleDateString('zh-HK',{weekday:'short'})}</span><strong className={`flex h-10 w-10 items-center justify-center rounded-full text-xl ${day === today ? 'bg-primary text-black' : ''}`}>{parseDateKey(day).getDate()}</strong></button>
        <div className="min-w-0 flex-1 space-y-2">{rows.filter(s => s.session_date === day).map(s => <button type="button" key={`${s.enrollment_id}-${s.session_date}`} onClick={() => open(s)} className={`block min-h-20 w-full rounded-xl border p-3 text-left ${eventClass(s, showCoach)}`}><strong className="block break-words text-base">{s.student_name}</strong>{showCoach && s.coach_name ? <span className="block break-words text-xs opacity-90">{s.coach_name}</span> : null}<span className="block text-sm tabular-nums">{s.all_day ? "全天" : `${s.start_time}–${s.end_time}`}{isMultiDaySession(s) ? " · 跨日" : ""}</span><span className="block break-words text-xs">{s.course_title} · {s.branch_name}</span><span className="text-xs">{s.attendance_status}</span></button>)}</div>
      </section>)}
    </section> : mode === "month" ? <div className="space-y-3">
      {/* [F008][S005] Month grid + [F003][S003] 跨日 spanning bars for personal blocks. */}
      <div aria-label="完整月曆" className="overflow-hidden rounded-xl border border-ink/15">
      <div className="w-full min-w-0">
        <div className="grid grid-cols-7 border-b border-ink/10 bg-canvas text-center text-xs">{['一','二','三','四','五','六','日'].map(d => <div key={d} className="min-w-0 py-2"><span className="sm:hidden">{d}</span><span className="hidden sm:inline">星期{d}</span></div>)}</div>
        {monthGrid(selectedDay).map((week,i) => {
          const spanBars = multiDaySpanBarsForWeek(week, rows);
          return (
            <div key={i} className="relative border-b border-ink/10">
              <div className="grid grid-cols-7">
                {week.map((day,j) => {
                  const dayRows = day ? (compactMonth ? rows.filter(s => s.session_date === day) : singleDayRowsForDate(rows, day)) : [];
                  return (
                    <div key={day ?? `blank-${j}`} onClickCapture={(event) => {
                      // [F008][S005] Every tap inside a coach phone date cell opens that day's events.
                      if (day && onMonthDayOpen && window.matchMedia("(max-width: 639px)").matches) {
                        event.preventDefault(); event.stopPropagation(); onMonthDayOpen(day);
                      }
                    }} className={`relative min-h-[105px] min-w-0 overflow-hidden border-r border-ink/10 p-0.5 sm:min-h-28 sm:p-1 ${day === selectedDay ? 'bg-orange-200 ring-2 ring-inset ring-orange-700' : ''}`}>
                      {day && <>
                        {/* [F008][S005] Full-cell date target sits behind independent event buttons. */}
                        <button type="button" aria-label={formatDateLabel(day)} aria-pressed={day === selectedDay} onClick={() => compactMonth ? openDayAgenda(day) : onSelectDay(day)} className="absolute inset-0 h-full w-full rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-800" />
                        <span aria-hidden="true" className={`pointer-events-none relative mb-1 flex h-7 w-7 items-center justify-center rounded-full text-xs ${day === selectedDay ? 'bg-orange-800 font-bold text-white' : day === today ? 'bg-primary font-bold' : ''}`}>{parseDateKey(day).getDate()}</span>
                        {compactMonth && <span className="pointer-events-none relative mb-1 block text-[10px] font-semibold text-black">{dayRows.length} 項</span>}
                        <div className="pointer-events-none relative sm:hidden [&_button]:pointer-events-auto">
                          {dayRows.slice(0,3).map(s => <button type="button" key={`${s.enrollment_id}-${s.session_date}`} aria-label={`${s.start_time} ${s.student_name} ${s.course_title}`} onClick={() => open(s)} className={`mb-0.5 block w-full min-w-0 overflow-hidden rounded border px-0.5 py-0.5 text-left text-[9px] leading-tight ${eventClass(s, showCoach)}`}>
                            {/* [F003][S003] Mobile month prioritizes names/private text over lesson ordinals. */}
                            <span className="block font-semibold">{s.all_day ? "全天" : s.start_time}</span>
                            <span className="block break-words whitespace-normal">{s.attendance_status === "personal" ? s.course_title : s.student_name}</span>
                          </button>)}
                          {dayRows.length > 3 ? <button type="button" aria-label={`${formatDateLabel(day)}全部課堂`} onClick={() => compactMonth ? openDayAgenda(day) : onSelectDay(day)} className="block w-full py-1 text-center text-[9px] font-semibold text-black">+{dayRows.length-3} · 查看全部</button> : null}
                        </div>
                        <div className="pointer-events-none relative hidden sm:block [&_button]:pointer-events-auto">{(compactMonth ? dayRows.slice(0, 3) : dayRows).map(s => <button type="button" key={`${s.enrollment_id}-${s.session_date}`} onClick={() => open(s)} className={`mb-1 block w-full min-w-0 rounded border p-1 text-left text-[11px] ${eventClass(s, showCoach)}`}>
                          <strong className="block">{s.all_day ? "全天" : `${s.start_time}–${s.end_time}`}</strong><span className="block break-words">{s.student_name}</span><span className="block break-words">{s.course_title}</span><span>{s.attendance_status}</span>
                        </button>)}{compactMonth && dayRows.length > 3 && <button type="button" onClick={() => openDayAgenda(day)} className="min-h-11 w-full whitespace-nowrap border-0 bg-transparent px-1 text-xs font-semibold text-black">+{dayRows.length - 3} · 查看全部</button>}</div>
                      </>}
                    </div>
                  );
                })}
              </div>
              {!compactMonth && spanBars.length > 0 ? (
                <div className="pointer-events-none absolute inset-x-0 top-8 space-y-0.5 px-0.5" aria-label="跨日事項">
                  {spanBars.map((bar) => (
                    <div key={bar.key} className="grid grid-cols-7">
                      <button
                        type="button"
                        onClick={() => open(bar.session)}
                        className={`pointer-events-auto mx-0.5 truncate rounded border px-1 py-0.5 text-left text-[9px] font-semibold leading-tight sm:text-[11px] ${eventClass(bar.session, showCoach)}`}
                        style={{ gridColumn: `${bar.startCol + 1} / span ${bar.colSpan}` }}
                        title={bar.label}
                      >
                        {bar.session.all_day ? bar.session.student_name : bar.label}
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      </div>
      {!compactMonth && <section aria-label="月曆當日課堂" className="space-y-2 rounded-xl border border-ink/15 bg-surface p-3 sm:hidden">
        <h3 className="text-sm font-semibold">{formatDateLabel(selectedDay)}</h3>
        {rows.filter(s => s.session_date === selectedDay).length === 0 ? <p className="py-3 text-sm text-ink/55">此日暫無已排課堂</p> : rows.filter(s => s.session_date === selectedDay).map(s => <button type="button" key={`${s.enrollment_id}-${s.session_date}`} onClick={() => open(s)} className={`flex min-h-16 w-full items-start gap-3 rounded-lg border p-3 text-left ${eventClass(s, showCoach)}`}>
          <span className="shrink-0 text-xs font-semibold tabular-nums">{s.all_day ? "全天" : <>{s.start_time}<br />{s.end_time}</>}</span><span className="min-w-0"><strong className="block break-words text-sm">{s.student_name}</strong>{showCoach && s.coach_name ? <span className="block break-words text-xs opacity-90">{s.coach_name}</span> : null}<span className="block break-words text-xs">{s.course_title}</span><span className="text-xs">{isMultiDaySession(s) ? "跨日 · " : ""}{s.attendance_status}</span><PackageBalance session={s} /></span>
        </button>)}
      </section>}
    </div> : <div ref={timeGridRef} className="max-h-[min(720px,78svh)] overflow-auto overscroll-contain rounded-xl border border-ink/15" aria-label={mode === 'day' ? '每日時間表' : mode === 'three-day' ? '三日時間表' : '每週時間表'}>
      {/* [F008][S005] Compact hour rows (~48px) + tighter date headers; week still scrolls sideways. */}
      <div style={{ minWidth: mode === 'week' ? 720 : 0 }}>
        <div className="sticky top-0 z-20 grid border-b border-ink/15 bg-white sm:bg-surface" style={{gridTemplateColumns:`${TIME_GUTTER_PX}px repeat(${days.length}, minmax(0,1fr))`}}>
          <div aria-label="固定時間欄標題" className="sticky left-0 z-30 bg-white px-1 py-1.5 text-center text-[9px] leading-tight text-ink/45 sm:bg-surface">HKT</div>
          {days.map(day => (
            <button
              type="button"
              key={day}
              onClick={() => onSelectDay(day)}
              className={`rounded-none border-0 border-l border-ink/10 bg-transparent px-0.5 py-1 text-[10px] shadow-none ${day === today ? 'font-bold text-primary' : 'text-ink/70'}`}
            >
              <span className="block leading-none">{parseDateKey(day).toLocaleDateString('zh-HK',{weekday:'narrow'})}</span>
              <strong className={`mx-auto mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-sm ${day === today ? 'bg-primary text-black' : 'font-semibold text-ink'}`}>{parseDateKey(day).getDate()}</strong>
            </button>
          ))}
        </div>
        {/* [F003][S003] All-day / 跨日 strip above the hourly grid. */}
        {days.some((day) => allDayByDay(day).length > 0) ? (
          <div className="grid border-b border-ink/10 bg-canvas/60" style={{gridTemplateColumns:`${TIME_GUTTER_PX}px repeat(${days.length}, minmax(0,1fr))`}} aria-label="全天事項">
            <div className="sticky left-0 z-10 bg-canvas px-1 py-1 text-center text-[9px] text-ink/45">全天</div>
            {days.map((day) => (
              <div key={`allday-${day}`} className="min-h-8 space-y-0.5 border-l border-ink/10 p-0.5">
                {allDayByDay(day).map((s) => (
                  <button
                    type="button"
                    key={`allday-${s.enrollment_id}-${day}`}
                    onClick={() => open(s)}
                    className={`block w-full truncate rounded border px-1 py-0.5 text-left text-[9px] font-semibold ${eventClass(s, showCoach)}`}
                  >
                    {s.student_name}
                  </button>
                ))}
              </div>
            ))}
          </div>
        ) : null}
        <div className="grid" style={{gridTemplateColumns:`${TIME_GUTTER_PX}px repeat(${days.length}, minmax(0,1fr))`}}>
          {/* [F008][S005] Sticky opaque gutter remains visible while dates scroll horizontally. */}
          <div aria-label="固定時間欄" className="sticky left-0 z-10 bg-white text-[9px] tabular-nums text-ink/50" style={{height}}>
            {hours.slice(0,-1).map(h => (
              <span key={h} className="absolute right-1 -translate-y-1/2" style={{top:(h-firstHour)*HOUR_PX}}>{String(h).padStart(2,'0')}</span>
            ))}
          </div>
          {days.map(day => (
            <div key={day} className="relative border-l border-ink/10" style={{height}}>
              {hours.slice(0,-1).map(h => (
                <div key={h} className="absolute w-full border-t border-ink/10" style={{top:(h-firstHour)*HOUR_PX, height:HOUR_PX}}>
                  <div className="border-t border-dashed border-ink/5" style={{marginTop: HOUR_PX / 2}} />
                </div>
              ))}
              {eventLanes(rows.filter(s => s.session_date === day && !s.all_day)).map(({session:s,lane,lanes}) => {
                const durMin = Math.max(15, minutes(s.end_time) - minutes(s.start_time));
                const blockH = Math.max(18, durMin * PX_PER_MIN);
                const compact = blockH < 36 || mode === 'week';
                return (
                  <button
                    type="button"
                    key={`${s.enrollment_id}-${s.session_date}`}
                    onClick={() => open(s)}
                    title={`${s.start_time}–${s.end_time} ${s.student_name}${showCoach && s.coach_name ? ` · ${s.coach_name}` : ''} · ${s.course_title}`}
                    className={`absolute overflow-hidden rounded border px-0.5 text-left leading-tight shadow-sm ${compact ? 'py-0 text-[9px]' : 'py-0.5 text-[10px] sm:px-1.5 sm:text-[11px]'} ${eventClass(s, showCoach)}`}
                    style={{
                      top: (minutes(s.start_time) - firstHour * 60) * PX_PER_MIN,
                      height: blockH,
                      left: `${lane * 100 / lanes}%`,
                      width: `calc(${100 / lanes}% - 2px)`
                    }}
                  >
                    <strong className="block truncate">{compact ? `${s.start_time} ${s.student_name}` : s.student_name}</strong>
                    <PackageBalance session={s} />
                    {!compact && showCoach && s.coach_name ? <span className="block truncate opacity-90">{s.coach_name}</span> : null}
                    {!compact ? <span className="block truncate tabular-nums">{s.start_time}–{s.end_time}</span> : null}
                    {!compact && blockH >= 52 ? <span className="block truncate">{s.course_title}</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>}
    </div>
    {detail && <div className="fixed inset-0 z-[20000] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"><div role="dialog" aria-modal="true" aria-label="課堂詳情" className="max-h-[85svh] w-full space-y-3 overflow-y-auto rounded-t-2xl bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl sm:max-w-sm sm:rounded-2xl">
      <h3 className="text-lg font-semibold">{detail.student_name}</h3>{showCoach && detail.coach_name ? <p className="text-sm text-ink/70">教練：{detail.coach_name}</p> : null}<p>{detail.course_title}</p><PackageBalance session={detail} /><p>{detailDateLabel(detail)}</p><p>{detail.branch_name} · {detail.attendance_status}{detail.attendance_status === '已簽到' ? '（已鎖定）' : ''}</p><button type="button" onClick={() => setDetail(null)} className="min-h-11 w-full rounded-lg bg-primary px-5">關閉課堂詳情</button>
    </div></div>}
  </div>;
}
