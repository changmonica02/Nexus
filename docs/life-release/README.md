# Nexus Life 功能凍結與遷移驗收資料包

> 狀態更新：九份正式 SQL 已完成，PR 已轉為待審核。實際執行與驗證見 [2026-11-29 正式遷移紀錄](production-migration-20261129.md)。下方為初始準備時點的稽核及操作文件，勿依舊狀態重跑 migration。

2026-11-29（台灣時間）。來源分支 `feature/life-calendar-refinement`，功能基準 `2f6fedc`、驗證基準 `d61442b`。既有 PR #234 保留草稿。此包為審查與隔離測試用途；**目前尚未放行正式 SQL 套用或部署**。

## 文件與順序

1. [凍結範圍與後續清單](freeze.md)
2. [全部 9 份遷移及逐份安全性稽核](migration-audit.md)
3. [遷移前結構／權限／函式唯讀檢查](sql/00-preflight.sql)
4. [可選版本紀錄檢查](sql/01-migration-ledger.sql)：只在紀錄表存在時執行。
5. [資料衝突與前後指紋](sql/02-data-conflicts.sql)
6. `migrations/`：9 份未修改原始 SQL，與 `supabase/migrations/` 一致；`migration-checksums.json` 是 SHA-256。
7. `sql/03-after-*` 至 `sql/11-after-*`：依階段的唯讀結構／政策／函式檢查。
8. [驗證證據與未通過項目](verification.md)
9. [逐項人工驗收](acceptance.md)／[可填寫 CSV](acceptance.csv)

不提供合併 SQL，不改動既有 migration，不更動其交易範圍。

## 必須先解決的阻擋

- 尚未取得正式資料庫唯讀檢查結果，無法確認其主結構、函式、前置 migration 或新約束的資料相容性。
- Chromium／WebKit 的本輪完整瀏覽器回歸尚未通過，新增搬移／複製測試也未能實際執行。
- 升級測試使用全新 PGlite PostgreSQL 引擎及 main 的 Life 結構／實際 migration；不是正式專案完整備份，也未在獨立 Supabase／原生 PostgreSQL 驗證 Auth、PostgREST schema cache、Realtime 傳遞及正式角色預設 ACL。
- 舊格式 RPC 契約測試通過，但舊版正式網站的完整瀏覽器相容性與離線舊裝置混用新版資料尚未驗證，列為部署阻擋。

