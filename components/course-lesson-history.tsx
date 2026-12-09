"use client";

/** [F003][S005] Lazy, authenticated per-course attendance details with no fabricated dates. */
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { getAuthSession } from "../lib/auth";

type Lesson = { date: string; start_time: string | null; end_time: string | null; status: string; attended_at: string | null; attendance_id?: number; manual?: boolean };

/** [F003][S005] Fetch only the selected student's course; cancel stale UI results on unmount. */
export default function CourseLessonHistory({ studentId, courseId, total, prior = 0, onUpdated }: {
  studentId: number; courseId: number; total: number; prior?: number; onUpdated?: () => void;
}) {
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const [unbookedCredits, setUnbookedCredits] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ attended: "", total: "", reason: "" });
  const session = getAuthSession();
  const isMaster = session?.isMasterAdmin === true || ["masterzoe", "masterfung"].includes(session?.username.toLowerCase() ?? "");
  useEffect(() => {
    let active = true;
    setLessons(null);
    setError("");
    api.studentCourseLessons(studentId, courseId)
      .then(result => {
        /** [F003][S005] Preserve server-calculated fractional booking capacity. */
        if (active) {
          const history = result as { lessons: Lesson[]; unbooked_credits?: number };
          setLessons(history.lessons);
          setUnbookedCredits(history.unbooked_credits ?? null);
        }
      })
      .catch(() => { if (active) setError("未能載入逐堂記錄，請收起後重新開啟。"); });
    if (isMaster) api.courseLessonCounts(courseId).then(result => {
      const counts = result as { attended_lessons: number; total_lessons: number };
      if (active) setDraft({ attended: String(counts.attended_lessons), total: String(counts.total_lessons), reason: "" });
    }).catch(() => { if (active) setError("未能載入堂數，請重新開啟課程。"); });
    return () => { active = false; };
  }, [studentId, courseId, revision, isMaster]);
  if (error) return <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>;
  if (!lessons) return <p role="status" className="mt-3 text-sm text-ink/60">載入逐堂記錄…</p>;
  return <section aria-label="逐堂簽到記錄" className="mt-3 border-t border-ink/10 pt-3">
    <h4 className="font-semibold">逐堂簽到記錄</h4>
    {isMaster && <form className="my-3 space-y-2 rounded border border-ink/15 p-3" onSubmit={async event => {
      /** [F004][S002] Submit absolute counts and reason; server owns authorization and balance checks. */
      event.preventDefault(); setBusy(true);
      try {
        await api.updateCourseLessonCounts(courseId, { attended_lessons: Number(draft.attended), total_lessons: Number(draft.total), reason: draft.reason });
        setRevision(value => value + 1); onUpdated?.();
      } catch (failure) { window.alert(failure instanceof Error ? failure.message : "修改失敗"); }
      finally { setBusy(false); }
    }}>
      <p className="text-sm font-semibold">Master 修改此 package 堂數</p>
      <div className="flex flex-wrap gap-2">
        <label>總堂數<input aria-label="課程總堂數" type="number" min="1" max="999" required value={draft.total} onChange={e => setDraft({ ...draft, total: e.target.value })} /></label>
        <label>已上堂數<input aria-label="課程已上堂數" type="number" min="0" step="0.5" required value={draft.attended} onChange={e => setDraft({ ...draft, attended: e.target.value })} /></label>
        <label>修改原因<input required maxLength={255} value={draft.reason} onChange={e => setDraft({ ...draft, reason: e.target.value })} /></label>
      </div>
      <p className="text-xs text-ink/60">新增的補登堂數儲存後，請在下方逐堂修正實際上課日期。</p>
      <button disabled={busy} className="rounded border border-primary/50 p-2">儲存堂數</button>
    </form>}
    {prior > 0 && <p className="mt-1 text-xs text-ink/60">舊紀錄已上 {prior} 堂，未有逐堂簽到日期。</p>}
    <ol className="mt-2 space-y-2">
      {lessons.map((row, index) => <li key={`${row.date}-${row.status}`} className="flex flex-wrap justify-between gap-2 rounded border border-ink/10 p-2 text-sm">
        <span>{index + 1}. {row.date}{row.start_time ? ` ${row.start_time}–${row.end_time}` : ""}</span>
        <span className={row.status === "已簽到" ? "text-emerald-700" : "text-ink/60"}>{row.status}
          {row.manual && " · Master 補登（請核對日期）"}
          {row.attended_at && ` · ${new Date(row.attended_at).toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" })}`}</span>
        {isMaster && row.manual && row.attendance_id && <form className="flex flex-wrap gap-2" onSubmit={async event => {
          /** [F003][S005] Correct explicit manual-row dates while preserving redeemed credits. */
          event.preventDefault(); const fields = new FormData(event.currentTarget); setBusy(true);
          try {
            await api.updateCourseAttendanceDate(courseId, row.attendance_id!, { session_date: String(fields.get("date")), reason: String(fields.get("reason")) });
            setRevision(value => value + 1); onUpdated?.();
          } catch (failure) { window.alert(failure instanceof Error ? failure.message : "修改失敗"); }
          finally { setBusy(false); }
        }}>
          <input aria-label="實際上課日期" name="date" type="date" required defaultValue={row.date} />
          <input aria-label="日期修改原因" name="reason" required maxLength={255} placeholder="修改原因" />
          <button disabled={busy} className="rounded border p-2">修正日期</button>
        </form>}
      </li>)}
    </ol>
    {unbookedCredits !== null && <p className="mt-2 text-sm text-ink/60">待排課：{unbookedCredits} 堂</p>}
  </section>;
}
