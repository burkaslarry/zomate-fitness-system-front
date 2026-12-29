"use client";

/**
 * [F005][S003]
 * Feature: Balance Sync & Integrations
 * Step: WhatsApp template editor + API status + analytics + sent log viewer
 * Logic: Admin edits payment reminder templates, views Meta API readiness and log counts.
 */

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import BackendShell from "../../../../components/backend-shell";
import { alertApiError, api } from "../../../../lib/api";
import { formatHktDateTime } from "../../../../lib/format-hkt";

type ApiWaLog = {
  id: number;
  recipient: string;
  message: string;
  created_at: string;
  retry_state?: string;
  retry_count?: number;
  retry_error?: string | null;
};

type WaTemplate = {
  key: string;
  audience: string;
  title: string;
  body: string;
  updated_at?: string | null;
};

type WaStatus = {
  enabled: boolean;
  configured: boolean;
  phone_number_id_set: boolean;
  access_token_set: boolean;
  business_account_id_set: boolean;
  app_id_set: boolean;
  default_language: string;
  template_map_keys: string[];
};

type WaAnalytics = {
  total_logs: number;
  logs_today: number;
  logs_last_7_days: number;
  unique_recipients: number;
  templates_count: number;
  last_sent_at: string | null;
  enabled: boolean;
  configured: boolean;
  template_map_keys: string[];
};

const PLACEHOLDER_HINT =
  "{{course_title}} {{student_name}} {{student_phone}} {{pin}} {{next_lesson_date}} {{lessons_attended}} {{lessons_remaining}} {{payment_status}} {{amount_paid}} {{total_amount}} {{amount_owing}} {{installment_notes}}（一對二時 student_name／student_phone 會列出兩位學生）";

/** [F005][S003] Strip wamid from [api_accepted:…] but keep the sent message body. */
function displayWhatsappLogMessage(raw: string): string {
  const msg = (raw || "").trim();
  const match = msg.match(/^\[api_accepted(?::[^\]]*)?\]\s*([\s\S]*)$/);
  if (!match) return msg;
  const body = (match[1] ?? "").trim();
  return body ? `[api_accepted]\n${body}` : "[api_accepted]";
}

