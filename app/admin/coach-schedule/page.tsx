"use client";

/**
 * [F008][S007]
 * Feature: Coach Session Management
 * Step: Admin 教練課堂排程 board
 * Logic: Google-style calendar (教練曆 parity) over GET /api/coach/sessions?all_coaches=true;
 *        multi-coach filter chips (一教練一色), overlapping lessons in lanes.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import BackendShell from "../../../components/backend-shell";
import CoachCategoryFilter from "../../../components/coach-category-filter";
import { personalBlockToSessionRows, type PersonalBlockDto } from "../../../lib/coach-personal-blocks";
import CoachScheduleCalendarNav, {
  type CalendarMode
} from "../../../components/coach-schedule-calendar-nav";
import { alertApiError, api } from "../../../lib/api";
import { getAuthSession } from "../../../lib/auth";
import {
  coachEventSolidClass,
  coachFilterChipClass,
  type CoachSessionRow
} from "../../../lib/coach-sessions";

/** [F008][S007] Resolve the selected calendar month. */
function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** [F008][S007] Load a month plus one week either side so 3-day/週 views cross months. */
function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = new Date(Date.UTC(y, m - 1, 1 - 7));
  const to = new Date(Date.UTC(y, m - 1, last + 7));
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

/** [F008][S007] Human-readable month label. */
function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${y} 年 ${m} 月`;
}

/** [F008][S007] Default to Hong Kong calendar date. */
function todayKey(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong" }).format(new Date());
}

/** [F008][S007] Unified staff calendar, shared filters and monthly lesson statistics. */
export default function AdminCoachSchedulePage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [mode, setMode] = useState<CalendarMode>("month");
  const [selectedDay, setSelectedDay] = useState(todayKey);
  const [sessions, setSessions] = useState<CoachSessionRow[]>([]);
  const [coachOptions, setCoachOptions] = useState<{ id: number; full_name: string }[]>([]);
  const [selectedCoaches, setSelectedCoaches] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [categoryIds, setCategoryIds] = useState<number[]>([]);
  const [branch, setBranch] = useState("");
  const [kind, setKind] = useState("all");
  /** [F008][S007] Keep shared filters collapsed until explicitly requested. */
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const session = getAuthSession();
    if (!session) return;
    if (session.role === "COACH") {
      window.location.replace("/coach-portal");
      return;
    }
    setAllowed(session.role === "ADMIN" || session.role === "CLERK");
  }, []);

  const month = monthOf(selectedDay);

  const loadMonth = useCallback(async () => {
    if (!month) return;
    const { from, to } = monthRange(month);
    setLoading(true);
    try {
      // [F008][S007] Merge lessons and authorized coach events; latest category names use stable IDs.
      const [rows, blocks, coaches, categories] = await Promise.all([
        api.coachSessions("all", { fromDate: from, toDate: to }),
        api.coachListPersonalBlocks({ from_date: from, to_date: to }),
        api.coaches(),
        api.publicCourseCategories()
      ]) as [CoachSessionRow[], (PersonalBlockDto & { coach_id: number })[], { id: number; full_name: string }[], { id: number; name: string }[]];
      const names = new Map(categories.map(c => [c.id, c.name]));
      setCoachOptions(coaches);
      const lessons = rows.map(row => ({
        ...row,
        category_name: names.get(row.category_id ?? -1) ?? row.category_name,
        // [F008][S007] Calendar display uses the current category; persisted package titles stay untouched.
        course_title: names.get(row.category_id ?? -1) ?? (row.category_name || row.course_title)
      }));
      const events = blocks.flatMap(block => personalBlockToSessionRows(block).map(row => ({
        ...row, coach_id: block.coach_id,
        coach_name: coaches.find(coach => coach.id === block.coach_id)?.full_name ?? "未指派教練"
      })));
      setSessions([...lessons, ...events]);
      setStatus("");
    } catch (e) {
      alertApiError(e);
      setSessions([]);
      setStatus("無法載入教練課堂排程，請確認帳號權限或 API。");
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    if (allowed) void loadMonth();
  }, [allowed, loadMonth]);

  // [F008][S007] One chip per coach; no selection = all coaches. Colour key prefers coach_id.
  const coachChips = useMemo(() => {
    const map = new Map<string, { name: string; coachId: number | null }>();
    // [F008][S007] Show the roster by default, including coaches without sessions this month.
    for (const coach of coachOptions) {
      const name = coach.full_name.trim();
      map.set(name, { name, coachId: coach.id });
    }
    for (const s of sessions) {
      const name = (s.coach_name || "未指派教練").trim();
      const existing = map.get(name);
      const id = s.coach_id != null && s.coach_id > 0 ? s.coach_id : null;
      if (!existing) {
        map.set(name, { name, coachId: id });
        continue;
      }
      if (existing.coachId == null && id != null) existing.coachId = id;
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [sessions, coachOptions]);

  // [F008][S007] All views share filters; events without branch/category remain visible under those filters.
  const branches = Array.from(new Set(sessions.map(s => s.branch_name).filter(Boolean))).sort();
  const visibleSessions = useMemo(() => sessions.filter(s =>
    (selectedCoaches.size === 0 || selectedCoaches.has((s.coach_name || "未指派教練").trim())) &&
    (!branch || s.personal_block_id || s.branch_name === branch) &&
    (!categoryIds.length || s.personal_block_id || (s.category_id != null && categoryIds.includes(s.category_id))) &&
    (kind === "all" || (kind === "lessons" ? !s.personal_block_id : kind === "trial" ? s.attendance_status === "試堂" : s.attendance_status === "personal"))
  ), [sessions, selectedCoaches, branch, categoryIds, kind]);
  const lessonSessions = visibleSessions.filter(s => !s.personal_block_id);

  const daySessions = useMemo(
    () => visibleSessions.filter((s) => !s.personal_block_id && s.session_date === selectedDay),
    [visibleSessions, selectedDay]
  );

  const dayCheckedIn = daySessions.filter((s) => s.attendance_status === "已簽到").length;
  const monthCheckedIn = lessonSessions.filter((s) => s.session_date.startsWith(month) && s.attendance_status === "已簽到").length;

  const monthCoachSummary = useMemo(() => {
    const map = new Map<string, { total: number; checkedIn: number; confirmed: number }>();
    for (const s of visibleSessions) {
      if (s.personal_block_id || !s.session_date.startsWith(month)) continue;
      const coach = (s.coach_name || "未指派教練").trim();
      const row = map.get(coach) ?? { total: 0, checkedIn: 0, confirmed: 0 };
      row.total += 1;
      if (s.attendance_status === "已簽到") row.checkedIn += 1;
      if (s.coach_time_confirmed) row.confirmed += 1;
      map.set(coach, row);
    }
    return Array.from(map.entries())
      .map(([coach, stats]) => ({ coach, ...stats }))
      .sort((a, b) => b.total - a.total || a.coach.localeCompare(b.coach));
  }, [visibleSessions, month]);

  /** [F008][S007] Toggle coach selection without changing date or view. */
  function toggleCoach(name: string) {
    setSelectedCoaches((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  if (allowed === false) {
    return (
      <BackendShell title="學生課堂與教練排程">
        <p className="text-sm text-ink/70">此頁面僅供職員帳號使用。</p>
      </BackendShell>
    );
  }

  return (
    <BackendShell title="學生課堂與教練排程">
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-ink sm:text-2xl">學生課堂與教練排程</h2>
            <p className="mt-1 text-sm text-ink/65">
              同一日曆查看學生課堂、試堂及教練其他事項；月、日及排程共用篩選。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/coach/attendance" className="min-h-11 rounded-md border border-ink/15 px-3 py-3 text-sm">出勤明細／匯出</Link>
            <button type="button" disabled={loading} onClick={() => void loadMonth()} className="min-h-11 rounded-md border border-ink/15 px-3 text-sm disabled:opacity-50">{loading ? "載入中…" : "重新整理"}</button>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-ink/10 bg-surface p-3 shadow-sm sm:p-4">
            <dt className="text-[11px] text-ink/55 sm:text-xs">每日（{selectedDay || "—"}）</dt>
            <dd className="mt-1 text-[22px] font-semibold tabular-nums leading-none text-ink sm:text-[28px]">
              {daySessions.length}
            </dd>
            <p className="mt-1 text-[11px] text-ink/45">已簽到 {dayCheckedIn} 堂</p>
          </div>
          <div className="rounded-xl border border-ink/10 bg-surface p-3 shadow-sm sm:p-4">
            <dt className="text-[11px] text-ink/55 sm:text-xs">每月（{month || "—"}）</dt>
            <dd className="mt-1 text-[22px] font-semibold tabular-nums leading-none text-ink sm:text-[28px]">
              {lessonSessions.filter((s) => s.session_date.startsWith(month)).length}
            </dd>
            <p className="mt-1 text-[11px] text-ink/45">已簽到 {monthCheckedIn} 堂</p>
          </div>
          <div className="rounded-xl border border-ink/10 bg-surface p-3 shadow-sm sm:p-4">
            <dt className="text-[11px] text-ink/55 sm:text-xs">本月教練</dt>
            <dd className="mt-1 text-[22px] font-semibold tabular-nums leading-none text-ink sm:text-[28px]">
              {monthCoachSummary.length}
            </dd>
          </div>
          <div className="rounded-xl border border-ink/10 bg-surface p-3 shadow-sm sm:p-4">
            <dt className="text-[11px] text-ink/55 sm:text-xs">本月未簽到</dt>
            <dd className="mt-1 text-[22px] font-semibold tabular-nums leading-none text-ink sm:text-[28px]">
              {Math.max(
                0,
                lessonSessions.filter((s) => s.session_date.startsWith(month)).length - monthCheckedIn
              )}
            </dd>
          </div>
        </dl>

        {/* [F008][S007] Coach selection stays visible beside the collapsed advanced filters. */}
        <div className="flex items-start gap-3">
        <button type="button" aria-expanded={filtersOpen} aria-controls="schedule-filters" onClick={() => setFiltersOpen(!filtersOpen)} className="min-h-11 shrink-0 rounded-lg border border-ink/15 bg-surface px-4 py-2 text-sm font-semibold">
          {filtersOpen ? "收起篩選" : "篩選"}
        </button>
        <section aria-label="教練篩選" className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink/45">揀教練（可多選）</p>
            <p className="text-xs text-ink/45">
              {loading ? "載入中…" : `${monthLabel(month)} · ${visibleSessions.length} 堂`}
            </p>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={selectedCoaches.size === 0}
              onClick={() => setSelectedCoaches(new Set())}
              className={`min-h-11 rounded-full border px-3 py-2 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink ${
                selectedCoaches.size === 0
                  ? "border-ink bg-ink/90 font-semibold text-white ring-2 ring-ink shadow-[0_0_12px_rgba(120,90,75,0.65)]"
                  : "border-ink/15 bg-canvas text-ink/70"
              }`}
            >
              全部教練
            </button>
            {coachChips.map(({ name, coachId }) => {
              const active = selectedCoaches.has(name);
              return (
                <button
                  key={name}
                   type="button"
                   aria-pressed={active}
                  onClick={() => toggleCoach(name)}
                    className={`min-h-11 rounded-full border px-3 py-2 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink ${coachFilterChipClass(coachId, name, false)} ${active ? "font-semibold ring-2 ring-current shadow-[0_0_12px_currentColor]" : ""}`}
                   title={`${name}${active ? " · 已選取" : " · 未選取"}`}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </section>
        </div>
        <section id="schedule-filters" hidden={!filtersOpen} className="rounded-xl border border-ink/10 bg-surface p-3 shadow-sm sm:p-4">
          <div className="mt-4 flex flex-wrap gap-3">
            <label className="text-sm">日期<input aria-label="排程日期" type="date" value={selectedDay} onChange={e => { if (e.target.value) setSelectedDay(e.target.value); }} className="ml-2 min-h-11 rounded-md border border-ink/15 px-2" /></label>
            <label className="text-sm">分店<select aria-label="分店篩選" value={branch} onChange={e => setBranch(e.target.value)} className="ml-2 min-h-11 rounded-md border border-ink/15 px-2"><option value="">全部分店</option>{branches.map(name => <option key={name}>{name}</option>)}</select></label>
            <label className="text-sm">事項<select aria-label="事項篩選" value={kind} onChange={e => setKind(e.target.value)} className="ml-2 min-h-11 rounded-md border border-ink/15 px-2"><option value="all">全部事項</option><option value="lessons">學生課堂</option><option value="trial">試堂</option><option value="personal">其他事項</option></select></label>
          </div>
          <CoachCategoryFilter coachId="all" selectedIds={categoryIds} onChange={setCategoryIds} className="mt-4" />
          <p className="mt-2 text-xs text-ink/55">分店／類別篩選仍會保留教練其他事項；可用「事項」單獨選擇學生課堂。</p>
        </section>

        {status ? <p className="text-sm text-rose-600">{status}</p> : null}

        <section className="rounded-2xl border border-ink/10 bg-surface p-2 shadow-sm sm:p-4">
          <CoachScheduleCalendarNav
            selectedDay={selectedDay}
            mode={mode}
            rangeSessions={visibleSessions}
            onSelectDay={setSelectedDay}
            onModeChange={setMode}
            onNavigate={setSelectedDay}
            showCoach
            compactMonth
            viewOptions={[["month", "月"], ["day", "日"], ["agenda", "排程"]]}
          />
        </section>

        <section className="overflow-x-auto rounded-xl border border-ink/10 bg-surface shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2.5 sm:px-4">
            <h3 className="text-sm font-semibold text-ink">本月教練統計</h3>
            <p className="text-[11px] text-ink/50">堂數 · 已簽到 · 時間已確認</p>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-y border-ink/10 bg-canvas/80 text-xs text-ink/55">
              <tr>
                <th className="px-3 py-2 font-semibold">教練</th>
                <th className="px-3 py-2 text-right font-semibold">本月堂數</th>
                <th className="px-3 py-2 text-right font-semibold">已簽到</th>
                <th className="px-3 py-2 text-right font-semibold">時間已確認</th>
              </tr>
            </thead>
            <tbody>
              {monthCoachSummary.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-ink/50">
                    {loading ? "載入中…" : "本月沒有教練課堂。"}
                  </td>
                </tr>
              ) : (
                monthCoachSummary.map((row) => {
                  const chip = coachChips.find((c) => c.name === row.coach);
                  const swatch = coachEventSolidClass(chip?.coachId ?? null, row.coach);
                  return (
                    <tr key={row.coach} className="border-b border-ink/[0.06] last:border-0">
                      <td className="px-3 py-2 font-medium text-ink">
                        <span
                          className={`mr-2 inline-block h-2.5 w-2.5 rounded-full border align-middle ${swatch}`}
                          aria-hidden
                        />
                        {row.coach}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink/80">{row.total}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{row.checkedIn}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink/70">{row.confirmed}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </section>
      </div>
    </BackendShell>
  );
}
