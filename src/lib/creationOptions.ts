import type { FeatureFilter } from "./featurePreferences";

export type CreateItemType = "score" | "note" | "note_flow" | "note_paged" | "document" | "study_set" | "folder" | "presentation" | "web" | "counter" | "draw" | "quick_note" | "todo" | "credentials";
export const creationOptions: Record<FeatureFilter, { type: CreateItemType; label: string }[]> = {
  dictionary: [],
  screenshots: [],
  credentials: [{type:"credentials",label:"新增資料"}],
  tools: [{type:"counter",label:"新增計數項目"},{type:"draw",label:"新增抽選資料庫"}],
  score: [{type:"score",label:"新樂譜"}],
  all: [{type:"score",label:"樂譜"},{ type: "note", label: "筆記" }, { type: "document", label: "文檔" }, { type: "study_set", label: "字卡集" }, { type: "presentation", label: "簡報" }, { type: "web", label: "網頁" }, { type: "counter", label: "計數" }, { type: "draw", label: "抽選" }, { type: "folder", label: "資料夾" }],
  notes: [{ type: "note_flow", label: "筆記" }],
  documents: [{ type: "document", label: "文檔" }],
  presentations: [{ type: "presentation", label: "簡報" }],
  study: [{ type: "study_set", label: "字卡集" }],
  calendar: [{ type: "todo", label: "新增任務" }],
  quicknotes: [{ type: "quick_note", label: "隨手記" }],
  web: [{ type: "web", label: "網頁" }],
  counter: [{ type: "counter", label: "計數項目" }],
  draw: [{ type: "draw", label: "抽選資料庫" }],
};