function StatusBadge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
        ok ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"
      }`}
    >
      {label}
    </span>
  );
}

export default function AdminSettingsWhatsappPage() {
  const [apiLogs, setApiLogs] = useState<ApiWaLog[] | null>(null);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [waStatus, setWaStatus] = useState<WaStatus | null>(null);
  const [analytics, setAnalytics] = useState<WaAnalytics | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [confirmRow, setConfirmRow] = useState<{ id: string; recipient: string; message: string } | null>(null);
  const [resendError, setResendError] = useState("");

  /** [F005][S004] Keep confirmation visible on failure and refresh durable retry results. */
  async function resendMessage() {
    if (!confirmRow || resendingId) return;
    setResendingId(confirmRow.id);
    setResendError("");
    try {
      const result = await api.resendWhatsappLog(Number(confirmRow.id)) as { ok: boolean; error?: string };
      if (!result.ok) throw new Error(result.error || "未取得發送確認，請核對結果。");
      setStatus(`訊息 #${confirmRow.id} 已補發，Meta 已接受；實際送達待確認。`);
      setConfirmRow(null);
    } catch (err) {
      setResendError(err instanceof Error ? err.message : "重送失敗。");
    } finally {
      setResendingId(null);
      loadApiLogs();
      loadStatusAndAnalytics();
    }
  }

  const loadApiLogs = useCallback(() => {
    void api
      .whatsappLogs(100)
      .then((raw) => {
        const arr = Array.isArray(raw) ? (raw as ApiWaLog[]) : [];
        setApiLogs(arr);
      })
      .catch(() => setApiLogs([]));
  }, []);

  const loadTemplates = useCallback(() => {
    void api
      .whatsappTemplates()
      .then((raw) => {
        const rows = Array.isArray(raw) ? (raw as WaTemplate[]) : [];
        setTemplates(rows);
        setDrafts(Object.fromEntries(rows.map((t) => [t.key, t.body])));
        setStatus("");
      })
      .catch((err) => {
        alertApiError(err);
        setStatus("無法載入 template（請確認已登入後台）。");
      });
  }, []);

  const loadStatusAndAnalytics = useCallback(() => {
    void api
      .whatsappStatus()
      .then((raw) => setWaStatus(raw as WaStatus))
      .catch(() => setWaStatus(null));
    void api
      .whatsappAnalytics()
      .then((raw) => setAnalytics(raw as WaAnalytics))
      .catch(() => setAnalytics(null));
  }, []);

  useEffect(() => {
    loadApiLogs();
    loadTemplates();
    loadStatusAndAnalytics();
  }, [loadApiLogs, loadTemplates, loadStatusAndAnalytics]);

  async function saveTemplate(key: string) {
    const body = drafts[key];
    if (!body?.trim()) {
      alertApiError(new Error("Template 內容不可為空"));
      return;
    }
    setSavingKey(key);
    try {
      await api.updateWhatsappTemplate(key, body.trim());
      setStatus(`已儲存：${key}`);
      loadTemplates();
      loadApiLogs();
      loadStatusAndAnalytics();
    } catch (err) {
      alertApiError(err);
    } finally {
      setSavingKey(null);
    }
  }

  const tableRows =
    apiLogs?.map((log) => {
      const msg = log.message || "";
      let status = "已記錄";
      if (msg.startsWith("[skipped:whatsapp_opt_out]")) status = "已略過（學生關閉提醒）";
      else if (msg.startsWith("[dry_run:")) status = "未真正送出（dry-run／無 template map）";
      else if (msg.startsWith("[send_failed:")) status = "送出失敗";
      else if (msg.startsWith("[api_accepted")) status = "Meta 已接受（≠手機必達）";
      if (log.retry_state === "accepted") status = "補發：Meta 已接受（送達待確認）";
      else if (log.retry_state === "sending") status = "補發處理中（請勿重複）";
      else if (log.retry_state === "uncertain") status = "補發結果未明，請人工核對";
      else if (log.retry_state === "failed") status = `補發失敗：${log.retry_error || "請重試"}`;
      return {
        id: String(log.id),
        when: log.created_at,
        recipient: log.recipient,
        message: displayWhatsappLogMessage(msg),
        status,
        canResend: msg.startsWith("[send_failed:") && ["ready", "failed"].includes(log.retry_state || "ready"),
        retryCount: log.retry_count || 0,
      };
    }) ?? [];

  const studentTemplates = templates.filter((t) => t.audience === "student");
  const coachTemplates = templates.filter((t) => t.audience === "coach");

  /** [F005][S003] All template wording stays collapsed until staff explicitly opens its section. */
  function renderTemplateSection(label: string, rows: WaTemplate[]) {
    if (rows.length === 0) return null;
    return (
      <details className="rounded-xl border border-ink/10 bg-surface p-5 shadow-sm ring-1 ring-ink/[0.04]">
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-ink/55">{label}（{rows.length}）</summary>
        <p className="mt-1 text-xs text-ink/50">可用變數：{PLACEHOLDER_HINT}</p>
        <div className="mt-4 grid gap-4">
          {rows.map((t) => (
            <div key={t.key} className="rounded-lg border border-ink/10 bg-canvas/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-ink">{t.title}</p>
                  <p className="text-xs text-ink/45 font-mono">{t.key}</p>
                </div>
                {t.updated_at ? (
                  <p className="text-[11px] text-ink/45">更新 {formatHktDateTime(t.updated_at)}</p>
                ) : null}
              </div>
              <textarea
                rows={10}
                value={drafts[t.key] ?? t.body}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [t.key]: e.target.value }))}
                className="mt-3 w-full resize-y rounded-lg border border-ink/10 bg-surface px-3 py-2 font-mono text-xs text-ink/85"
              />
              <button
                type="button"
                disabled={savingKey === t.key}
                onClick={() => void saveTemplate(t.key)}
                className="mt-3 rounded-lg bg-primary/90 px-4 py-2 text-xs font-medium text-black disabled:opacity-50"
              >
                {savingKey === t.key ? "儲存中…" : "儲存 template"}
              </button>
            </div>
          ))}
        </div>
      </details>
    );
  }

  return (
    <BackendShell title="Whatsapp 設定">
      <div className="mx-auto max-w-6xl space-y-8">
        <div>
          <h2 className="text-2xl font-semibold text-ink">Whatsapp 設定</h2>
          <p className="mt-1 text-sm text-ink/60">
            管理學生及教練訊息模板，查看 WhatsApp 發送設定及訊息紀錄。Meta 已接受代表 API 接收成功，送達情況須按實際回報確認。
          </p>
          {status ? <p className="mt-2 text-sm text-emerald-800">{status}</p> : null}
        </div>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-xl border border-ink/10 bg-surface p-4 shadow-sm ring-1 ring-ink/[0.04]">
            <p className="text-[11px] uppercase tracking-wide text-ink/55">訊息總數</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{analytics?.total_logs ?? "—"}</p>
          </article>
          <article className="rounded-xl border border-ink/10 bg-surface p-4 shadow-sm ring-1 ring-ink/[0.04]">
            <p className="text-[11px] uppercase tracking-wide text-ink/55">今日</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{analytics?.logs_today ?? "—"}</p>
          </article>
          <article className="rounded-xl border border-ink/10 bg-surface p-4 shadow-sm ring-1 ring-ink/[0.04]">
            <p className="text-[11px] uppercase tracking-wide text-ink/55">近 7 日</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{analytics?.logs_last_7_days ?? "—"}</p>
          </article>
          <article className="rounded-xl border border-ink/10 bg-surface p-4 shadow-sm ring-1 ring-ink/[0.04]">
            <p className="text-[11px] uppercase tracking-wide text-ink/55">不重複收件人</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{analytics?.unique_recipients ?? "—"}</p>
          </article>
        </section>

        <section className="rounded-xl border border-ink/10 bg-surface p-5 shadow-sm ring-1 ring-ink/[0.04]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-ink/55">Meta Cloud API 狀態</h3>
              <p className="mt-1 text-xs text-ink/50">
                {waStatus === null ? "狀態未載入，請重新整理。" : waStatus.enabled && waStatus.configured ? "自動發送已啟用，必要憑證已填寫。" : "自動發送尚未啟用或必要憑證未齊。"}
                {" "}此處只檢查系統設定，不代表 Meta 審批、憑證有效性或訊息送達狀態。
              </p>
            </div>
            <Link
              href="/wa-setup.html"
              target="_blank"
              className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface"
            >
              Embedded Signup ↗
            </Link>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <StatusBadge ok={waStatus?.enabled ?? false} label={waStatus?.enabled ? "WHATSAPP_ENABLED" : "未啟用"} />
            <StatusBadge
              ok={waStatus?.configured ?? false}
              label={waStatus?.configured ? "憑證已設定" : "憑證未齊"}
            />
            <StatusBadge ok={waStatus?.phone_number_id_set ?? false} label="Phone number ID" />
            <StatusBadge ok={waStatus?.access_token_set ?? false} label="Access token" />
            <StatusBadge ok={waStatus?.business_account_id_set ?? false} label="WABA ID" />
            <StatusBadge ok={waStatus?.app_id_set ?? false} label="App ID" />
          </div>
          <dl className="mt-4 grid gap-2 text-xs text-ink/70 sm:grid-cols-2">
            <div>
              <dt className="text-ink/45">預設語言</dt>
              <dd className="font-mono">{waStatus?.default_language ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-ink/45">Meta template map keys</dt>
              <dd className="font-mono break-all">
                {(waStatus?.template_map_keys?.length ? waStatus.template_map_keys.join(", ") : null) ?? "（未設定 WHATSAPP_TEMPLATE_MAP）"}
              </dd>
            </div>
            <div>
              <dt className="text-ink/45">DB templates（本機訊息模板）</dt>
              <dd>{analytics?.templates_count ?? "—"} · 與 Meta 核准模板及 map keys 分開計算</dd>
            </div>
            <div>
              <dt className="text-ink/45">最後一筆 log</dt>
              <dd>
                {analytics?.last_sent_at ? formatHktDateTime(analytics.last_sent_at) : "尚無"}
              </dd>
            </div>
          </dl>
        </section>

        {renderTemplateSection("Template · 學生", studentTemplates)}
        {renderTemplateSection("Template · 教練", coachTemplates)}

        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h3 className="text-lg font-semibold text-ink">已發送訊息</h3>
            <button
              type="button"
              onClick={() => {
                loadApiLogs();
                loadTemplates();
                loadStatusAndAnalytics();
              }}
              className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface"
            >
              重新載入
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-ink/10 bg-surface shadow-sm ring-1 ring-ink/[0.04]">
            <table className="min-w-full border-collapse text-left text-sm">
              <thead>
                {/* [F005][S003] Dark table headings need explicit light text, not muted body utilities. */}
                <tr className="border-b border-brand bg-brand text-white">
                  <th className="bg-brand px-4 py-3 text-xs font-semibold uppercase tracking-wide text-white">時間</th>
                  <th className="bg-brand px-4 py-3 text-xs font-semibold uppercase tracking-wide text-white">接收者</th>
                  <th className="bg-brand px-4 py-3 text-xs font-semibold uppercase tracking-wide text-white">訊息</th>
                  <th className="bg-brand px-4 py-3 text-xs font-semibold uppercase tracking-wide text-white">狀態</th>
                  <th className="bg-brand px-4 py-3 text-xs font-semibold uppercase tracking-wide text-white">操作</th>
                </tr>
              </thead>
              <tbody>
                {tableRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-ink/55">
                      尚無訊息紀錄。
                    </td>
                  </tr>
                ) : (
                  tableRows.map((row) => (
                    <tr key={row.id} className="border-b border-ink/[0.08] last:border-0 hover:bg-canvas/80">
                      <td className="whitespace-nowrap px-4 py-3 align-top text-ink/80">
                        {formatHktDateTime(row.when)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top text-ink/80">{row.recipient}</td>
                      <td className="max-w-md whitespace-pre-wrap px-4 py-3 align-top text-ink/85">{row.message}</td>
                      <td className="whitespace-nowrap px-4 py-3 align-top text-ink/80">{row.status}</td>
                      <td className="px-4 py-3 align-top">
                        {row.canResend ? <button type="button" disabled={resendingId !== null}
                          className="whitespace-nowrap rounded-lg border border-ink/15 px-3 py-1.5 text-xs disabled:opacity-50"
                          onClick={() => { setResendError(""); setConfirmRow(row); }}>人手重送</button> : "—"}
                        {row.retryCount > 0 ? <p className="mt-1 text-xs text-ink/55">已嘗試 {row.retryCount} 次</p> : null}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
        {confirmRow ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="wa-resend-title" className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-surface p-6 shadow-xl">
            <h3 id="wa-resend-title" className="text-lg font-semibold">確認重送 WhatsApp</h3>
            <p className="mt-2 text-sm">接收者：{confirmRow.recipient}。將補發以下歷史通知，日期、堂數及金額沿用原紀錄。</p>
            <p className="mt-3 whitespace-pre-wrap rounded-lg bg-canvas p-3 text-xs">{confirmRow.message}</p>
            {resendError ? <p role="alert" className="mt-3 text-sm text-red-700">{resendError}</p> : null}
            <div className="mt-4 flex justify-end gap-3">
              <button type="button" disabled={resendingId !== null} onClick={() => setConfirmRow(null)} className="rounded-lg border px-4 py-2 text-sm">關閉</button>
              <button type="button" disabled={resendingId !== null || !tableRows.find(row => row.id === confirmRow.id)?.canResend}
                onClick={() => void resendMessage()} className="rounded-lg bg-primary px-4 py-2 text-sm disabled:opacity-50">{resendingId ? "重送中…" : "確認重送"}</button>
            </div>
          </section>
        </div> : null}
      </div>
    </BackendShell>
  );
}
