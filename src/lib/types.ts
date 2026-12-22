import type { StudyBackup } from "../features/study/studyFSRS";
export type ID = string;

export type BlockType =
  | "paragraph"
  | "heading"
  | "bulletList"
  | "orderedList"
  | "taskItem"
  | "blockquote"
  | "codeBlock"
  | "horizontalRule";

export type AttachmentKind = "pdf" | "image" | "file";

export interface Block {
  id: ID;
  type: BlockType;
  text?: string;
}

export interface Attachment {
  id: ID;
  kind: AttachmentKind;
  name: string;
  mime_type: string;
  size_bytes: number;
  storage_key: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  device_id: ID;
  page_count?: number;
  /** Local-only workspace boundary. Cloud ownership is stored in Supabase owner_id. */
  workspace_owner_id?: ID | null;
}

export type PageKind = "score" | "note" | "document" | "study_set" | "presentation" | "quick_note" | "todo" | "creative" | "novel_chapter" | "web" | "counter" | "draw" | "credentials";
/**
 * 筆記的版面模式（2026-08-11 定案）：
 * - "flow"  ：流動筆記（單一編輯器、無限捲動，原樣）
 * - "paged" ：分頁筆記（手動 A4 紙張頁，不自動分頁；建立時選擇，之後不可轉換）
 * 文檔一律流動；簡報維持 16:9 / 4:3。
 * 舊資料（a4 / 16:9 / 4:3 / custom 的筆記與文檔）開啟後以流動顯示並自動遷移。
 */
export type PageFormat = "flow" | "paged" | "a4" | "16:9" | "4:3" | "custom";

/** 頁面邊距（mm），用於 A4/分頁版面（可調整頁邊距） */
export interface PageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const DEFAULT_PAGE_MARGINS: PageMargins = { top: 20, right: 18, bottom: 20, left: 18 };

export interface StudyItem {
  id: ID;
  front: string;
  back: string;
  mastery: "new" | "learning" | "mastered";
  last_reviewed_at: number | null;
  review_count: number;
  /** Daily scheduling is independent of cram practice and quiz results. */
  daily_introduced_at?: number;
  daily_due_at?: number;
  daily_interval_days?: number;
  daily_phase?: "learning" | "review";

}

export type SlideLayout = "title" | "title_content" | "two_column" | "chart" | "image" | "toc" | "quote" | "blank" | "canvas";

export type ChartBaseType = "bar" | "line" | "pie" | "donut" | "gantt" | "pyramid" | "radar" | "timeline" | "text-columns" | "text-list" | "text-quote";
export type BarVariant = "single" | "category" | "grouped" | "stacked" | "stacked-percent";
export type ChartOrientation = "vertical" | "horizontal";

export interface ChartData {
  type: ChartBaseType;
  variant?: BarVariant; // for bar charts
  orientation?: ChartOrientation; // vertical / horizontal, one-click toggle
  data: { label: string; value: number; series?: string; start?: number; end?: number }[];
  sortOrder?: "desc" | "asc" | null; // 由高到低排序
  showDataLabels?: boolean; // 資料標籤
  showGrid?: boolean; // 格線
  showTitleNumber?: boolean; // 標題數字
}

export interface PresentationBlock {
  id: ID;
  type: "text" | "chart" | "image" | "diagram" | "shape";
  x: number; // 0-100 %
  y: number; // 0-100 %
  w: number; // 0-100 %
  h: number; // 0-100 % or auto
  z: number;
  rotation?: number;
  text?: string;
  content_json?: object; // for rich text block
  chart?: ChartData;
  diagramCode?: string;
  style?: {
    fontSize?: number;
    color?: string;
    background?: string;
    textAlign?: "left" | "center" | "right";
    bold?: boolean;
  };
}

export interface Slide {
  id: ID;
  layout: SlideLayout;
  title?: string;
  content_json?: object; // legacy Tiptap JSON for this slide's body (for backward compat)
  content_text?: string; // derived text
  chart?: ChartData;
  diagramCode?: string; // Mermaid code
  backgroundColor?: string;
  blocks?: PresentationBlock[]; // new canvas-like blocks for intuitive editing
}

