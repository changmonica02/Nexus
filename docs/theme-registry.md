# 全域主題註冊與視覺隔離

正式美學依 ORDO-DOCS [產品規格／全域主題美學](https://github.com/changmonica02/ORDO-DOCS/blob/520df52/NEXUS/規格/產品規格.md#全域主題美學)；本文件維護工程契約，不另定義設計。經典不新增裝飾，維持白底與原有字卡。

## 唯一色票來源
- `src/lib/appTheme.ts` 的 `themeRegistry` 提供 14 款主題的穩定 ID、名稱、明暗分類與 CSS 變數。基本色票一律在此維護；功能層的局部語意色、造型、響應式規則與裝飾仍在 CSS。
- 原先十款主題的全域 `!important` 色票已移入註冊表，沿用生效值而非重新選色。各主題至少保留相同的 36 個基本變數；額外角色與裝飾可選填，切換時只清除前一主題遺留的註冊變數。
- `applyAppTheme` 將註冊色票套用根元素；ThemePicker 使用同一筆 tokens。保留 `forest → candyland`、`system` 明暗偏好及未知值回退；`dark-colorful` 保留舊識別碼、實際舊色票與月光風格，不新增選單項目。
- 不在 CSS 另行覆寫註冊表的全域色票；共用角色預設保留初始回退值。功能區塊可在自身容器定義局部角色，不覆蓋使用者自訂內容。

## 實際畫面與主題預覽
- 同一條主題元件規則使用 `:is(:root,.nexus-theme-preview)[data-theme="…"]`；後段的 `:not(.nexus-theme-preview:where(:not([data-theme="…"])) *)` 排除不同主題的縮圖，避免活躍主題污染其他預覽。原來較低優先權的規則以 `:where(...)` 保持優先權。僅限實際功能的規則不進入預覽。
- 預覽根元素重設非共用的選用裝飾變數；實際首頁與預覽繼續使用 HomeProgressCards / MilestoneHomeFace。縮圖只縮放容器，不另指定卡片材質、圓角、內距或首頁背景。
- 共用視覺角色涵蓋框架、頁面、閱讀、卡片、欄位、浮層、操作、radius、shadow、focus、hover、scrim。使用 nexus-surface-* 或角色變數，避免無範圍覆蓋所有 button、article、dialog 或自訂內容。

## 驗證
- `BROWSER_EXECUTABLE=/path/to/chromium node tests/shared/themeVisual.browser.test.cjs`：三種視窗尺寸與全部 14 款主題；比較每個預覽在切換其餘主題時的計算樣式，核對實際卡片與縮圖共同樣式、經典白底／無裝飾、糖果雙卡幾何、昭和字卡材質及正反面操作。
- 設定 `NEXUS_THEME_SCREENSHOTS` 可產生圖像證據；留存方式依共用測試規則。
- 以歷史規格及歷次設計提交為預期：`487a7232`、`556ba0c1`、`50cc2a5a`、`01baf60d`。重構前的瀏覽器計算樣式只供差異診斷，不是已核准視覺基準。裝飾、色彩與功能流程不因架構調整重設。
- 完整產品驗收仍需檢查實際固定測試站（需登入）、各功能介面、系統明暗、重新整理、真實裝置與完整回歸；測試 fixture 的通過不等同所有實際頁面或裝置通過。
