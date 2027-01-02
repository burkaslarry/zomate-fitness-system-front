# Zomate Fitness Frontend

`[F003][S001]` Partner search reads **1:2 共用堂數（主學生姓名），請以下方所選套餐為準**.

`[F003][S001]` Check-in search labels linked partners as sharing package credit;
today's course cards show the linked primary student's name and package-specific remaining lessons from the API.
1:2 第二位搜尋結果提示共用堂數，課堂卡顯示主學生該套餐餘堂，不再以個人 0 堂誤導。

`[F002][S001]` Course enrollment loads only the newest ten students and searches the full roster server-side (300ms debounce). Selected students remain as removable name chips across searches. 新增課程只載入最新十位學生，其餘以姓名／電話搜尋；已選學生以可移除 chips 保留。

`[F008][S007]` Admin schedule defaults to week with previous/next week navigation; lesson and personal-event requests use only the selected week, calendar month, or day. Totals are labelled for that period, not misleading monthly totals. 管理員排程預設週，只讀取所選週／月／日，統計同步顯示該時段。Regression: `tests/admin-bounded-loading.spec.ts`.

`[F008][S005]` Coach roster loads independently from payments/pending scheduling. Loading and retryable failures no longer appear as zero assigned students; only a successful empty response shows the empty state. 教練學生名單獨立載入，顯示載入中／失敗重試，只有成功回傳空名單才顯示沒有指派學生。Regression: `tests/coach-roster-loading.spec.ts`.

`[F008][S005]` Phone month date taps now open the selected day's week/agenda in Schedule, keeping the + booking action available without visiting the read-only day page. 手機月曆撳日期直接留在 Schedule 顯示該日，保留「＋」新增安排，毋須先返回月曆。Regression: `tests/coach-month-date-booking.spec.ts`.

`[F004][S002]` Coach installment receipt uploads target the installment plan when a
payment card also carries its linked course ID; ordinary course uploads keep their course ID.
教練上載第二期等付款證明時，若卡片同時有課程及分期計劃 ID，只提交分期計劃，避免被後端拒絕。

`[F005][S003]` WhatsApp settings: both student and coach template editors are collapsed
by default; sent-message table headings use white text on the dark brand background.
WhatsApp 設定：學生及教練範本文字預設收起，按開才顯示；已發送訊息表頭用深色底、白色字。

`[F003][S001]` Public student check-in never subscribes to the global attendance stream;
only the result of the current submission is displayed. 學生簽到頁移除跨學生即時回饋，
只保留本次提交結果；後端舊 `/ws/checkins` 入口拒絕連線。

`[F004][S002]` Master student-detail course cards show **套餐編號 #course_id** below
the title, including historical/deleted cards. This is the existing enrollment
record ID, not a check-in PIN; no identifier or payment data is changed.
Master 學生套餐卡顯示固定課程記錄編號，方便識別同名套餐，與簽到 PIN 分開。

`[F004][S002]` Payment cards show course-name and installment/full-payment chips. API merges explicitly linked course/plan mirrors, retaining distinct purchases. 付款卡顯示課堂及分期／全數付款標籤；同一課程分期鏡像去重，不合併真正不同報名。

`[F004][S002]` Coach payment follow-up cards (mobile/desktop) display package-specific money to collect and a separate amount awaiting Admin approval. Unknown amounts are labelled, not shown as zero. 教練付款待跟進顯示該 package 尚待收款及待確認款項，缺金額明示未設定，避免重複收款。

`[F002][S003][F011][S001]` Quick start: enter a category name containing `1:2` or 一對二 in Settings → Branches / Course categories. The API automatically saves its paired ratio. Staff/coach Reg Course and admin enrollment read that saved configuration and require the second registered student's phone/profile. Deploy the backend first.
快速開始：設定 → 分店／課堂種類，輸入含 `1:2` 或「一對二」名稱，後端自動保存雙人比例，毋須另選比例。職員／教練報 Course 及管理員報名讀取已存設定，要求第二位已登記學生電話及資料；先部署後端。

`[F008][S007]` Coach filters show the full fetched roster by default, with All coaches selected. Unselected chips have a thin border; selected chips add a thick outline and static neon glow, with accessible pressed states. 教練篩選預設顯示完整已載入名單並選取「全部教練」；未選用幼框，已選加粗外框及靜態霓虹光暈，支援輔助工具讀取選取狀態。

`[F008][S007]` Quick start: coach multi-select stays visible beside the schedule Filter button on mobile and desktop; date, branch, event and category filters remain collapsible. All calendar views and totals share the selection. 快速開始：排程「篩選」旁常駐教練多選，手機及桌面毋須展開即可揀教練；日期、分店、事項及類別仍可收起，月／日／排程及統計沿用同一選擇。

`[F004][S002]` Payments → Export opens an accessible Excel/ZIP chooser with spinner, duplicate-submit protection and retryable errors; all current filters are retained. 付款匯出彈窗可選 Excel／付款證明 ZIP，包含轉圈、防重複及重試，沿用目前篩選。

`[F006][S002]` Navigation uses Overview, Members, Scheduling, Payments, Coaches and Settings without changing routes or permissions. 選單分總覽、會員、課堂與排程、收費、教練、設定；原網址及權限不變。

