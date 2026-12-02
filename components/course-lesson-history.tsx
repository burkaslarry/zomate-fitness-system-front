"use client";

/** [F003][S005] Lazy, authenticated per-course attendance details with no fabricated dates. */
import { useEffect, useState } from "react";
import { api } from "../lib/api";

type Lesson = { date: string; start_time: string | null; end_time: string | null; status: string; attended_at: string | null };

/** [F003][S005] Fetch only the selected student's course; cancel stale UI results on unmount. */
export default function CourseLessonHistory({ studentId, courseId, total, prior = 0 }: {
  studentId: number; courseId: number; total: number; prior?: number;
}) {
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLessons(null);
    setError("");
    api.studentCourseLessons(studentId, courseId)
      .then(result => { if (active) setLessons((result as { lessons: Lesson[] }).lessons); })
      .catch(() => { if (active) setError("未能載入逐堂記錄，請收起後重新開啟。"); });
    return () => { active = false; };
  }, [studentId, courseId]);
  if (error) return <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>;
  if (!lessons) return <p role="status" className="mt-3 text-sm text-ink/60">載入逐堂記錄…</p>;
  const scheduled = lessons.filter(row => row.status !== "已取消").length;
  return <section aria-label="逐堂簽到記錄" className="mt-3 border-t border-ink/10 pt-3">
    <h4 className="font-semibold">逐堂簽到記錄</h4>
    {prior > 0 && <p className="mt-1 text-xs text-ink/60">舊紀錄已上 {prior} 堂，未有逐堂簽到日期。</p>}
    <ol className="mt-2 space-y-2">
      {lessons.map((row, index) => <li key={`${row.date}-${row.status}`} className="flex flex-wrap justify-between gap-2 rounded border border-ink/10 p-2 text-sm">
        <span>{index + 1}. {row.date}{row.start_time ? ` ${row.start_time}–${row.end_time}` : ""}</span>
        <span className={row.status === "已簽到" ? "text-emerald-700" : "text-ink/60"}>{row.status}
          {row.attended_at && ` · ${new Date(row.attended_at).toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" })}`}</span>
      </li>)}
    </ol>
    <p className="mt-2 text-sm text-ink/60">待排課：{Math.max(0, total - scheduled)} 堂</p>
  </section>;
}
