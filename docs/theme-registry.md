# 全域主題註冊規格

`src/lib/appTheme.ts` 的 `themeRegistry` 是基本主題色票、名稱、分類及識別碼的唯一來源。新增主題時新增一筆具名物件，使用唯一且穩定的 id，填寫 name、group（light/dark/style）、dark（系統明暗分類）及完整 tokens。既有 21 個 CSS 變數必須齊全；不得在 globals.css 再宣告同一套色票。預覽透過 appThemes 相容投影自動取得資料。

`applyAppTheme` 將註冊變數套用到 HTML 根元素；`globals.css` 保留初始回退值及現有功能專屬樣式。新增樣式變數時須同步補齊所有註冊項目與初始回退值。功能專屬事件色與裝飾不屬於本次基本色票整合範圍。

偏好相容：forest 轉為 candyland；dark-colorful 保留識別碼與既有專屬事件樣式，基本色票取自 midnight；system 依系統明暗及 localStorage 的既有變體偏好解析。不得任意變更既有 id 或儲存鍵。未知偏好使用既有預設值。

驗收：執行 lint、build，逐款切換並重新載入，驗證系統明暗切換、舊偏好、浮層及字典路由；確認預覽與實際色票一致。