`[F005][S003]` New pending-payment bot alerts remain pending Fung's wording, recipient and Meta template approval; this UI release does not activate or send them. 新待確認付款 bot 通知須待 Fung 確認文案、收件人及 Meta template；本次不啟用或發送。

`[F008][S005]` Coach dashboard: monthly check-ins occupy the fourth summary tile; student totals appear on the Students tab and remain independent of filters. Only the dashboard pending-schedule shortcut is hidden; booking/cancellation is unchanged. 教練儀表板右下摘要格顯示本月簽到，學生總數搬至學生頁面且不受篩選影響；只移除儀表板待排程顯示，不改排堂／取消流程。

`[F008][S005]` Quick start: the coach dashboard adds only the current month's check-in count, using the same coach-scoped ledger summary as Review. Unavailable totals show a dash; full records and package progress remain in Review.
快速開始：教練儀表版只新增「本月簽到」數字，沿用「回顧」本人出勤摘要；未能載入顯示破折號，完整記錄及 Package 進度保留於「回顧」。

`[F005][S003]` Coach student details offer a manual “通知學生” WhatsApp link for the selected package's next booked lesson in Hong Kong time: `Hello, 提提你 DD/MM/YYYY HH:mm Zomate Fitness 見😁`. The coach reviews and sends; no message template or automatic dispatch is used.
教練學生詳情「通知學生」以所選 package 下一堂實際預約日期／時間開啟 WhatsApp 預填訊息，由教練核對再發送，不使用 message template；沒有未來預約則提示先排程。

`[F006][S002]` Master navigation groups coach profiles under Coaches and uses bold group labels; the mobile schedule shortcut opens student lessons and coach scheduling.
Master 選單將教練資料歸入「教練」，群組標題加粗；手機排程捷徑開啟學生課堂與教練排程。

`[F004][S001][S002]` Dashboard omits duplicate shortcut/course/QR panels; payment filters and file tools expand on demand. `[F008][S007]` Schedule filters expand on demand; private times remain on the calendar without a duplicate coach-profile list.
總覽移除高頻捷徑、Course Management、QR 功能中心；付款及排程篩選按鈕展開。教練私人時段只於月曆顯示，教練資料頁不再重複列出。

`[F008][S007]` Staff month cells preview the first three chronological events and
show the daily total. Date / view-all opens the complete filtered daily agenda;
day and agenda views display the selected day's event count.
職員月曆每日只預覽頭三項，按日期／查看全部開啟當日完整排程，日及排程顯示事項總數。

`[F004][S002]` Payment attachment links and white detail buttons use black labels;
the action column reserves width and prevents vertical text wrapping.
付款表格白底操作用黑字，詳情按鈕保持橫排及可點按大小。

`[F004][S002]` Payment records show an **附件** column by default. Existing proofs
have open/download links; missing proofs have a direct file-upload control. Uploads
reuse the scoped evidence endpoint, refresh the list and do not send WhatsApp or
confirm payment. 付款紀錄預設顯示附件，有文件可開啟／下載，無文件可直接上傳。
`[F008][S007]` Staff lesson entries now share `/admin/coach-schedule`, with month/day/agenda
views and coach/category/branch/event filters. 舊學生／教練上堂入口導向統一月／日／排程頁。
`[F004][S008]` Installments expose labelled period, amount, due, status, paid-date and document columns.
`[F006][S002]` Navigation removes the student-entry item while preserving public student routes.

`[F006][S001–S002][F004][S001]` Reference UI: cream cards, brown primary actions
and table headings, grouped navigation, four-column desktop dashboard and shortcuts.
介面依照確認截圖：暖白卡片、深啡操作／表頭、分組選單、四欄營運總覽及高頻捷徑。
`[F001][S004]` Student detail → **查看 PAR-Q** opens health details on demand;
profile editing and signatures also open explicitly. 學生詳情預設收起 PAR-Q、編輯表單及簽名。

`[F006][S001–S002]` Login, menus and backend tables share warm white surfaces,
thin borders and peach actions. 登入、選單、後台表格統一暖白底、幼邊框及桃色操作。

`[F007][S004]` Quick start: use the top-right **Master平台 / 教練平台** button to
switch workspace. To change your Master password, open **系統帳號 → your account
→ 重設密碼** and enter your current password plus a 12–64-character new password.
快速開始：右上角切換平台；Master 改密碼移至「系統帳號 → 本人帳戶 → 重設密碼」。
`[F007][S003]` Active account cards show coach links; disabled accounts retain history.
帳戶列表顯示綁定教練，停用帳戶保留歷史資料。

`[F008][S005]` Daily lesson **WhatsApp 提醒** opens a manual reminder containing the
booked Hong Kong date/time; the coach reviews and sends it. 每日課堂按 WhatsApp 提醒，
預填 `Hello, 提提你（日期） (時間） Zomate Fitness 見😁`，由教練確認發送。

`[F005][S004]` WhatsApp settings adds **人手重送** with an in-page historical-message
preview, confirmation, attempt count and result. Meta acceptance remains distinct from delivery.
WhatsApp 設定可預覽及確認補發失敗訊息，顯示次數及結果；已接受／結果未明的通知停用重送。

