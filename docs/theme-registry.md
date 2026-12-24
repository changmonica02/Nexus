# 全域主題註冊規格

`src/lib/appTheme.ts` 的 `themeRegistry` 是基本主題色票、名稱、分類及識別碼的唯一來源。新增主題時新增一筆具名物件，使用唯一且穩定的 id，填寫 name、group（light/dark/style）、dark（系統明暗分類）及完整 tokens。既有 21 個 CSS 變數必須齊全；不得在 globals.css 再宣告同一套色票。預覽透過 appThemes 相容投影自動取得資料。

`applyAppTheme` 將註冊變數套用到 HTML 根元素；`globals.css` 保留初始回退值及現有功能專屬樣式。新增樣式變數時須同步補齊所有註冊項目與初始回退值。功能專屬事件色與裝飾不屬於本次基本色票整合範圍。

偏好相容：forest 轉為 candyland；dark-colorful 保留識別碼與既有專屬事件樣式，基本色票取自 midnight；system 依系統明暗及 localStorage 的既有變體偏好解析。不得任意變更既有 id 或儲存鍵。未知偏好使用既有預設值。

驗收：執行 lint、build，逐款切換並重新載入，驗證系統明暗切換、舊偏好、浮層及字典路由；確認預覽與實際色票一致。

## 共用視覺角色

`globals.css` 的 Shared visual roles 定義框架、頁面、內容、閱讀、卡片、浮層、欄位、操作等獨立 surface 變數，以及 radius、shadow、focus、hover、scrim。各主題可在 `:root[data-theme="識別碼"]` 覆寫這些角色，不必改寫元件。使用 `nexus-surface-*` 類別或明確的角色變數；避免全域覆寫所有 button、article、dialog 或使用者自訂內容。經典主題框架保持白底。現階段已接入共用側欄、頂欄、財務與行事曆導覽、行事曆容器、共用欄位、浮層、首頁、字典閱讀及部分學習管理介面；其他功能專屬容器須於全站整合階段核對。尚未執行建置及視覺驗收。

## 主題造型與裝飾

14 款主題的造型與材質由 globals.css 的 Preset visual identities 區段控制；色票仍由 appTheme.ts 管理。各主題獨立指定卡片、浮層、操作、欄位圓角及陰影。裝飾目前限於 workspace-topbar 與明確採用 nexus-surface-card 的元件，不覆寫使用者封面或字卡內容。經典不增加裝飾，dark-colorful 沿用月光造型。新增主題時應補充獨立造型規則，並驗證強制色彩模式、焦點及跨裝置顯示。全站功能元件接入、實際預覽與建置測試仍待完成。
