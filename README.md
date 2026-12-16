# Nexus

Nexus 是整合學習、知識與生活管理工具的模組化 Web 專案，採用 Next.js、React、TypeScript 與 Supabase。

## 本地開發

```bash
npm install
npm run dev
```

常用命令：`npm run build`、`npm run lint`。測試入口見 [tests/README.md](tests/README.md)。正式連線需要依環境配置變數，不要提交金鑰。

## 集中產品文件

ORDO-DOCS 為正式產品規格、共用工程準則、交接與歷史的主要維護位置。本儲存庫保留安裝、建置、測試、程式操作及必要授權說明；不另維護平行正式規格。

- [ORDO-DOCS 根目錄](https://github.com/changmonica02/ORDO-DOCS)
- [產品正式規格](https://github.com/changmonica02/ORDO-DOCS/blob/main/NEXUS/README.md)
- [產品 Handoff](https://github.com/changmonica02/ORDO-DOCS/blob/main/%EF%BC%88%E5%BF%85%E7%9C%8B%EF%BC%89%E6%93%8D%E4%BD%9C%E8%A6%8F%E7%AF%84%E8%88%87%E6%B5%81%E7%A8%8B/handoff%E4%BA%A4%E6%8E%A5.md#nexus)
- 共用必看文件：[文件規範](https://github.com/changmonica02/ORDO-DOCS/blob/main/%EF%BC%88%E5%BF%85%E7%9C%8B%EF%BC%89%E6%93%8D%E4%BD%9C%E8%A6%8F%E7%AF%84%E8%88%87%E6%B5%81%E7%A8%8B/docs%E6%96%87%E4%BB%B6%E8%A6%8F%E7%AF%84.md)、[AI 實作準則](https://github.com/changmonica02/ORDO-DOCS/blob/main/%EF%BC%88%E5%BF%85%E7%9C%8B%EF%BC%89%E6%93%8D%E4%BD%9C%E8%A6%8F%E7%AF%84%E8%88%87%E6%B5%81%E7%A8%8B/ai%E5%AF%A6%E4%BD%9C%E6%BA%96%E5%89%87.md)、[共用交接](https://github.com/changmonica02/ORDO-DOCS/blob/main/%EF%BC%88%E5%BF%85%E7%9C%8B%EF%BC%89%E6%93%8D%E4%BD%9C%E8%A6%8F%E7%AF%84%E8%88%87%E6%B5%81%E7%A8%8B/handoff%E4%BA%A4%E6%8E%A5.md)

依 AI 實作準則選擇必要閱讀範圍；交接資訊不構成實作、合併、部署或資料操作授權。

原文件及歷史驗證資產可由中央 [來源索引](https://github.com/changmonica02/ORDO-DOCS/blob/main/SOURCES.md) 與固定 Git 版本追溯。

任務追蹤使用 GitHub Issues，變更審核使用 Pull Requests。正式 Migration 保留於 `supabase/migrations/`，實際環境狀態須另行核對。