`[F003][S003]` Month cards prioritize student names/private-event text instead of lesson ordinals; package counts remain in event details. 月曆卡顯示時間、學生姓名／私人事項內容，堂數保留於詳情。

`[F003][S003]` Coach calendar: student lessons use blue, new-student trials red, and private events choose a saved colour under 其他事項 → 事項顏色. 教練日曆學生課堂統一藍色，試堂固定紅色，其他事項可選顏色並保存。

`[F003][S009]` Admin proxy cancellation uses an in-page confirmation with visible API errors, including browsers that suppress native dialogs. Admin「代取消」改用頁面確認視窗，手機停用原生對話框仍可操作，錯誤直接於視窗顯示。

`[F003][S009]` Quick start: Admin homepage booking cards or coach daily agenda → **代取消** → confirm the single lesson. Past unchecked sessions are cancellable; attended lessons stay locked.
快速開始：Admin 首頁預約卡或教練每日課堂 →「代取消」→ 確認單堂；過時未簽到仍可取消，已簽到維持鎖定。

`[F008][S005]` Coach → Students → student detail → fourth **基本資料** tab shows saved birthday, student ID, HKID prefix, contact/emergency contacts and other recorded basics; unavailable fields show 未記錄.
教練 → 學生 → 學生詳情 → 第 4 個「基本資料」顯示生日、學生 ID、身份證頭 4 碼、聯絡／緊急聯絡人等已存資料；缺項顯示「未記錄」。

`[F004][S002]` Master first-payment deduction accepts 0.5-credit increments and explicitly confirms attendance on actual booked dates; students need no additional QR for recorded first lessons.
Master 首期扣堂支援每 0.5 堂，確認已實際上課及按排程記錄出勤；已記錄首堂毋須再掃 QR。

`[F003][S005]` Course history displays API-calculated unbooked credits, preserving 1.5-hour bookings rather than subtracting appointment counts.
逐堂記錄的待排課堂數由 API 按已排時數計算；兩次 1.5 小時等於已排 3 堂。

`[F002][S003]` Course registration supports 2, 3 or 5 installments; individual amounts may be zero when their sum matches the positive package total.
報 Course 可選 2／3／5 期；個別期數可填 $0，各期加總須等於正數課程總額。

`[F005][S003]` WhatsApp student template editors default to collapsed. API status reflects configuration only; DB template counts are separate from Meta mappings/approval. 學生模板預設收起；API 狀態只反映設定，DB 模板數量與 Meta 對應及審批分開。

`[F003][S003]` Private-time month dropdown uses YYYY-MM, covering five years before/after the current month. 私人時段月份下拉選單以 YYYY-MM 顯示，可查看前後五年的月份。

`[F003][S003]` Master quick start: 教練管理 → 教練私人時段; select month and coach (default all). Both Master accounts see their own and other coaches' dates/times, including all-day blocks, without titles or notes.
Master 快速開始：「教練管理」上方「教練私人時段」可按月份／教練查看（預設全部），包含自己及其他教練；只顯示日期時段，不顯示私人內容或備註。

`[F003][S003]` Quick start: staff coach day/month calendars include personal busy periods; private notes are excluded by the backend. 快速開始：職員教練日／月曆顯示私人事項時段，私人備註由後端隱藏。

`[F004][S001]` Quick start: Admin homepage → 收款總覽 shows monthly/daily Admin-confirmed HKD and all pending amounts; 付款紀錄 opens the existing payment queue. Dates use Hong Kong confirmation time; missing data shows a dash.
快速開始：Admin 首頁「收款總覽」可查看本月／今日 Admin 已確認港元及所有待確認總額，按「付款紀錄」進入原有付款頁；按香港確認時間計算，未載入顯示破折號。

### [F001][S001] Optional English name / 選填英文名

The step-one readiness check accepts an empty English name. / 第一步英文名留空仍可正常按「下一步」。

Quick start: enter the full English name (Chan Tai Man) and optionally a preferred English name (Alan Chan) on registration. Coach views show Alan Chan (Chan Tai Man) when provided, otherwise the full name alone.

快速開始：新入會填英文全名（Chan Tai Man），英文名（Alan Chan）為選填；有填時教練介面顯示 Alan Chan (Chan Tai Man)，冇填則只顯示全名。

### [F002][S001] Alipay payment method / Alipay 付款方式

Release tag / 版本標籤：`prod/1.37` (frontend only / 只更新前端).

Payment entry, student renewal and installment proof forms include Alipay (`alipay`); payment records display the same label. This records a payment method only, not an Alipay payment gateway integration.

付款表單、學生續費及分期付款證明可選 Alipay，付款紀錄亦顯示 Alipay。此功能只記錄付款方式，並非接駁 Alipay 收款服務。

### [F008][S006] Booking remarks / 預約備註

Quick start: Lessons → + → choose student/package → optional Booking remark → confirm. Daily booking cards show the saved text and an Add/Edit remark action. Student-page booking forms also accept notes. Empty text clears a note; failed saves retain the draft for retry. Notes follow that booking through rescheduling, not the entire package.

