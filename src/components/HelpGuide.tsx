"use client";

const sections = [
  { title: "新增與切換功能", items: ["在側欄單擊功能可篩選項目，雙擊可開啟功能總覽。", "手機和平板可從左側邊緣向右滑開側欄，在側欄向左滑即可關閉。"] },
  { title: "文字操作", items: ["右鍵文字、表格或開啟「編輯」選單，可以全選、複製、剪下、貼上。", "手機窄畫面可從「⋯」開啟編輯、插入與格式操作。", "瀏覽器可能要求剪貼簿權限；無法貼上時，可使用系統文字選單或 Ctrl／⌘ + V。"] },
  { title: "檔案整理", items: ["側欄可搜尋標題與內容、重新命名、收藏、建立同類型子頁及移至垃圾桶。", "Ctrl／⌘ + K 開啟命令面板；桌面可 Ctrl／⌘ 點擊項目，在右側開啟。", "檔案選單提供 Markdown、PDF 列印與 Nexus JSON 等匯出入口；工作區備份位於偏好選單。"] },
  { title: "刷新與儲存", items: ["首頁及功能總覽支援從已到頂清單的頂部緩慢下拉，達到提示後放手刷新。", "編輯區不接受下拉刷新。刷新前會等待待儲存內容完成；儲存失敗會中止刷新。"] },
  { title: "偏好與帳號", items: ["側欄底部的帳號入口提供登入、登出與同步狀態。", "偏好第一層為主題、語言、設定及備份；主題與語言在右側面板切換。", "詳細設定內可調整功能排序、閱讀使用建議與說明，以及操作備份。功能排序儲存在目前瀏覽器。"] },
];
export default function HelpGuide() {
  return <div className="space-y-6 text-sm leading-7">{sections.map((section) => <section key={section.title}><h4 className="mb-2 font-semibold">{section.title}</h4><ul className="list-disc space-y-1 pl-5 opacity-80">{section.items.map((item) => <li key={item}>{item}</li>)}</ul></section>)}</div>;
}
