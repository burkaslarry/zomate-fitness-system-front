"use client";

/** [F008][S006] Per-booking notes: plain text display, explicit save, errors retain the draft. */
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { CoachSessionRow } from "../lib/coach-sessions";

export default function CoachBookingRemark({ session, actionsVisible = true }: { session: CoachSessionRow; actionsVisible?: boolean }) {
  const [saved, setSaved] = useState(session.booking_remark ?? "");
  const [draft, setDraft] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setSaved(session.booking_remark ?? ""); }, [session.booking_remark]);
  // [F008][S006] Collapsing overflow hides editing without discarding the draft or an in-flight save.
  useEffect(() => { if (!actionsVisible) setEditing(false); }, [actionsVisible]);
  /** [F008][S006] Never report a failed save as success or alter scheduling data. */
  async function save() {
    setBusy(true); setError("");
    try {
      const result = await api.coachBookingRemark(session.enrollment_id, session.original_session_date ?? session.session_date, draft, session.coach_id ?? undefined);
      setSaved(result.booking_remark); setEditing(false);
    } catch { setError("備註儲存失敗，請再試。"); }
    finally { setBusy(false); }
  }
  if (session.personal_block_id) return null;
  // [F008][S006] Keep saved notes readable; empty cards gain no extra row until overflow opens.
  if (!actionsVisible) return saved ? <p className="whitespace-pre-wrap break-words border-t border-black/5 px-3 py-2 text-sm text-ink/80">備註：{saved}</p> : null;
  return <div className="border-t border-black/5 p-3">
    {/* [F008][S006] Mobile: the whole note is a tap target; 16px input avoids iOS zoom. */}
    {editing ? <div className="space-y-3">
      <label className="block text-sm font-medium">Booking 備註<textarea autoFocus aria-label={`${session.student_name} Booking 備註`} maxLength={2000} rows={5} value={draft} disabled={busy} onChange={e => setDraft(e.target.value)} className="mt-2 min-h-36 w-full rounded-xl border border-ink/20 bg-white p-3 text-base leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600" /></label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="grid grid-cols-2 gap-3"><button type="button" disabled={busy} onClick={() => void save()} className="min-h-14 touch-manipulation rounded-xl bg-blue-700 px-4 text-base font-semibold text-white focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-50">{busy ? "儲存中…" : "儲存備註"}</button><button type="button" disabled={busy} onClick={() => setEditing(false)} className="min-h-14 touch-manipulation rounded-xl border border-ink/20 bg-white px-4 text-base font-medium focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50">取消</button></div>
    </div> : <button type="button" aria-label={saved ? "編輯備註" : "＋ 新增備註"} onClick={() => { setDraft(saved); setError(""); setEditing(true); }} className="block min-h-14 w-full touch-manipulation rounded-xl border border-blue-200 bg-white p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 active:bg-blue-50">
      {saved && <span className="mb-3 block whitespace-pre-wrap break-words text-base leading-relaxed text-ink/80">備註：{saved}</span>}
      <span className="block text-base font-semibold text-blue-800">{saved ? "✎ 編輯備註" : "＋ 新增備註"}</span>
      {saved && <span className="mt-1 block text-sm text-ink/60">點一下備註區即可修改</span>}
    </button>}
  </div>;
}