快速開始：課堂 → ＋ → 選學生及套票 → 填「Booking 備註（選填）」→ 確認。每日卡片直接顯示備註，並可新增／編輯；學生頁新增預約亦支援。清空後儲存可移除文字，失敗會保留草稿。備註跟隨單次預約，不會傳到其他堂。

Mobile editing: tap anywhere in the note panel to edit. The full-width target and save/cancel buttons are at least 56px tall; the focused textarea uses 16px text to avoid iOS input zoom.

手機編輯：點擊整個備註區即可修改，毋須準確按中文字。全闊入口及儲存／取消按鈕至少高 56px；輸入框自動聚焦，16px 字體避免 iOS 輸入時自動放大。

Daily cards show Add/Edit remark controls only after tapping the right-hand ⋯; saved notes remain visible when collapsed. / 每日卡片需先撳右邊 ⋯ 才顯示新增／編輯備註操作；收起時仍顯示已儲存備註，無備註則不佔額外空間。

### [F007][S004] Workspace switch / 工作台切換

Verified linked accounts see Master / personal coach buttons in the shared shell. Switches are authorized by the API and reload the destination to discard previous workspace data. Deploy the backend and apply verified account links first; no privileges are inferred from browser settings.

已核實綁定的帳戶可切換 Master／本人教練工作台，毋須登出。切換由後端授權並重新載入頁面；先部署後端及核實帳戶綁定。Fung 統一使用 `funglo`。

### [F004][S001] Pending payment confirmation / 待確認付款

Admin homepage always shows the pending-confirmation count, including zero, with a link to `/admin/payments?status=pending_confirmation`. The payment page opens with the existing confirmation controls and status filter. Master uses the same Admin view.

後台首頁（包括 Master 登入）顯示「待 Admin 確認付款」數字及入口；點入直接篩選待確認付款，與未付清／缺收據分開。

### [F003][S005] Active packages and scoped receipts / 有效套票與收據

Release tag: `prod/1.33` (2026-12-03), paired with backend `prod/1.33`. Waived proof displays “無需上傳付款證明”; it does not change Admin-confirmed paid status. Official PDF availability remains separate from uploaded proof availability.

版本標籤：`prod/1.33`，配合同版本後端。舊套票豁免上傳證明不影響已確認付款；上傳憑證與正式收據 PDF 分開處理。

Coach roster cards and booking choices show packages with remaining credits only. Student details retain completed package history. Each package's payment card contains its own linked proof downloads and official receipt PDF button when available; all downloads use the authenticated API.

教練日常學生列表及排課選項只顯示有剩餘堂數的套票；學生詳情保留已完成套票。付款憑證與正式收據按所屬套票放在一起，使用登入授權下載。

`[F003][S005]` Student details → Activity shows check-in time, package and lesson date.
學生詳情 → 活動紀錄可查看簽到時間、課程及上課日期；補登紀錄獨立標示。

### [F003][S002] Existing student check-in / 舊生簽到
Import the old package's total and already-used lessons, then book its remaining lessons.
Students scan check-in QR, choose their name, select today's package/time from the dropdown and enter that package PIN.
A single eligible lesson is selected automatically; completed lessons/packages are excluded.
舊生先填舊 package 總堂及已上堂數，再排剩餘課堂。學生掃簽到 QR → 揀姓名 → 揀今日課程／時間 → 輸入該課程 PIN。
當日只有一堂會自動選擇；已簽到或已用完的課程不會再提供選擇。續約另開新 package，保留舊課程歷史。

### [F008][S005] Coach mobile workspace / 教練手機工作台 (2026-12-02)

`[F008][S005]` Review separates current packages (remaining > 0) and completed packages (remaining ≤ 0), with separate counts and a switchable detail list defaulting to current packages.
回顧頁分開顯示現有及已完成 Package 數量，明細預設顯示現有 Package，可切換查看已用完堂數的紀錄。

`[F003][S009]` Coaches may cancel an unsigned single lesson at least one minute before its start (Hong Kong time). Rescheduling and whole-course cancellation policies are unchanged.
教練可於開課前最少 1 分鐘取消未簽到的單堂課程（香港時間）；改期及取消整個課程規則不變。

`[F008][S005]` Scheduled lesson cards show lesson order (第 1/10 堂 through 第 10/10 堂), independent of the package's current remaining balance. Student/package summaries retain remaining credits.
排程課堂卡按每堂次序顯示「第 1/10 堂」至「第 10/10 堂」，不隨目前餘額變成 0/10；學生及 Package 摘要保留餘下堂數。

`[F003][S005]` Student payments show package, branch, course amount, confirmed received amount and payment dates. Package cards include branch and money; coach package balances use remaining/purchased (5/10), including original imported paper lessons only in the original package total.
學生收費頁顯示 package、分店、課程金額、已確認收款及付款日期；Package 卡補充分店和金額，教練各 package 餘額統一以 5/10 顯示（剩餘／總購買堂數），舊帳已上堂數只計入原有 package。

