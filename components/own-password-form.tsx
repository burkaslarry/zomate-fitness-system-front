"use client";

import { useState, type FormEvent } from "react";
import { api } from "../lib/api";

/** [F007][S004] Master changes their own password from system account controls. */
export default function OwnPasswordForm() {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  /** [F007][S004] Verify current password server-side and clear secrets after success. */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("new_password") ?? "");
    if (password !== data.get("confirm_password")) { setStatus("兩次新密碼不一致。"); return; }
    setSaving(true);
    setStatus("");
    try {
      await api.changeOwnPassword({ current_password: String(data.get("current_password") ?? ""), new_password: password });
      form.reset();
      setStatus("密碼已更新，其他裝置需重新登入。");
    } catch (error) { setStatus(error instanceof Error ? error.message : "更新失敗，請重試。"); }
    finally { setSaving(false); }
  }
  return <form onSubmit={submit} className="grid max-w-md gap-4 rounded-xl border border-ink/10 bg-surface p-4">
    <h3 className="font-semibold">修改本人密碼</h3>
    <label className="text-sm">原密碼<input name="current_password" type="password" autoComplete="current-password" required className="mt-1" /></label>
    <label className="text-sm">新密碼<input name="new_password" type="password" autoComplete="new-password" minLength={12} maxLength={64} required className="mt-1" /></label>
    <label className="text-sm">確認新密碼<input name="confirm_password" type="password" autoComplete="new-password" minLength={12} maxLength={64} required className="mt-1" /></label>
    <p className="text-xs text-ink/60">新密碼須為 12–64 個字元。</p>
    <button type="submit" disabled={saving}>{saving ? "儲存中…" : "儲存密碼"}</button>
    {status && <p role="status" className="text-sm">{status}</p>}
  </form>;
}
