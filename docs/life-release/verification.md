# 驗證紀錄與發布狀態

2026-11-29。功能基準 `d61442b`，本輪僅新增文件與驗證，未修改任何原始 migration 或產品功能。

| 項目 | 結果 | 範圍與限制 |
|---|---|---|
| TypeScript `npx tsc --noEmit` | 通過 | 無輸出、exit 0 |
| ESLint | 通過 | 0 錯誤、436 警告；與本輪開始前逐檔、規則、位置、訊息比對，新增 0 |
| 正式建置 `npm run build` | 通過 | Next 正式建置成功；原有地圖建置 import.meta／IIFE 提示保留，見 evidence/build.log |
| Life 全部非瀏覽器測試 | 74／74 通過 | 既有 73 項加全新升級測試；見 evidence/life-tests.log |
| 全新基準依序升級 | 通過 | PGlite 引擎，全新 DB、main Life 前置 migration、7 筆合成舊資料，再逐份執行 9 份原始 SQL；每階段比較原始所有 Life 表／pages／receipt／tombstone 的原有欄位與資料 |
| 舊版 RPC 契約 | 通過 | 升級後以不含新欄位的原有 payload 更新 page、item、finance、health；不代表完整舊網站相容性已通過 |
| 唯讀交付 SQL | 通過語法及執行 | preflight、資料衝突及每階段 SQL 在全新基準／對應階段實際執行；可選 ledger 檔因測試 DB 沒有標準 ledger 不執行 |
| RLS／CAS／重送去重 | 通過現有隔離測試 | 不同帳號讀取、越權寫入拒絕、版本衝突、操作重送；新表 authenticated 無直接寫入 |
| 雙裝置／庫存／財務／健康一致性 | 通過現有隔離測試 | 真實 IndexedDB adapter＋SQL 的同步測試；未連正式 Supabase Realtime |
| Chromium 本輪完整回歸 | 阻擋 | /usr/bin/chromium 啟動器引用不存在的 /usr/lib/chromium/chromium；下載 Chromium 1234 失敗（403） |
| WebKit 本輪完整回歸 | 阻擋 | WebKit 2336 已可取得，但缺 gtk4、graphene、harfbuzz-icu、manette、hyphen、GLES 等函式庫；無安裝系統套件權限 |
| 搬移／複製實際瀏覽器操作 | 已補測試，未驗證 | 加入既有清單 browser test；UI 觸發複製／搬移、重讀 IndexedDB、檢查庫存未增加及重新整理後保存。因引擎無法啟動，不能宣稱通過 |
| 批次／快捷／部分購入／取消／多尺寸／明暗 | 非瀏覽器驗證及既有案例保留；本輪瀏覽器未放行 | 不沿用前輪截圖冒充本輪通過。取消及使用後拒絕撤銷由 SQL／repository 測試涵蓋 |
| 一般資料量效能 | 有限證據 | 100 筆批次 SQL、既有一般資料量測試通過；沒有本輪瀏覽器延遲量測，不能判定所有 UI 無退化 |
| 原生 PostgreSQL／Supabase 完整升級 | 未完成 | 無可用本機 postgres／docker；未操作正式專案，未擅建外部資料庫 |
| 舊正式網站完整相容性 | 未完成，部署阻擋 | 不以 SQL 契約代替舊網站瀏覽器測試；未知正式 DB 漂移及舊裝置混用情況 |
| 正式 SQL／合併／部署 | 未執行 | PR #234 保持草稿 |

## 重現

```sh
npx tsc --noEmit
npm run lint -- --format json --output-file /tmp/nexus-eslint.json
npm run build
node --test $(rg --files tests/life -g '*.test.cjs' | rg -v '\.browser\.')
node --test tests/life/lifeUpgrade.test.cjs
BROWSER_EXECUTABLE=/path/to/working/chromium node --test tests/life/*.browser.test.cjs
LIFE_BROWSER=webkit node --test tests/life/*.browser.test.cjs
```

瀏覽器需具備 Playwright 對應引擎與系統相依套件。某些既有 browser test 在啟動失敗時仍有 HTTP server 存活，因此本輪曾出現啟動錯誤後等待逾時；這不屬於已完成操作測試。

## 仍需完成才能放行

在具備 Chromium／WebKit 與原生 Supabase 相容環境補跑；取得正式唯讀結構／資料衝突結果，完成舊網站對新 DB 驗證及測試帳號實際同步；確認備份可還原。完成後更新本文件及既有 PR，不新增功能。
