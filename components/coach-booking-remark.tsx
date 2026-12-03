"use client";

/** [F008][S006] Per-booking notes: plain text display, explicit save, errors retain the draft. */
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { CoachSessionRow } from "../lib/coach-sessions";

export default function CoachBookingRemark({ session }: { session: CoachSessionRow }) {
  const [saved, setSaved] = useState(session.booking_remark ?? "");
  const [draft, setDraft] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setSaved(session.booking_remark ?? ""); }, [session.booking_remark]);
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
  return <div className="border-t border-black/5 px-3 py-2">
    {saved && <p className="whitespace-pre-wrap break-words text-sm text-ink/80">備註：{saved}</p>}
    {editing ? <div className="space-y-2">
      <label className="block text-sm">Booking 備註<textarea aria-label={`${session.student_name} Booking 備註`} maxLength={2000} rows={3} value={draft} disabled={busy} onChange={e => setDraft(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-3"><button type="button" disabled={busy} onClick={() => void save()} className="min-h-11 rounded-lg border px-3">{busy ? "儲存中…" : "儲存備註"}</button><button type="button" disabled={busy} onClick={() => setEditing(false)} className="min-h-11 px-3">取消</button></div>
    </div> : <button type="button" onClick={() => { setDraft(saved); setError(""); setEditing(true); }} className="min-h-11 text-sm font-medium text-blue-800">{saved ? "編輯備註" : "＋ 新增備註"}</button>}
  </div>;
}
