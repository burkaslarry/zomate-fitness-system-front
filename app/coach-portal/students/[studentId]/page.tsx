"use client";

/** [F003][S005] Coach mobile student details: pushed route with package-specific credits and real records. */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, downloadBlobFile, downloadReceiptFile } from "../../../../lib/api";
import { getAuthSession } from "../../../../lib/auth";
import type { CoachStudentBriefDto, CoachStudentRecordDto } from "../../../../types/api";
import type { CoachSessionRow } from "../../../../lib/coach-sessions";
import { formatLessonCredits } from "../../../../lib/coach-schedule-duration";
import { packageCreditLabel, sessionBalanceLabel } from "../../../../lib/coach-sessions";
import { lessonReminderLink } from "../../../../lib/whatsapp-utils";

/** [F003][S005] Missing historical amounts/dates remain unknown rather than zero or guessed. */
function money(value?: number | null) { return value == null ? "未記錄" : `HKD ${value.toLocaleString("en-HK", { minimumFractionDigits: 2 })}`; }
/** [F003][S005] API timestamps include an offset; render the payment date in Hong Kong. */
function paymentDate(value?: string | null) { return value ? new Date(value).toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" }) : "未記錄"; }

/** [F008][S005] One enrollment identifier links history, payment and package follow-up. */
function PackageReference({ id }: { id: number }) {
  return <p className="text-sm font-semibold text-blue-900">Package #{id}</p>;
}

/** [F004][S002] Group each proof and official receipt under its owning package. */
function PackagePayments({ entry, record }: { entry: CoachStudentRecordDto["enrollments"][number]; record: CoachStudentRecordDto }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** [F004][S002] Authenticated downloads report errors without opening an unauthenticated asset. */
  async function download(receiptId?: number) {
    setBusy(true); setError("");
    try {
      if (receiptId) await downloadReceiptFile(receiptId);
      else await downloadBlobFile(`/api/coach/enrollments/${entry.enrollment_id}/receipt.pdf`, `receipt-course-${entry.enrollment_id}.pdf`);
    } catch { setError("未能開啟收據，請重試。"); }
    finally { setBusy(false); }
  }
  return <article className="space-y-3 rounded-2xl bg-white p-4"><h3 className="font-semibold">{entry.course_title}</h3><PackageReference id={entry.enrollment_id} /><p className="text-sm">{entry.branch_code?.toUpperCase() || entry.branch_name || "分店未記錄"}</p><p className="text-sm">課程金額：{money(entry.amount_total)}</p><p className="font-semibold text-blue-900">已收：{money(entry.amount_paid)}</p><p className="text-sm text-ink/55">{entry.installment_status} · {entry.payment_status}</p>{entry.receipt_available && <button disabled={busy} type="button" onClick={() => void download()} className="min-h-11 rounded-xl bg-blue-900 px-4 text-sm text-white">{busy ? "開啟中…" : "開啟收據 PDF"}</button>}{!entry.payment_records?.length && <p className="text-sm text-ink/50">暫無已連結付款明細。</p>}{entry.payment_records?.map(payment => {
    const proof = record.receipts?.find(receipt => receipt.id === payment.receipt_id);
    return <div key={payment.reference} className="space-y-1 border-t border-ink/10 pt-3 text-sm"><p className="font-semibold">{payment.status === "paid" ? "已收款" : "待確認"} · {money(payment.amount)}</p><p>付款確認日期：{paymentDate(payment.paid_at)}</p>{!payment.paid_at && payment.recorded_at && <p className="text-ink/55">記錄日期：{paymentDate(payment.recorded_at)}（非付款日期）</p>}<p>{payment.payment_method || "付款方式未記錄"}</p>{payment.no_document_required && <p className="text-ink/55">無需上傳付款證明</p>}{proof && <button disabled={busy} type="button" onClick={() => void download(proof.id)} className="min-h-11 text-blue-900 underline">開啟付款憑證／收據 ↗</button>}</div>;
  })}{error && <p role="alert" className="text-sm text-red-700">{error}</p>}</article>;
}

/** [F003][S005] The API enforces coach ownership; no admin identity is used to fetch student records. */
export default function CoachStudentDetailPage() {
  const { studentId } = useParams<{ studentId: string }>();
  const [record, setRecord] = useState<CoachStudentRecordDto | null>(null);
  const [brief, setBrief] = useState<CoachStudentBriefDto | null>(null);
  const [sessions, setSessions] = useState<CoachSessionRow[]>([]);
  const [tab, setTab] = useState("records");
  const [packageId, setPackageId] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (getAuthSession()?.role !== "COACH") { setError("請以教練帳號登入。"); setLoading(false); return; }
    let active = true;
    setLoading(true);
    setError("");
    // [F003][S005] Fetch recorded sessions, never generate presumed weekly lessons from a package.
    void (async () => {
      const coach = await api.coachMe() as { id: number };
      const [details, students, lessons] = await Promise.all([
        api.coachStudentRecords(Number(studentId), coach.id), api.coachStudents(coach.id), api.coachSessions(coach.id)
      ]);
      if (!active) return;
      const student = (students as CoachStudentBriefDto[]).find(s => s.student_id === Number(studentId)) ?? null;
      setRecord(details as CoachStudentRecordDto);
      setBrief(student);
      setSessions((lessons as CoachSessionRow[]).filter(s => s.student_id === Number(studentId) && !s.personal_block_id && s.coach_time_confirmed));
      setPackageId(String(student?.packages?.find(p => p.remaining_lessons > 0)?.enrollment_id ?? student?.packages?.[0]?.enrollment_id ?? ""));
    })().catch(() => { if (active) setError("未能載入學生詳情，請檢查網絡後重試。"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [studentId, retry]);
  const selected = brief?.packages?.find(p => String(p.enrollment_id) === packageId);
  // [F005][S003] Remind only for the selected package's next actual future booking.
  const nextLesson = sessions.filter(s => String(s.enrollment_id) === packageId && s.attendance_status !== "已簽到" && new Date(`${s.session_date}T${s.start_time.slice(0, 5)}:00+08:00`).getTime() > Date.now())
    .sort((a, b) => `${a.session_date} ${a.start_time}`.localeCompare(`${b.session_date} ${b.start_time}`))[0];
  // [F008][S005] History spans current and completed packages; selection only controls the balance summary.
  const rows = [...sessions].sort((a, b) => b.session_date.localeCompare(a.session_date) || b.start_time.localeCompare(a.start_time));
  const months = [...new Set(rows.map(s => s.session_date.slice(0, 7)))];
  return <main className="mx-auto min-h-[85svh] max-w-2xl bg-slate-50 px-4 py-5 text-ink">
    <header className="mb-6 grid grid-cols-[1fr_auto_1fr] items-center gap-2"><Link href="/coach-portal?tab=students" className="min-h-11 py-3 text-sm">‹ 返回</Link><h1 className="text-lg font-bold">學生詳情</h1><button type="button" onClick={() => setRetry(value => value + 1)} className="justify-self-end rounded-full border-0 bg-white px-4 py-3 text-sm">更新</button></header>
    {loading ? <p role="status" className="p-6 text-center">載入學生詳情…</p> : error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}<button type="button" onClick={() => setRetry(value => value + 1)} className="ml-2 min-h-11 underline">重試</button></p> : record && <>
      <section aria-label="學生資料" className="mb-5 flex items-center gap-4 rounded-3xl bg-white p-5"><span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-amber-600 text-2xl font-bold text-white">{record.full_name.slice(0, 1)}</span><div className="min-w-0 flex-1"><h2 className="break-words text-xl font-bold">{record.full_name}</h2><a href={`tel:${record.phone}`} className="mt-1 block text-sm text-ink/55">☎ {record.phone}</a><p className="mt-1 text-base font-bold text-blue-900">{selected ? `餘下 ${packageCreditLabel(selected)} 堂` : `帳戶餘額 ${formatLessonCredits(record.lesson_balance)} 堂`}</p><p className="mt-1 text-sm text-ink/55">{selected?.branch_code?.toUpperCase() || selected?.branch_name || "分店未記錄"}</p></div></section>
      {(brief?.packages?.length ?? 0) > 1 && <label className="mb-4 block text-sm">選擇 Package<select aria-label="選擇 Package" value={packageId} onChange={event => setPackageId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-ink/10 bg-white p-3 text-base">{brief!.packages!.map(p => <option key={p.enrollment_id} value={p.enrollment_id}>Package #{p.enrollment_id} · {p.branch_code?.toUpperCase() || p.branch_name} · {p.course_title} · 餘下 {packageCreditLabel(p)} 堂</option>)}</select></label>}
      {nextLesson ? <a href={lessonReminderLink(record.phone, nextLesson.session_date, nextLesson.start_time)} target="_blank" rel="noopener noreferrer" className="mb-4 inline-flex min-h-11 items-center rounded-xl border border-emerald-600/40 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-900">通知學生</a> : <p className="mb-4 text-sm text-ink/55">通知學生：請先為此 Package 排程。</p>}
      <Link href={`/coach-portal/reg-course?student=${encodeURIComponent(record.phone)}`} className="mb-5 flex min-h-24 items-center gap-4 rounded-3xl bg-blue-900 px-5 py-4 text-white"><span className="text-3xl">↻</span><span className="flex-1"><strong className="block text-lg">續約加堂數</strong><span className="mt-1 block text-sm text-white/75">選擇新 package 並記錄付款</span></span><span>›</span></Link>
      <div aria-label="學生詳情分類" className="mb-5 grid grid-cols-4 rounded-full bg-slate-200 p-1">{[["records", "課程紀錄"], ["payments", "收費"], ["packages", "Package"], ["basics", "基本資料"]].map(([value, label]) => <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)} className={`min-h-11 rounded-full border-0 text-sm ${tab === value ? "bg-white font-bold shadow-sm" : "bg-transparent text-ink/65"}`}>{label}</button>)}</div>
      {/* [F008][S005] Show recorded form basics; missing historical values stay explicit. */}
      {tab === "basics" && <section aria-label="報名表基本資料" className="rounded-3xl bg-white p-5"><h3 className="mb-4 text-lg font-bold">基本資料</h3><dl className="divide-y divide-ink/10">{[
        ["學生 ID", String(record.student_id)], ["姓名", record.full_name],
        ["中文姓名", record.chinese_name], ["暱稱", record.nickname], ["性別", record.gender],
        ["身份證（頭 4 碼）", record.hkid], ["出生日期", record.date_of_birth],
        ["電話", record.phone], ["電郵", record.email],
        ["緊急聯絡人", record.emergency_contact_name], ["與學生關係", record.emergency_contact_relationship],
        ["緊急聯絡電話", record.emergency_contact_phone], ["健康備註", record.health_notes],
      ].map(([label, value]) => <div key={label} className="py-3"><dt className="text-xs text-ink/55">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{value || "未記錄"}</dd></div>)}</dl></section>}
      {tab === "records" && <section aria-label="課程紀錄" className="space-y-5"><p className="text-sm text-ink/55">所有 Package 課堂紀錄（包括已用完）</p>{!rows.length && <p className="rounded-2xl bg-white p-5 text-sm text-ink/55">暫無已排課堂記錄。</p>}{months.map(month => <section key={month}><h3 className="mb-3 text-base text-ink/55">{Number(month.slice(0, 4))} 年 {Number(month.slice(5))} 月</h3><ul className="space-y-3">{rows.filter(s => s.session_date.startsWith(month)).map(s => <li key={`${s.enrollment_id}-${s.session_date}-${s.start_time}`} className="flex items-center gap-3 rounded-3xl bg-white p-4"><div className="w-10 shrink-0 text-center"><strong className="text-2xl">{Number(s.session_date.slice(8))}</strong><span className="block text-xs text-ink/45">{new Date(`${s.session_date}T12:00:00+08:00`).toLocaleDateString("zh-HK", { weekday: "short", timeZone: "Asia/Hong_Kong" })}</span></div><div className="min-w-0 flex-1"><p className="break-words font-semibold">{s.student_name}</p><p className="mt-1 text-sm tabular-nums text-ink/55">{s.start_time} – {s.end_time}</p><p className="mt-1 text-xs text-ink/45">{s.course_title} · Package #{s.enrollment_id}</p><p className="mt-1 text-sm font-semibold text-blue-900">{sessionBalanceLabel(s)}</p></div><span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${s.attendance_status === "已簽到" ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-900"}`}>{s.attendance_status === "已簽到" ? "已出席" : s.attendance_status === "未簽到" ? "已排定" : s.attendance_status}</span></li>)}</ul></section>)}</section>}
      {tab === "payments" && <section aria-label="收費記錄" className="space-y-3">{record.enrollments.map(entry => <PackagePayments key={entry.enrollment_id} entry={entry} record={record} />)}<Link href="/coach-portal?tab=payments" className="block min-h-11 py-3 text-sm text-blue-900 underline">付款紀錄／上傳收據</Link></section>}
      {tab === "packages" && <section aria-label="Package 進度" className="space-y-3">{(brief?.packages ?? []).map(p => <article key={p.enrollment_id} className="space-y-2 rounded-2xl bg-white p-4"><h3 className="font-semibold">{p.course_title}</h3><PackageReference id={p.enrollment_id} /><p className="text-sm font-semibold text-blue-900">{p.branch_code?.toUpperCase() || p.branch_name || "分店未記錄"} · 餘下 {packageCreditLabel(p)} 堂</p><p className="text-sm">總 {p.total_lessons + (p.legacy_prior_lessons ?? 0)} 堂 · 已上 {p.used_lessons + (p.legacy_prior_lessons ?? 0)} 堂</p><p className="text-sm">課程金額：{money(p.amount_total)}</p><p className="text-sm">已收：{money(p.amount_paid)}</p></article>)}<p className="text-sm text-ink/55">續約會建立獨立 package，保留原有記錄。</p></section>}
    </>}
  </main>;
}
