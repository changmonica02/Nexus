# Nexus

Nexus 是整合學習、知識與生活管理工具的模組化 Web 專案，採用 Next.js、React、TypeScript 與 Supabase。既有創作功能於正式產品拆分驗收前維持原有能力。

## 本地開發

```bash
npm install
npm run dev
```

常用命令：`npm run build`、`npm run lint`。測試入口見 [tests/README.md](tests/README.md)。正式連線需要依環境配置變數，不要提交金鑰。

## 集中產品文件

正式規格、共用歷史及工程交接統一維護於 [ORDO-DOCS](https://github.com/changmonica02/ORDO-DOCS)，詳見 [NEXUS 文件索引](https://github.com/changmonica02/ORDO-DOCS/tree/main/NEXUS)。原文件及歷史驗證資產可由中央來源索引與固定 Git 版本追溯，不維護平行規格。

任務追蹤使用 GitHub Issues，變更審核使用 Pull Requests。正式 Migration 保留於 `supabase/migrations/`，實際環境狀態須另行核對。
