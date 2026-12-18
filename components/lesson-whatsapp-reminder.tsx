import type { CoachSessionRow } from "../lib/coach-sessions";

/** [F008][S005] Open a coach-reviewed reminder using the booked Hong Kong wall-clock date/time. */
export default function LessonWhatsAppReminder({ session }: { session: CoachSessionRow }) {
  if (session.personal_block_id || session.attendance_status === "已簽到") return null;
  const digits = session.student_phone.replace(/\D/g, "");
  const phone = digits.length === 8 ? `852${digits}` : digits;
  if (!/^[1-9]\d{7,14}$/.test(phone)) return <span className="text-xs text-ink/55">未有有效 WhatsApp 電話</span>;
  const message = `Hello, 提提你（${session.session_date}） (${session.start_time.slice(0, 5)}） Zomate Fitness 見😁`;
  return <a href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-lg border border-primary/40 bg-primary/15 px-3 py-2 text-sm font-medium">WhatsApp 提醒</a>;
}
