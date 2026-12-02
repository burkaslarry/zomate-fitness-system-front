"use client";

/** [F008][S005] Phone month drill-down: real lessons and private events for the selected date. */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "../../../../lib/api";
import { getAuthSession } from "../../../../lib/auth";
import { personalBlockToSessionRows, type PersonalBlockDto } from "../../../../lib/coach-personal-blocks";
import type { CoachSessionRow } from "../../../../lib/coach-sessions";
import { isPastDay } from "../../../../lib/coach-schedule-dates";
import CoachScheduleDayAgenda from "../../../../components/coach-schedule-day-agenda";

/** [F008][S005] Keep empty, loading and failed day requests distinct; support direct navigation and retry. */
export default function CoachDayEventsPage() {
  const { day } = useParams<{ day: string }>();
  const [sessions, setSessions] = useState<CoachSessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void (async () => {
      if (getAuthSession()?.role !== "COACH") throw new Error("請以教練帳號登入。");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day))) throw new Error("日期無效。");
      const coach = await api.coachMe() as { id: number };
      const [lessons, blocks] = await Promise.all([
        api.coachSessions(coach.id, { day }), api.coachListPersonalBlocks({ coach_id: coach.id, day })
      ]);
      if (active) setSessions([
        ...(lessons as CoachSessionRow[]).filter(s => s.coach_time_confirmed && s.session_date === day),
        ...(blocks as PersonalBlockDto[]).flatMap(personalBlockToSessionRows).filter(s => s.session_date === day)
      ]);
    })().catch(() => { if (active) setError("未能載入當日事項，請確認教練登入及網絡後重試。"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [day, retry]);
  return <main className="mx-auto min-h-[80svh] max-w-2xl bg-slate-50 px-4 py-5">
    <header className="mb-6 flex items-center gap-4"><Link href={`/coach-portal?tab=schedule&view=month&date=${day}`} className="min-h-11 py-3 text-sm">‹ 返回月曆</Link><h1 className="text-lg font-bold">當日課堂／事項</h1></header>
    {loading ? <p role="status">載入當日事項…</p> : error ? <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}<button type="button" onClick={() => setRetry(value => value + 1)} className="min-h-11 px-3 underline">重試</button></div> : <CoachScheduleDayAgenda alwaysOpen selectedDay={day} sessions={sessions} isPastDay={isPastDay(day)} />}
  </main>;
}