Phone Month: tap any part of a date cell (including an event label) to push `/coach-portal/events/[day]`, showing all actual lessons and personal/cross-day events on that date. Return restores Month and the selected date; desktop calendar interactions are unchanged.
手機月曆：點日期格任何位置（包括課堂標籤），推入當日課堂／事項獨立頁；包含私人及跨日事項。返回會保留月份視圖及所選日期；桌面操作不變。

`[F003][S005]` Mobile Students → student now pushes `/coach-portal/students/[studentId]`, with a back link, profile card, package selector, renewal registration link, month-grouped actual lesson records, payment receipts and package progress. Desktop keeps the existing management sheet. No training-plan or income feature is added.
手機學生名單點入學生，推入獨立學生詳情頁；提供返回、學生資料、個別 package 堂數、續約入口、月份分組課程紀錄、收費／收據及 package 進度。桌面保留原有管理面板；不新增訓練菜單或收入計算。

Coach Lessons tab: on every screen size, Week shows the seven-day selector and selected-day student lesson list; only Month shows the calendar. The extra agenda/day/three-day controls are excluded from this tab. Shared admin calendar views remain unchanged.
教練「課堂」分頁：所有螢幕尺寸統一，週只顯示七日日期列及所選日期學生課堂清單；只有月才顯示月曆。此分頁不顯示行程／日／3日選項；管理員共用日曆維持原有視圖。

Mobile lesson update: the tab is named 課堂. Week/month controls precede date selection and daily cards (time, student, package balance, attendance, overflow actions). Changing calendar views reuses loaded sessions and never reboots authentication or reloads payments/students. Failed range requests retain data and expose an explicit retry.
手機課堂更新：底部分頁改稱「課堂」，按參考圖採用週／月選擇、七日日期列及當日卡片；改期／取消收進「⋯」。切換視圖不重啟登入或重載付款／學生資料；載入失敗保留已有資料並提供重試。

Quick start: sign in as COACH → Dashboard → Schedule / Students / Review. Dashboard shows real confirmed lessons, next/current time slot (attendance remains separate), student count and package low-credit reminders. No income, salary or commission calculations. Schedule defaults to this week with today selected; iPhone shows seven date buttons and an expanded selected-day agenda. Tap the month title to open the month picker; day / 3-day / month / agenda and desktop Google Calendar time grids remain available. Student filters use individual package balances (low = more than zero and at most three credits); completed requires all known packages exhausted and does not imply pending renewal. Existing payment/receipt actions remain under Students → Payment records / receipts. Review reuses the monthly attendance ledger. Home-indicator safe-area spacing protects bottom navigation and add button.

快速開始：教練登入 → 儀表板 → 課表／學生／回顧。儀表板只顯示課堂及 package 進度，不計收入／薪金／佣金。課表預設本週及今日，手機顯示星期日期列與當日課堂清單；點月份展開月曆，保留 Google Calendar 時間格。學生可篩選進行中、快上完（剩 0 至 3 堂之間，不包括 0）、已上完；付款及收據入口保留在學生頁。回顧沿用實際月度出勤記錄。程式：`components/coach-overview.tsx`, `components/coach-portal-bottom-nav.tsx`, `components/coach-schedule-calendar-nav.tsx`, `app/coach-portal/page.tsx`。測試：`tests/coach-package-refresh.spec.ts`。

### [F008][S005] Coach calendar / 教練日曆
Calendar blocks show the current package's remaining lesson credits (including zero and half lessons).
The selected month cell has a darker highlight; tap anywhere in its empty area to select the date.
日曆色塊顯示該 package 餘下堂數；整個日期格可點選，所選日期以深色圓點及橙色框標示。
`[F003][S009]` Private-item cancellation uses the personal-block API and explicitly confirms the full date span.
其他事項移除前清楚確認整段日期，不會呼叫學生課程取消接口或扣堂。
Attendance status defaults to 未簽到 until the lesson ends in Hong Kong time; only then can it become 缺席.
出勤狀態以香港時間及該堂結束時間判斷，未到下課時間不會預先顯示缺席。

Feature code **F015** (`Features F015:AdminChromeFrontend -- …`) is documented in `components/backend-shell.tsx` for the bilingual admin chrome. Backend codes **F001–F014** and verifier **F016** are summarized in `../zomate-fitness-system-back/README.md`.

繁體中文使用手冊：[`docs/USER_GUIDE.zh-Hant.md`](docs/USER_GUIDE.zh-Hant.md)。

Next.js + Tailwind UI for:

- Student onboarding and PAR-Q / disclaimer flow (F01)
- Trial purchase, course creation, course categories, and lesson balance updates (F02)
- QR + **course-specific PIN** check-in (F03)
- Admin finance reports (sales) and Excel export surfaces (F04); expenses & payroll excluded from admin reports
- Admin summary + Meta WhatsApp payment notifications and application logs

## [F005][S003] WhatsApp payment notifications / 付款通知

The production FastAPI backend uses sender **+852 9756 8105**. Four approved `zh_HK` templates cover pending receipt, installment, full-payment and coach notifications; the existing booking confirmation is preserved. The backend was committed, pushed and deployed as `c4368e2` on 2026-10-13; the user confirmed receipt of all four real test sends with synthetic data.