export interface PresentationData {
  theme: "minimal" | "academic" | "business" | "dark";
  slides: Slide[];
  sourcePageId?: ID | null; // which Note it was converted from (weak linkage)
}

export interface Page {
  official_pack_id?: string | null;
  official_pack_version?: number | null;
  id: ID;
  title: string;
  content_json: object;
  content_text: string;
  /** @deprecated Only accepted from old local/cloud records; never emit in new writes. */
  default_mode?: "note";
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  revision: number;
  device_id: ID;
  tags?: string[];
  folder?: string | null;
  links?: string[];
  attachment_ids?: ID[];
  primary_attachment_id?: ID | null;
  kind?: PageKind;
  presentation_data?: PresentationData;
  is_favorite?: boolean;
  format?: PageFormat;
  sort_order?: number;
  parent_id?: ID | null;
  margins?: PageMargins;
  /** Attached expansion notes. They belong to this page and never open as pages. */
  assistant_blocks?: AssistantBlock[];
  // Todo specific
  due_date?: number | null;
  task_start_at?: number | null;
  task_plan?: import("../features/life/taskPlan").TaskPlan | null;
  task_repeat?: "daily" | "weekly" | "monthly" | "after_completion" | null;
  task_repeat_day?: number | null;
  task_steps?: { id: string; title: string; done: boolean }[] | null;
  /** Planning-only relation; independent of the workspace folder parent_id. */
  planning_parent?: string | null;
  life_mode?: 'task' | 'schedule' | null;
  life_schedule?: import('../features/life/LifeItemModel').LifeScheduleFields | null;
  life_calendar_visible?: boolean | null;
  priority?: "low" | "medium" | "high" | null;
  completed?: boolean;
  color?: string | null; // for quick note
  /** Local-only workspace boundary. Cloud ownership is stored in Supabase owner_id. */
  workspace_owner_id?: ID | null;
}

export interface AssistantBlock {
  id: ID;
  title: string;
  content: string;
  created_at: number;
  updated_at: number;
}


/** Old page kinds remain readable until the retirement migration is applied. */
export function isSupportedPage(page: Pick<Page, "kind">): boolean {
  return !!page.kind && ["quick_note","study_set","todo","counter","draw"].includes(page.kind);
}

export const isWorkspacePage = isSupportedPage;

export interface PageQuery {
  includeDeleted?: boolean;
  limit?: number;
}

export type TaskSchedulingFields = Partial<Pick<Page, "priority" | "task_start_at" | "task_steps" | "task_repeat" | "task_repeat_day" | "task_plan" | "life_mode" | "life_schedule" | "life_calendar_visible">>;

export interface CreatePageInput extends TaskSchedulingFields {
  due_date?: number | null;
  completed?: boolean;
  title?: string;
  tags?: string[];
  folder?: string | null;
  attachment_ids?: ID[];
  primary_attachment_id?: ID | null;
  kind?: PageKind;
  format?: PageFormat;
  margins?: PageMargins;
  sort_order?: number;
  parent_id?: ID | null;
}

export interface WorkspaceBackupAttachmentEntry {
  attachment: Attachment;
  binary_base64: string | null;
}

export interface WorkspaceBackupSettingEntry {
  key: string;
  value: unknown;
}

export interface WorkspaceBackup {
  life_task_executions?: import("../features/life/taskPlan").TaskExecution[];
  life_habits?: import("../features/life/syncRecords").Habit[];
  life_schedule_events?: import("../features/life/syncRecords").ScheduleEvent[];
  life?: import("../features/life/lists").LifeData;
  /** Local recovery projects, separate from canonical map attachments. Optional for old backups. */
  study?: StudyBackup;
  schema_version: number;
  exported_at: number;
  device_id: ID;
  pages: Page[];
  attachments: WorkspaceBackupAttachmentEntry[];
  settings: WorkspaceBackupSettingEntry[];
}




