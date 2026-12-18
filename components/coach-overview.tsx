"use client";

/** [F008][S005] Coach dashboard uses appointments and package progress, without income calculations. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { sessionBalanceLabel, type CoachSessionRow } from "../lib/coach-sessions";
import { todayDateKey, weekRange } from "../lib/coach-schedule-dates";
import type { CoachStudentBriefDto } from "../types/api";
import { api } from "../lib/api";
import { monthRange } from "../lib/coach-schedule-dates";
import type { CoachAttendanceLedgerPayload } from "../lib/coach-attendance-ledger";

/** [F008][S005] Summarize real confirmed lessons; current time never implies attendance. */
export default function CoachOverview({ coachId, coachName, students, pendingCount }: {
  coachId: number; coachName: string; students: CoachStudentBriefDto[]; pendingCount: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [sessions, setSessions] = useState<CoachSessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  /** [F008][S005] Match Review's monthly check-in total; unavailable totals stay unknown. */
  const [monthCheckins, setMonthCheckins] = useState<number | null>(null);
  const today = todayDateKey();
  const currentMonth = today.slice(0, 7);
  useEffect(() => {
    let active = true;
    setMonthCheckins(null);
    void api.coachAttendanceLedger(coachId, { month: currentMonth })
      .then((data) => { if (active) setMonthCheckins((data as CoachAttendanceLedgerPayload).summary?.month_checkins ?? null); })
      .catch(() => { if (active) setMonthCheckins(null); });
    return () => { active = false; };
  }, [coachId, currentMonth]);
  // [F008][S005] Dashboard always loads the current week, independently of calendar navigation.
  useEffect(() => {
    let active = true;
    const week = weekRange(today);
    const month = monthRange(today);
    setLoading(true);
    setError(false);
    void api.coachSessions(coachId, { fromDate: week.from < month.from ? week.from : month.from, toDate: week.to > month.to ? week.to : month.to })
      .then((rows) => { if (active) setSessions(rows as CoachSessionRow[]); })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [coachId, today]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const week = weekRange(today);
  const lessons = sessions.filter((s) => s.coach_time_confirmed && !s.personal_block_id);
  const todays = lessons.filter((s) => s.session_date === today).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const current = todays.find((s) => {
    const start = new Date(`${s.session_date}T${s.start_time}:00+08:00`).getTime();
    let end = new Date(`${s.session_date}T${s.end_time}:00+08:00`).getTime();
    if (end <= start) end += 86400000;
    return start <= now && end > now;
  });
  const next = current ?? todays.find((s) => new Date(`${s.session_date}T${s.start_time}:00+08:00`).getTime() > now);
  const low = students.filter((s) => s.packages?.some((p) => p.remaining_lessons > 0 && p.remaining_lessons <= 3));
  const stats = [
    ["今日已排", todays.length, "堂"],
    ["今日已簽到", todays.filter((s) => s.attendance_status === "已簽到").length, "堂"],
    ["本週已排", lessons.filter((s) => s.session_date >= week.from && s.session_date <= week.to).length, "堂"],
    ["我的學生", students.length, "位"],
  ];
  return <div className="space-y-6">
    <header><p className="text-sm text-ink/55">{today} · {coachName}</p><h1 className="mt-1 text-2xl font-bold">教練工作台</h1></header>
    {loading ? <p role="status">載入今日課堂…</p> : error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">未能載入課堂，請重新整理頁面。</p> : <>
    <Link href="/coach-portal?tab=schedule" className="block rounded-2xl border border-primary/20 bg-primary/10 p-5">
      <p className="font-semibold">{current ? "目前時段" : "下一堂"}</p>
      {next ? <><h2 className="mt-2 text-xl font-bold">{next.student_name}</h2><p className="mt-1 text-base tabular-nums">{next.start_time}–{next.end_time} · {next.attendance_status}</p><p className="mt-2 text-sm">{next.course_title} · {sessionBalanceLabel(next) ?? "堂數待更新"}</p></> : <p className="mt-2 text-base">今日暫無下一堂 · 查看課堂 →</p>}
    </Link>
    <section aria-label="教練課堂摘要" className="grid grid-cols-2 overflow-hidden rounded-2xl border border-ink/10 bg-surface">
      {stats.map(([label, value, unit]) => <Link key={label} href={label === "我的學生" ? "/coach-portal?tab=students" : "/coach-portal?tab=schedule"} className="border-b border-r border-ink/10 p-5"><strong className="text-2xl tabular-nums">{value}</strong><span className="ml-1 text-sm text-ink/55">{unit}</span><p className="mt-1 text-sm text-ink/65">{label}</p></Link>)}
    </section>
    </>}
    <section><h2 className="mb-3 text-lg font-semibold">待跟進</h2><div className="divide-y divide-ink/10 rounded-2xl border border-ink/10 bg-surface"><Link href="/coach-portal?tab=students" className="flex min-h-14 items-center justify-between gap-3 p-4"><span>Package 剩 3 堂或以下</span><strong>{low.length} 位 →</strong></Link><Link href="/coach-portal?tab=schedule" className="flex min-h-14 items-center justify-between gap-3 p-4"><span>待排程</span><strong>{pendingCount} 個 →</strong></Link></div><p className="mt-2 text-xs text-ink/50">低堂數按個別 package 計算；不代表到期或尚未續約。</p></section>
    {/* [F008][S005] Only the current month's check-in count is added to the dashboard. */}
    <Link href="/coach-portal/report" className="block rounded-2xl border border-ink/10 bg-surface p-5">
      <h2 className="text-sm text-ink/65">本月簽到</h2>
      <p className="mt-2"><strong className="text-2xl tabular-nums">{monthCheckins ?? "—"}</strong><span className="ml-1 text-sm text-ink/55">堂</span></p>
    </Link>
    <Link href="/coach-portal/report" className="block rounded-2xl border border-ink/10 p-4 font-medium">查看上堂及出勤回顧 →</Link>
  </div>;
}
