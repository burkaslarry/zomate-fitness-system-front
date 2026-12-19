# [F005][S003] Pending-payment alert — draft / 待確認付款提醒草稿

Status: Not activated, not sent. No Meta template has been created or submitted by this release.
狀態：未啟用、未發送；本次未建立或提交 Meta template。

## Confirm with Fung / 請 Fung 確認

Fung，待 Admin 確認付款提醒建議每新增一筆就發一次，唔再比較昨日淨差額，避免新付款同已處理付款互相抵銷而漏報。

建議文案：

> Zomate Fitness｜待確認付款通知
>
> 有 1 筆新付款等待 Admin 確認。
> 學生：{{1}}
> 項目：{{2}}
> 金額：HKD {{3}}
> 提交時間（香港）：{{4}}
> 請登入 Master 工作台 → 付款紀錄查閱付款證明及確認。
> 此訊息只作提醒，不代表款項已獲確認。

請確認文案、接收 WhatsApp 號碼，以及是否每筆新待確認付款都需要通知。金額缺漏時應顯示「未填」，不能假設為零。

## Template / 範本

Proposed key: `admin_pending_payment_alert` (proposal only). Language: `zh_HK`.
建議申請獨立 template，沿用現有學生／教練收款 template 並不合適。類別可先以 Utility 申請，最終分類及批准由 Meta 決定；未批准前不承諾可主動發送。

After wording, recipient and template approval: implement one durable event per payment's first transition into pending confirmation, transaction-safe enqueue, duplicate protection and retries with the established notification pipeline. Existing pending records must not cause a historical notification flood. Missing recipient/template must fail closed. Do not activate from a browser page or trigger sends from payment exports.

確認後才實作並啟用背景通知：每筆付款首次進入真正待確認狀態時建立持久事件、交易提交後發送、防重複及重試；現有待確認紀錄不補發歷史通知。缺少收件人或已批准 template 時保持停用。付款匯出不得觸發發送。