付款／續會提交、收據上傳及後台手動 reminder 會按收據／分期狀態選範本；有對應教練及電話且開啟通知時加發教練版本。不是定時或每次簽到自動發送。上傳收據目前即視為有收據；`reg-course-wizard.tsx` 先建立付款再建立課程，首次通知的課程／PIN／分期及金額仍須流程驗收。後台測試 API 只限 masterzoe；正常付款操作沿用原權限。課程名稱等欄位是動態資料，測試字眼沒有寫死在模板。

See the [user guide](docs/USER_GUIDE.zh-Hant.md#六通知與整合參考) for checkbox behavior, triggers, delivery evidence and current limitations. View [production WhatsApp settings](https://zomate-fitness-system-front.vercel.app/admin/settings/whatsapp) to check runtime mappings. Editing a database preview does not change the approved Meta fixed wording.

## Local run

### [F004][S002] Student courses / 學生課程

Master can expand a course to edit total/attended lesson counts and correct manual attendance dates.
Only Master may make these audited corrections; regular staff can read the history.
Master 點擊課程可修改總堂／已上堂數及補登日期，須填修改原因；一般職員只可查看。

Student details separate current courses from completed and removed courses. Click a course
title to load its actual booking dates and attendance; unscheduled lessons have no invented dates.
Renewals, paper-ledger management and uploaded receipts are collapsed to keep the page focused.

學生詳情分為「現有課程」及「過往課程記錄」；點擊課程名稱查看逐堂日期、已簽到、
帳面及分期紀錄亦按剩餘堂數分頁：剩餘大於零屬現有，剩零才屬過往；有連結課程時計入實際簽到。
未簽到及已取消狀態，未安排的堂數顯示待排課。舊帳已上堂數另列，不虛構簽到日期。
驗證：`npx playwright test tests/student-course-history.spec.ts`。

1. Copy `.env.example` to `.env.local`.
2. Install dependencies and start:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Backend API base URL defaults to `http://127.0.0.1:8000` in development.

New management routes include:

- `/register` → member form, photo, receipt, PIN success
- `/renewal` → HKID lookup + package renewal + receipt
- `/regCourse` → course registration / payment
- `/admin/students`, `/admin/students/[hkid]`, `/admin/coaches`, `/admin/branches`
- `/admin/payments` → CRM payment records (HKT dates; ADMIN soft-delete)
- `/admin/attendance/qr-console` → **新會員加入** / **簽到** QR hub (one-click open + PDF export)
- `/admin/finance/sales`（側欄僅此項；`/admin/finance`、`expenses`、`payroll` 均重新導向至銷售與分期）
- `/admin/settings/whatsapp`（Whatsapp 設定；舊路徑 `/admin/whatsapp` 亦會導向此頁）
- `/coach`, `/coach/calendar`, `/coach/attendance` → staff coach session views (unified on `GET /api/coach/sessions`)
- `/coach-portal/**` → COACH role portal (schedule, students, report)
- `/admin/students/[hkid]` → student profile, course-specific check-in PINs, category lesson enrollment, coach trial quota

**Production tag:** `prod/1.14` — see root [`../README.md`](../README.md) Deploy section for SRAA + Vercel/Render URLs.

## Verify F01-F04

With the backend running on `http://127.0.0.1:8000` and connected to remote PostgreSQL:

```bash
npm run verify
npm run simulate -- http://127.0.0.1:8000
python3 ../scripts/verify_f01_f04.py http://127.0.0.1:8000
```

What is covered:

- **F01**: student registration / onboarding API, PAR-Q fields, membership expiry, public search.
- **F02**: trial purchase, admin course creation, default dynamic course categories.
- **F03**: check-in with class PIN only; duplicate same-day course check-in returns conflict.
- **F04**: sales report (admin nav); expenses & payroll excluded; session ledger.

Notes:

- The top bar shows only the current page title and the logged-in staff user.
- Quick actions (`+ 新會員`, `+ 報 Course / 收費`) live in the left menu.
- The UI uses a single warm theme from Tailwind tokens; no light/dark toggle.

## Deploy to Vercel

**SRAA gate (Security Risk Assessment & Audit):** before every production deploy, run automated dependency remediation and block on high/critical findings.

```bash
npm run predeploy          # npm audit fix → audit --audit-level=high → next build
# or
./scripts/pre-deploy-vercel.sh
npm run deploy:vercel      # gate + vercel --prod (requires Vercel CLI)
```

Do **not** use `npm audit fix --force` — it can downgrade Next.js and break the app.

GitHub Actions workflow `.github/workflows/sraa-predeploy.yml` runs the same gate on `main` PRs and pushes. **Production deploys are handled by the Vercel Git integration** (`vercel[bot]`). After the SRAA gate passes on `main`, the workflow **verifies** that the Vercel Production deployment for that commit succeeded (no `VERCEL_TOKEN` secret required).

### GitHub Actions → Vercel (auto-deploy on merge)

1. Keep the Vercel GitHub app connected to this repo (Production deploys on push to `main`).
2. Commit `.vercel/project.json` (tracked; contains `orgId` + `projectId` from `vercel link`).
3. Every push to `main` runs SRAA → build → verify Vercel Production. Production URL: `https://zomate-fitness-system-front.vercel.app`.

Optional CLI deploy (local / manual only — needs a personal Vercel token):

```bash
./scripts/setup-vercel-github-secrets.sh   # only if you restore a CLI-based Actions deploy
npm run deploy:vercel                      # gate + vercel --prod
```

Manual project settings:

1. Keep `vercel.json` in this folder.
2. In Vercel project settings, set:
   - Production: `NEXT_PUBLIC_API_BASE_URL=https://<your-render-service>.onrender.com`
   - Preview: `NEXT_PUBLIC_API_BASE_URL=https://<your-render-preview-or-shared-url>.onrender.com`
3. Use this folder (`zomate-fitness-system-front`) as the project root.
4. Refer to `.env.preview.example` and `.env.production.example` for value format.

<!--
Repository maintenance: GitHub remotes use the burkaslarry-GitHub SSH alias,
which selects this account's SSH key and connects over port 443.
-->

### [F003][S003] 簽到通知範本選擇（2026-10-13 更新）

開課、教練排課、成功簽到及補分期／全額收據均沿用四款原文。`[F001][S001]` 新人／續會／報 Course 的 WhatsApp 同意未勾時不能提交；`[F002][S001] components/reg-course-wizard.tsx` 把續會付款與新課程／PIN 關聯，成功畫面使用後端批准原文；`[F004][S002] components/payment-records-table.tsx` 在 Admin 付款詳情直接預覽 JPG／PNG 收據，保留開啟／下載。手機及手動 WhatsApp 連結预設 +852。

English: agreed template text stays fixed; course title, financial state and PIN are injected by the API. Typecheck and production build passed; receipt preview passed browser image-load verification with the user's sample. On 2026-10-13 the vulnerable Tailwind 3 dependency chain was removed by migrating to Tailwind/PostCSS 4.3.3. Both all-dependency and production audits report zero vulnerabilities, with no exception or scanner suppression. CSS source paths/theme now live in `app/globals.css`; focus outlines and the warm theme are preserved. Tailwind 4 supports Safari 16.4+, Chrome 111+, Firefox 128+. The user authorized deployment after the repair; verify hosting status against the commit rather than assuming a push is live.


### [F003][S002] Latest SOP / 最新流程 - 2026-10-19

首期未付款仍發五位 PIN，僅限首期堂數；第二／三期由 Admin 確認足額後發新 PIN，舊 PIN 不可跨期。學生／教練上傳收據不自行解鎖；Admin 確認會同步原有學生／教練通知，重複確認不換碼、不重發。學生詳情頁提供持續確認入口。

English: first-term credit is distinct from paid status; later PIN issuance is gated by Admin confirmation and the current lesson tranche. Provider-stub regression tests cover these rules. No new live WhatsApp test is implied.


### [F001][S004] Missing student signatures

學生資料頁：未有簽名或原圖載入失敗時，顯示空白手寫 canvas。「清除」只清除未提交筆跡；「提交」經現有授權 API 儲存 PNG，再顯示簽名原圖。空白時不可提交，失敗會保留筆跡。請由學員本人簽署。

Student details show a blank signature canvas when the PNG is missing or unavailable. Clear resets the local draft; Submit persists the student’s own handwriting through the existing staff-authorized endpoint. Blank submissions are disabled; failed saves preserve the draft.

### [F008][S005] Coach agenda first / 教練課堂清單置頂

The coach portal shows an expanded, keyboard-accessible selected-day agenda before the month/week calendar. Selecting another day expands its matching sessions.

教練首頁先顯示可展開／收起的當日課堂，再顯示月／週日曆；換日期後清單更新並展開。

### [F006][S002] Login page credentials / 登入頁帳密

The `/login` form keeps username and password **blank**. Demo or staff credentials must not be prefilled or printed on the login UI (coaches must not see Zoe or other accounts). Account provisioning remains an authenticated admin action.

登入頁帳號／密碼欄位保持空白，不會預填或顯示任何人的帳密（教練端不可見 Zoe 或其他帳戶）。開戶仍由已授權 Admin 處理。

### [F003][S003] Coach student picker search / 教練揀學員搜尋
The FAB「揀學員排程」sheet includes an orange name search that filters both「待排期」and「全部學員」, so coaches can find a student without scrolling a long list.
教練「＋」揀學員介面有橙色搜尋欄，可即時篩選待排期與全部學員姓名，毋須長列表向下滾。

### [F003][S004] Same-day staff booking / 職員即日排堂 (2026-10-23)
Assigned coaches and authorized staff can arrange lesson times for students without a 72-hour advance minimum — first booking and one-lesson reschedule may use today or any upcoming unexpired slot (Hong Kong time). Past/ended slots, conflicting bookings and bulk rewrites of a confirmed series remain rejected. Cancellation / change of an existing lesson still requires at least 24 hours' notice. Today-only PIN, installment payment gates and duplicate attendance protection remain enforced.

獲授權教練／職員替學生排堂**唔再強制最少提前 72 小時**：首次排程同單堂改期都可揀今日或之後未完結時段（香港時間）。已完堂、撞堂、一次改晒整個已確認課程仍然拒絕。取消／改動**現有**課堂仍須最少提前 24 小時。Today-only PIN、分期付款及防重複扣堂規則繼續生效。

### [F003][S002][S009] Explicit lessons / 逐堂排程 (2026-10-23)
Coach-approved initial slots may be today or tomorrow. Each next lesson must be explicitly booked using “排下一堂”; inferred weekly dates do not allow check-in. A successful attendance locks that course/day, disappears from the student picker and cannot be rescheduled/cancelled. Concurrent redemption is serialized by a student row lock. The existing one check-in per course per Hong Kong calendar day remains. Legacy first appointments and explicit reschedules are retained; no records are deleted.
教練可安排即日／翌日上堂；往後每一堂須按「排下一堂」獨立確認，系統不再以推算每週日期開放簽到。未排堂拒絕簽到；完成後隱藏及鎖定該堂，不可改期／取消或重複扣堂。保留同一課程每日一次簽到限制，舊首堂及明確改期保留，沒有刪除記錄。

### [F008][S005] Calendar / 教練日曆
Day/week use compact hourly appointment blocks (~48px/hour, Google Calendar density) with overlap lanes; month shows every booked appointment. “今天” and period navigation share the same API and display full details on click.
日／週時間格縮密（約每小時 48px，接近 Google Calendar），並排顯示撞時課堂；月曆列出每一堂；可切換今天、上一段／下一段及完整課堂詳情，已簽到會顯示鎖定。

### [F008][S007] Admin coach colours / Master 一教練一色 (2026-11-30)
On `/admin/coach-schedule`, filter chips and calendar blocks share a stable per-coach palette (`coachEventSolidClass` / `coachFilterChipClass`). Single-coach portal calendars still colour by student.
Master「教練課堂排程」：上方教練名底色與該教練所有課堂色塊一致；教練 portal 單人日曆仍按學生分色。

### [F004][S002] Payment edit / 付款詳情編輯
Admin: payment record → details → edit → save. Pending amounts, payment method, Hong Kong date and notes can be corrected (installments: amount/date/due date). Confirmed amounts are locked to preserve payment/PIN gates; metadata remains editable. Changes are audited and do not auto-confirm funds or send notifications.
Admin：付款紀錄 → 詳情 → 編輯付款詳情 → 儲存修改。可改待確認金額、付款方式、香港日期及備註；分期記錄可改未付金額、日期及到期日。已確認金額鎖定以保護付款／PIN 狀態，其他資料仍可編輯。每次修改保留稽核紀錄，不會自動確認付款或發訊息。

### [F008][S005] Phone calendar / 手機日曆 (2026-10-23)
The month grid fits seven columns without sideways scrolling. Phones show three single-line appointment bars per date plus a +N selector; the selected-date agenda lists every appointment. Week/day grids pin the opaque time gutter and date-header corner while scrolling. Event details open as a phone bottom sheet. Desktop keeps its full appointment cards.
手機月曆七日完整顯示，毋須左右捲；每日期顯示三個單行課堂色塊及 +N，點日期後下方列出當日全部課堂。週／日時間表固定左側時間及標題，左右掃日期時仍看得到時間。課堂詳情以手機底部面板開啟，桌面保留原有完整課堂卡。

### [F008][S005] Google Calendar phone references / 手機日曆參考介面
Five views share confirmed appointments: Agenda, Day, 3 days, Week and Month. Tap the period title to expand the mini month picker with event dots and month navigation. Three days fit the phone width; week scrolls sideways with a pinned time gutter. Timelines open near the earliest visible lesson. Solid event colours are stable per student; tap for full details. Phone payment reminders collapse, the calendar appears first, and selected-day actions and pending students remain below. Desktop keeps its expanded actions above the calendar.
五個檢視共用已確認排程：行程、日、3 日、週、月。按期間標題展開迷你月曆，可揀日期及切換月份；有課堂嘅日期顯示色點。3 日檢視完整適應手機寬度，週檢視固定左側時間欄；時間表自動定位至最早課堂附近。學生有固定課堂色塊，按下可睇完整資料。手機付款提醒可展開，先顯示日曆，再列出可展開嘅當日課堂操作及待排期學員；桌面維持上方展開操作。

Verification / 驗證：`tests/mobile-coach-calendar.spec.ts` covers 320/375/430px, three-day navigation, mini month selection, complete agenda, overflow details and pinned time labels. Calendar/payment, signature and same-day booking regressions also pass.

### Master proxy check-in / Master 代簽到

`[F003][S010]` Master opens `/admin` → today's booked-student schedule →
**代簽到（Master）** and confirms the normal lesson debit. The API verifies Master
authorization. Coaches and clerks ask Master to handle special cases.
Master 於後台今日預約卡按「代簽到（Master）」確認；早上缺席、下午到場可於當日處理。
教練／職員沒有代簽到權限，須通知 Master。
Implementation: `app/admin/page.tsx`, `lib/api.ts`.

## [F004][S002] Installment collection update / 分期收款更新

Coach installment proof uploads collect a required branch and payment method per
submission. Admin payment confirmation no longer opens WhatsApp automatically;
manual links and existing server notification behavior remain unchanged.
每期付款證明獨立輸入分店及付款方法；管理員確認後留在系統，不自動彈出 WhatsApp。