以上阻擋解除之前，只執行唯讀 SQL，**不要執行 migrations/**。使用者尚未套用正式 SQL，也尚未完成人工驗收。

## 備份準備

在經核對的專案確認最近可用的資料庫備份、保留時間、還原方式與對應時間點；另做可驗證的邏輯備份，包含 schema、資料、角色／ACL、RLS、觸發器、索引、工作區 receipt／tombstone 及原始 RPC 定義。備份應存於私人位置，不提交到 Git。

資料庫備份不能代替私人附件檔案備份；另外保存 Storage 物件與必要設定。清單 JSON 匯出是資料匯出，不是完整庫存／附件還原機制。先在獨立專案還原並核對資料，再安排正式維護時間。避免在持續寫入期間單靠各表 CSV 當作一致備份。

官方說明：[Database Backups](https://supabase.com/docs/guides/platform/backups)、[CLI 備份與還原](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)。方案及可用備份方式以專案 Dashboard 為準。

## Supabase SQL Editor 操作

目前僅第 1–4 步可做；後面的正式操作必須等阻擋解除，由使用者執行。

1. 登入 Supabase Dashboard，選擇 Nexus 的正確專案，核對 Project Ref 與環境，開啟 SQL Editor → New query。
2. 完整貼上 `sql/00-preflight.sql` 並執行。這些查詢在 READ ONLY transaction 內。保存每組結果，尤其是完整函式、政策、索引、constraint、trigger 及權限。SQL Editor 可能僅顯示最後一個結果集；必要時逐條 SELECT 執行並匯出，不能只保留最後一頁。
3. 若 migration ledger 存在，再執行 `01-migration-ledger.sql`。若不存在，不建立、不手動填造版本，改用實際結構與原始 SQL／階段檢查比對。SQL Editor 執行 DDL 不會自動維護標準 migration 歷史。
4. 確認 main 前置結構存在後執行 `02-data-conflicts.sql`。衝突查詢必須沒有衝突，資料指紋結果另存；含私人紀錄的輸出只在私人管道檢視。將結果交維護者核對完整函式與已套用階段。
5. 阻擋全解除後，完成備份、演練與寫入暫停；所有裝置避免編輯／同步。記錄精確前端提交、備份時間、現有階段及本包 checksum。
6. 僅執行「已確認尚未套用」的原始 SQL，依 migration-audit 順序一份一個 query，完整貼上、不選取局部內容。原檔有 BEGIN／COMMIT 時一併執行；00000 雖無顯式 transaction，兩個 ALTER 仍必須一起執行，若失敗以實際 constraint 狀態判斷，不假定兩個皆回滾。
7. 每份成功後立即執行對應 `after` 檔及 `02-data-conflicts.sql`；與遷移前結果及原始 SQL 定義比對。記錄檔名、checksum、執行時間及結果。不要只以「Success」或同名物件存在當作通過。
8. 全部完成後測試帳號 A／B 驗證讀寫、帳號隔離、相同帳號兩個裝置同步及工作區重送去重。必須經由實際網站／authenticated 身分測試，SQL Editor 的管理者能讀所有列，不能當作 RLS 通過證明。
9. 使用驗收表於驗收環境完成操作。PR 繼續保留草稿；正式合併與部署另待使用者指示。

官方說明：[Database migrations](https://supabase.com/docs/guides/deployment/database-migrations)。若日後改回 CLI，先核對 history 與遠端結構，不可直接 db push 或任意 repair。

## 失敗處理與復原

- 立即停止後續檔案，保存完整錯誤、SQLSTATE、檔名、時間及已成功階段。不要反覆重跑、刪除衝突資料、略過 constraint 或修改既有 migration。
- 10000–80000 有各自 BEGIN／COMMIT，錯誤應回滾該份 transaction；若連線／Editor 狀態不明，先在同連線 ROLLBACK，然後以新 query 執行唯讀檢查確認實際狀態。失敗不等於整批 9 份全部回滾，先前已 COMMIT 的仍在。
- 00000 無顯式 transaction，檢查兩個 constraint 各自定義，不能假設全部未執行。若因鎖定或逾時失敗，同樣先確認提交狀態。
- 遇到重複索引／表／欄位，不用 IF NOT EXISTS 掩蓋；比對定義、FK、RLS 及函式。確定已完整套用才跳過；部分套用由維護者另提最小修復 migration、隔離重現後處理。
- 尚無新版本寫入時，優先保留相容新增結構，先評估舊版網站能否繼續服務；不能因 RPC 契約通過就直接認定完整相容。必要的結構回復必須從該專案遷移前備份取得函式／ACL，先在隔離環境驗證。不交付會刪表的通用 down SQL。
- 已有新任務、庫存或補貨資料時，禁止刪新增表／欄位或還原過舊 RPC；這會遺失歷史或讓寫入不完整。保留現況及新備份，優先最小前向修正。
- 需要完整還原時先還原至獨立專案，核對帳號、附件、ID、FK、資料指紋與新增寫入，再制定切換；直接還原舊時間點可能失去備份之後所有變更，必須由使用者另行決定。

此包不會自行執行正式 SQL、清理正式資料、合併 main、部署或刪分支。

全部階段完成後另執行 [最終庫存／財務完整性及權限檢查](sql/12-final-integrity.sql)，確認孤立關聯、斷號、重複交易均無異常。
