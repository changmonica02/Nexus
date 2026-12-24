import { validateStockEvent,validateStockPosition,type StockEvent,type StockPosition } from "./inventory";
import { validateTaskExecution, type TaskExecution } from "./taskPlan";
import { validateHealth, type HealthRecord } from "./health/model";
import type { ScheduleRule } from "./scheduleRecurrence";
import { validateFinance, type FinanceRecord } from "./finance/model";
import { dashboardSettingsKey, isDashboardConfig, sameBoard, type LifeDashboardConfig } from "./dashboard/model";

import type { AutomationRun } from "./reminderModel";

export const LIFE_SYNC_STORES = ["life_dashboard_configs", "life_schedule_events", "life_habits", "life_finance_records", "life_timer_results", "life_health_records", "life_automation_runs", "life_task_executions","life_stock_events","life_stock_positions"] as const;
export type LifeSyncStore = typeof LIFE_SYNC_STORES[number];

export interface LifeSyncBase {
  id: string;
  workspace_owner_id: string | null;
  revision: number;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export interface AutomationRunRecord extends LifeSyncBase {
  run: AutomationRun;
}

export interface DashboardRecord extends LifeSyncBase {
  config: LifeDashboardConfig;
}

export type MilestoneCrop = { x:number; y:number; zoom:number };
export function validMilestoneCrop(value:MilestoneCrop|undefined):boolean {
 return value===undefined || (!!value && [value.x,value.y,value.zoom].every(Number.isFinite) && value.x>=0 && value.x<=100 && value.y>=0 && value.y<=100 && value.zoom>=1 && value.zoom<=3);
}
export interface ScheduleEvent extends LifeSyncBase {
  title: string;
  starts_at: number;
  ends_at: number;
  all_day: boolean;
  category: string;
  notes: string;
  repeat_rule?: ScheduleRule | null;
  milestone?: { yearly: boolean; mode: "remaining" | "elapsed"; style: "green" | "sand" | "plain"; color?: string; marker?: "dot" | "calendar" | "heart" | "star" | "sparkles" | "cake" | "gift" | "flower" | "gem" | "camera" | "music" | "sun" | "moon" | "coffee" | "cat" | "plane" | "house" | "graduation" | "book" | "trophy" | "target" | "flag" | "clock" | "briefcase" | "bookmark" | "ticket" | "wallet" | "rocket" | "none"; image: string | null; foreground?: string; crop?: MilestoneCrop; homeCrop?: MilestoneCrop; listCrop?: MilestoneCrop } | null;
}

export interface TimerResult extends LifeSyncBase {
  ended_at: number;
  elapsed_ms: number;
  mode: "countdown" | "stopwatch" | "pomodoro";
  task_id: string | null;
  study_session_id: string | null;
}

export interface Habit extends LifeSyncBase {
  title: string;
  cadence: "daily" | "weekly" | "monthly";
  goal: number;
  started_on: string;
  quantities: Record<string, number>;
}

export function isCivilDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const dashboardId = (owner: string) => dashboardSettingsKey(owner);

export function validateLifeSyncRecord(type: LifeSyncStore, value: LifeSyncBase): void {
  if(type==="life_stock_events"){validateStockEvent(value as StockEvent);return;}
  if(type==="life_stock_positions"){validateStockPosition(value as StockPosition);return;}
  if (type === "life_task_executions") { validateTaskExecution(value as TaskExecution); return; }
  if (type === "life_automation_runs") {
    const {run}=value as AutomationRunRecord;
    if(!run||typeof run.id!=="string"||!run.id||run.id.length>1000||typeof run.title!=="string"
      ||run.title.length>100||typeof run.day!=="string"||!isCivilDate(run.day)||!Number.isSafeInteger(run.at)||run.at<0
      ||(run.error!==undefined&&(typeof run.error!=="string"||!run.error||run.error.length>240))){
      throw Error("自動化執行紀錄格式無效");
    }
    return;
  }
  if (type === "life_health_records") { validateHealth(value as HealthRecord); return; }
  if (type === "life_finance_records") { validateFinance(value as FinanceRecord); return; }
  if (type === "life_timer_results") {
    const result = value as TimerResult;
    if (!Number.isSafeInteger(result.ended_at) || !Number.isSafeInteger(result.elapsed_ms) || result.elapsed_ms <= 0
      || !["countdown", "stopwatch", "pomodoro"].includes(result.mode)) throw Error("計時紀錄格式無效");
    return;
  }
  if (type === "life_dashboard_configs") {
    if (!value.workspace_owner_id || value.id !== dashboardId(value.workspace_owner_id)
      || !isDashboardConfig((value as DashboardRecord).config)) throw Error("儀表板設定格式無效");
    return;
  }
  if (type === "life_habits") {
    const habit = value as Habit;
    if (typeof habit.title !== "string" || !habit.title.trim() || habit.title.length > 160
      || !["daily", "weekly", "monthly"].includes(habit.cadence) || !Number.isFinite(habit.goal) || habit.goal <= 0 || habit.goal > 1000000
      || !isCivilDate(habit.started_on) || !habit.quantities || typeof habit.quantities !== "object" || Array.isArray(habit.quantities)
      || Object.entries(habit.quantities).some(([date, quantity]) => !isCivilDate(date) || date < habit.started_on
        || !Number.isFinite(quantity) || quantity < 0 || quantity > 1000000)) throw Error("請確認習慣目標及紀錄");
    return;
  }
  const event = value as ScheduleEvent;
  if (typeof event.title !== "string" || !event.title.trim() || event.title.length > 160
    || !Number.isSafeInteger(event.starts_at) || !Number.isSafeInteger(event.ends_at)
    || event.starts_at < -2208988800000 || event.ends_at > 253402300799999 || event.ends_at < event.starts_at
    || typeof event.all_day !== "boolean" || typeof event.category !== "string" || event.category.length > 80
    || typeof event.notes !== "string" || event.notes.length > 4000) throw Error("請確認行程資料及起訖時間");
  const rule = event.repeat_rule;
  if (rule && (!["day","week","month","year"].includes(rule.frequency)
    || !Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > 365
    || !Array.isArray(rule.weekdays) || rule.weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6)
    || rule.anchorDay!==undefined&&(!Number.isInteger(rule.anchorDay)||rule.anchorDay<1||rule.anchorDay>31)
    || rule.monthWeekday !== undefined && (!rule.monthWeekday || !Number.isInteger(rule.monthWeekday.weekday)
      || rule.monthWeekday.weekday < 0 || rule.monthWeekday.weekday > 6 || ![-1,1,2,3,4,5].includes(rule.monthWeekday.ordinal))
    || rule.until !== "" && !isCivilDate(rule.until)
    || rule.count !== null && (!Number.isInteger(rule.count) || rule.count < 1 || rule.count > 10000)
    || !Array.isArray(rule.exceptions) || rule.exceptions.some(day => !isCivilDate(day))
    || !rule.overrides || Object.entries(rule.overrides).some(([day, override]) => !isCivilDate(day)
      || !Number.isSafeInteger(override.starts_at) || !Number.isSafeInteger(override.ends_at) || override.ends_at < override.starts_at))) {
    throw Error("請確認重複週期、例外日期及結束條件");
  }
  if (rule) new Intl.DateTimeFormat("en", { timeZone: rule.zone });
  const milestone = event.milestone;
  if (milestone != null && (!event.all_day || event.starts_at !== event.ends_at
    || typeof milestone.yearly !== "boolean" || !["remaining", "elapsed"].includes(milestone.mode)
    || !["green", "sand", "plain"].includes(milestone.style)
    || !validMilestoneCrop(milestone.crop) || !validMilestoneCrop(milestone.homeCrop) || !validMilestoneCrop(milestone.listCrop)
    || (milestone.foreground !== undefined && !/^#[0-9a-fA-F]{6}$/.test(milestone.foreground))
    || (milestone.color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(milestone.color))
    || (milestone.marker !== undefined && !["dot","calendar","heart","star","sparkles","cake","gift","flower","gem","camera","music","sun","moon","coffee","cat","plane","house","graduation","book","trophy","target","flag","clock","briefcase","bookmark","ticket","wallet","rocket","none"].includes(milestone.marker))
    || milestone.image !== null && (typeof milestone.image !== "string" || milestone.image.length > 180000
      || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(milestone.image)))) throw Error("重要日期設定格式無效");
}

export function combineDashboardConfigs(preferred: LifeDashboardConfig, recovered: LifeDashboardConfig): LifeDashboardConfig {
  const boards = [...preferred.boards];
  for (const board of recovered.boards) {
    const existing = boards.find(item => item.id === board.id);
    if (existing && sameBoard(existing, board)) continue;
    boards.push(existing ? { ...board, id: crypto.randomUUID(), name: board.name.slice(0, 74) + "（復原）" } : board);
  }
  return { ...preferred, boards, reminders:preferred.reminders??recovered.reminders };
}
