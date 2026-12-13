"use client";

/** [F008][S005] Phone month drill-down: real lessons and private events for the selected date. */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, formatApiError } from "../../../../lib/api";
import { getAuthSession } from "../../../../lib/auth";
import { personalBlockToSessionRows, type PersonalBlockDto } from "../../../../lib/coach-personal-blocks";
import type { CoachSessionRow } from "../../../../lib/coach-sessions";
import { isPastDay } from "../../../../lib/coach-schedule-dates";
import CoachScheduleDayAgenda from "../../../../components/coach-schedule-day-agenda";
import CoachCancelConfirmDialog from "../../../../components/coach-cancel-confirm-dialog";

/** [F008][S005] Keep empty, loading and failed day requests distinct; support direct navigation and retry. */
export default function CoachDayEventsPage() {
  const { day } = useParams<{ day: string }>();
  const [sessions, setSessions] = useState<CoachSessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  // [F003][S009] Month drill-down offers the same confirmed single-session correction as the agenda.
  const [cancelSession, setCancelSession] = useState<CoachSessionRow | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");
  /** [F003][S009] Server verifies coach ownership and attendance before cancelling the original slot. */
  async function confirmCancellation() {
    if (!cancelSession || cancelBusy) return;
    setCancelBusy(true); setCancelError("");
    try {
      const coach = await api.coachMe() as { id: number };
      if (cancelSession.personal_block_id) await api.coachDeletePersonalBlock(cancelSession.personal_block_id, coach.id);
      else await api.coachCancelSession(cancelSession.enrollment_id, cancelSession.original_session_date || cancelSession.session_date, { coach_id: coach.id });
      setCancelSession(null);
      setRetry(value => value + 1);
    } catch (error) { setCancelError(formatApiError(error)); }
    finally { setCancelBusy(false); }
  }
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
    {cancelError && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-4 text-red-800">{cancelError}</p>}
    {loading ? <p role="status">載入當日事項…</p> : error ? <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}<button type="button" onClick={() => setRetry(value => value + 1)} className="min-h-11 px-3 underline">重試</button></div> : <CoachScheduleDayAgenda alwaysOpen selectedDay={day} sessions={sessions} isPastDay={isPastDay(day)} onCancel={session => { setCancelError(""); setCancelSession(session); }} />}
    <CoachCancelConfirmDialog open={Boolean(cancelSession)} scope="session" personalBlock={Boolean(cancelSession?.personal_block_id)} studentName={cancelSession?.student_name || ""} courseTitle={cancelSession?.course_title || ""} sessionLabel={cancelSession ? `${cancelSession.session_date} ${cancelSession.start_time}–${cancelSession.end_time}` : ""} busy={cancelBusy} onClose={() => setCancelSession(null)} onConfirm={() => void confirmCancellation()} />
  </main>;
}
