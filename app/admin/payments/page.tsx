"use client";

/**
 * [F004][S002]
 * Feature: Admin Reports & Financials
 * Step: Global payment records panel — search, filter, CSV/ZIP import-export
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BackendShell from "../../../components/backend-shell";
import PaymentRecordsTable from "../../../components/payment-records-table";
import { alertApiError, api, downloadBlobFile, uploadCsv } from "../../../lib/api";
import { openWhatsAppLink } from "../../../lib/whatsapp-utils";
import type { PaymentRecordRow } from "../../../types/api";

const STATUS_OPTIONS = [
  { value: "", label: "全部" },
  { value: "pending_confirmation", label: "待確認" },
  { value: "paid", label: "付款已確認" },
  { value: "outstanding", label: "待付" },
  { value: "missing_receipt", label: "缺收據" }
] as const;

export default function AdminPaymentsPage() {
  const [rows, setRows] = useState<PaymentRecordRow[]>([]);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  /** [F004][S002] Reveal payment filters and import/export tools on demand. */
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [coachId, setCoachId] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [coaches, setCoaches] = useState<Array<{ id: number; full_name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [receiptUploadBusyId, setReceiptUploadBusyId] = useState<string | null>(null);
  const [ioStatus, setIoStatus] = useState("");
  /** [F004][S002] Native modal traps focus; synchronous guard prevents duplicate downloads. */
  const exportDialog = useRef<HTMLDialogElement | null>(null);
  const exportLock = useRef(false);
  const [exportFormat, setExportFormat] = useState<"xlsx" | "zip">("xlsx");
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  const importRef = useRef<HTMLInputElement | null>(null);
  const loadSequence = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const seeded = params.get("status");
    if (seeded) setStatus(seeded);
  }, []);

  // [F004][S007] A slower previous filter request cannot overwrite the latest selection.
  const reload = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    try {
      const res = (await api.paymentRecords({
        status: status || undefined,
        q: search.trim() || undefined,
        start_date: dateFrom || undefined,
        end_date: dateTo || undefined,
        coach_id: coachId ? Number(coachId) : undefined,
        sort_order: sortOrder === "newest" ? "desc" : "asc"
      })) as { records?: PaymentRecordRow[] };
      if (sequence === loadSequence.current) setRows(Array.isArray(res.records) ? res.records : []);
    } catch (e) {
      if (sequence !== loadSequence.current) return;
      alertApiError(e);
      setRows([]);
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [status, search, dateFrom, dateTo, coachId, sortOrder]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    api.coaches().then((res) => {
      const body = res as { coaches?: Array<{ id: number; full_name: string }> } | Array<{ id: number; full_name: string }>;
      setCoaches(Array.isArray(body) ? body : body.coaches ?? []);
    }).catch(() => setCoaches([]));
  }, []);

  // [F004][S007] Inclusive Hong Kong calendar dates and deterministic payment time ordering.
  const visibleRows = useMemo(() => rows
    .filter((row) => !coachId || String(row.coach_id ?? "") === coachId)
    .filter((row) => {
      const timestamp = new Date(row.created_at).getTime();
      if (!Number.isFinite(timestamp)) return !dateFrom && !dateTo;
      return (!dateFrom || timestamp >= new Date(`${dateFrom}T00:00:00+08:00`).getTime()) &&
        (!dateTo || timestamp <= new Date(`${dateTo}T23:59:59.999+08:00`).getTime());
    })
    .sort((a, b) => (sortOrder === "newest" ? -1 : 1) * (new Date(a.created_at).getTime() - new Date(b.created_at).getTime())), [rows, coachId, dateFrom, dateTo, sortOrder]);

  function exportQuery(): string {
    const sp = new URLSearchParams();
    if (status) sp.set("status", status);
    if (search.trim()) sp.set("q", search.trim());
    if (dateFrom) sp.set("start_date", dateFrom);
    if (dateTo) sp.set("end_date", dateTo);
    if (coachId) sp.set("coach_id", coachId);
    sp.set("sort_order", sortOrder === "newest" ? "desc" : "asc");
    const qs = sp.toString();
    return qs ? `?${qs}` : "";
  }

  /** [F004][S002] Export every matching record with current filters; failures remain retryable. */
  async function onExport() {
    if (exportLock.current) return;
    exportLock.current = true;
    setExportBusy(true);
    setExportError("");
    setIoStatus("");
    try {
      await downloadBlobFile(`/api/admin/payment-records/export.${exportFormat}${exportQuery()}`, exportFormat === "zip" ? "payment-records-export.zip" : "payment-records.xlsx");
      setIoStatus("檔案已準備，已開始下載。");
      exportDialog.current?.close();
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "匯出失敗，請重試。");
    } finally {
      exportLock.current = false;
      setExportBusy(false);
    }
  }

  async function onImportFile(f: File | null) {
    if (!f) return;
    setIoStatus("匯入中…");
    try {
      const res = await uploadCsv("/api/admin/payment-records/import", f);
      setIoStatus(
        `匯入完成：新增 ${res.imported ?? 0}，更新 ${res.updated ?? 0}，收據檔 ${res.receipts_saved ?? 0}，略過 ${res.skipped ?? 0}`
      );
      console.log("[F004][S002] Success: payment records imported", res);
      await reload();
    } catch (e) {
      alertApiError(e);
      setIoStatus("");
      console.error("[F004][S002] Error: payment records import failed.");
    } finally {
      if (importRef.current) importRef.current.value = "";
    }
  }

  async function handleDelete(row: PaymentRecordRow) {
    if (row.record_type !== "renewal" && row.record_type !== "receipt") return;
    const label = `${row.student_name} · ${row.label}`;
    const reverse =
      row.record_type === "renewal"
        ? window.confirm(
            `確定刪除付款紀錄？\n${label}\n\n將一併扣回此筆續會加上的堂數（如有）。`
          )
        : window.confirm(`確定刪除收據紀錄？\n${label}`);
    if (!reverse) return;
    setDeletingId(row.id);
    try {
      await api.deletePaymentRecord(row.record_type, row.ref_id, row.record_type === "renewal");
      await reload();
    } catch (e) {
      alertApiError(e);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRequestReceiptUpload(row: PaymentRecordRow) {
    if (row.status !== "missing_receipt" || row.receipt_id || row.receipt_url) return;
    setReceiptUploadBusyId(row.id);
    try {
      const res = (await api.requestReceiptUpload(row.student_id)) as {
        whatsapp?: { wa_me_url?: string };
      };
      const url = res.whatsapp?.wa_me_url;
      if (url) openWhatsAppLink(url);
    } catch (e) {
      alertApiError(e);
    } finally {
      setReceiptUploadBusyId(null);
    }
  }

  return (
    <BackendShell title="付款紀錄">
      <div className="mx-auto max-w-6xl space-y-5">
        <div>
          <h2 className="text-xl font-semibold text-ink sm:text-2xl">付款紀錄</h2>
          <p className="mt-1 text-sm text-ink/65">
            全館學員交易、續會、收據與分期紀錄。「附件」欄可開啟已上傳文件，或直接上傳付款證明；上傳後仍需按「Admin 確認付款」確認收款。匯出可選 Excel 或 Excel＋付款證明（ZIP）。
          </p>
        </div>
        <button type="button" aria-expanded={filtersOpen} aria-controls="payment-filters" onClick={() => setFiltersOpen(!filtersOpen)} className="min-h-11 rounded-lg border border-ink/15 bg-surface px-4 py-2 text-sm font-semibold">
          {filtersOpen ? "收起篩選及匯入／匯出" : "篩選及匯入／匯出"}
        </button>
        <div id="payment-filters" hidden={!filtersOpen}>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <label className="text-xs text-ink/60">開始日期<input aria-label="付款開始日期" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="mt-1 block rounded-lg border border-ink/15 bg-surface px-3 py-2.5 text-sm" /></label>
          <label className="text-xs text-ink/60">結束日期<input aria-label="付款結束日期" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="mt-1 block rounded-lg border border-ink/15 bg-surface px-3 py-2.5 text-sm" /></label>
          <select aria-label="按教練篩選" value={coachId} onChange={(e) => setCoachId(e.target.value)} className="rounded-lg border border-ink/15 bg-surface px-3 py-2.5 text-sm"><option value="">全部教練</option>{coaches.map((coach) => <option key={coach.id} value={coach.id}>{coach.full_name}</option>)}</select>
          <select aria-label="付款時間排序" value={sortOrder} onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")} className="rounded-lg border border-ink/15 bg-surface px-3 py-2.5 text-sm"><option value="newest">時間：最新優先</option><option value="oldest">時間：最舊優先</option></select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full rounded-lg border border-ink/15 bg-surface px-3 py-2.5 text-sm sm:w-auto"
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value || "all"} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜尋學員姓名 / 電話 / 項目"
            className="min-w-0 flex-1 rounded-lg border border-ink/15 bg-surface px-3 py-2.5 text-base sm:text-sm"
          />
          <button
            type="button"
            onClick={() => void reload()}
            className="w-full rounded-lg bg-primary/90 px-4 py-2.5 text-sm font-semibold text-black sm:w-auto"
          >
            搜尋
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setExportError(""); exportDialog.current?.showModal(); }}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-2 text-sm font-medium text-ink hover:border-primary/40"
          >
            匯出
          </button>
          <label className="cursor-pointer rounded-lg border border-ink/15 bg-canvas px-3 py-2 text-sm font-medium text-ink hover:border-primary/40">
            匯入 CSV／Excel／ZIP
            <input
              ref={importRef}
              type="file"
              accept=".csv,.xlsx,.xls,.xlsm,.zip,text/csv,application/zip,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => void onImportFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        {ioStatus ? <p role="status" className="text-sm text-ink/60">{ioStatus}</p> : null}
        </div>

        {/* [F004][S002] Keep this modal open during export; Escape cannot bypass the busy guard. */}
        <dialog ref={exportDialog} aria-labelledby="payment-export-title" onCancel={event => { if (exportLock.current) event.preventDefault(); }} className="m-auto w-[min(92vw,28rem)] rounded-xl border border-ink/15 bg-surface p-5 text-ink backdrop:bg-black/40">
          <h2 id="payment-export-title" className="text-xl font-semibold">匯出付款紀錄</h2>
          <p className="mt-2 text-sm text-ink/65">匯出全部符合目前篩選及排序的紀錄，不限本頁。Excel 支援中文，電話保留文字格式。</p>
          <fieldset disabled={exportBusy} className="my-4 space-y-3">
            <legend className="sr-only">匯出格式</legend>
            <label className="flex min-h-11 items-center gap-3"><input type="radio" name="export-format" checked={exportFormat === "xlsx"} onChange={() => setExportFormat("xlsx")} />Excel（付款總表 .xlsx）</label>
            <label className="flex min-h-11 items-center gap-3"><input type="radio" name="export-format" checked={exportFormat === "zip"} onChange={() => setExportFormat("zip")} />Excel＋付款證明文件夾（ZIP）</label>
          </fieldset>
          {exportBusy && <p role="status" className="my-3 flex items-center gap-2"><span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-ink/20 border-t-ink" />匯出中，請稍候…</p>}
          {exportError && <p role="alert" className="my-3 break-words text-sm text-red-700">{exportError}</p>}
          <div className="flex justify-end gap-3"><button type="button" disabled={exportBusy} onClick={() => exportDialog.current?.close()} className="min-h-11 rounded-lg border border-ink/15 px-4 disabled:opacity-50">取消</button><button type="button" disabled={exportBusy} onClick={() => void onExport()} className="min-h-11 rounded-lg bg-primary px-4 font-semibold text-black disabled:opacity-50">{exportBusy ? "匯出中…" : "開始匯出"}</button></div>
        </dialog>

        {loading ? <p className="text-sm text-ink/55">載入中…</p> : null}
        {deletingId ? <p className="text-sm text-ink/55">刪除中…</p> : null}
        <PaymentRecordsTable
          rows={visibleRows}
          showStudent
          emptyText="沒有符合條件的付款紀錄。"
          onDelete={handleDelete}
          onRequestReceiptUpload={handleRequestReceiptUpload}
          onReceiptUploaded={reload}
          onPaymentConfirmed={reload}
          canConfirmPayment
          receiptUploadBusyId={receiptUploadBusyId}
        />
      </div>
    </BackendShell>
  );
}
