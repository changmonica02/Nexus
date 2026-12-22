import type {CalendarView} from "./CalendarPeriod";
import type {LifeModule} from "./dashboard/model";

export type LifeViewState={tab:'overview'|'records'|'planning'|'achievements'|LifeModule;date:number;month:number;filter:'all'|'today'|'upcoming'|'completed'|'undated'|'overdue';query:string;scroll:number;scrollByTab?:Partial<Record<LifeViewState['tab'],number>>;boardId?:string;calendarView?:CalendarView;calendarListStart?:number;financeMonth?:string;calendarManager?:'schedule'|'milestones'|'tasks'|'habits'};
export function initialLifeView():LifeViewState{const today=new Date();today.setHours(0,0,0,0);return{tab:'overview',date:today.getTime(),month:new Date(today.getFullYear(),today.getMonth(),1).getTime(),filter:'all',query:'',scroll:0};}

export const tabs = {
  overview: "總覽", transaction: "收支", subscription: "週期款項",
  assetOverview: "全部", account: "資金帳戶", instrument: "投資", debt: "負債",
  budget: "預算", goal: "財務目標", analysis: "分析", settings: "設定",
} as const;
export type FinanceTab = keyof typeof tabs;
export function financeTabFromUrl() {
  const value = new URLSearchParams(window.location.search).get("finance");
  if (value === "asset") return "assetOverview";
  return value && Object.hasOwn(tabs, value) ? value as FinanceTab : undefined;
}

export const sections = {
 overview:"今日", body:"身體", diet:"飲食", activity:"活動與休息", medication:"照護", analysis:"分析",
} as const;
export type HealthSection = keyof typeof sections;
export const recordSections = ["body","activity","medication"] as const;
const legacySections = {
 cycle:"body", foods:"diet", exercise:"activity", sleep:"activity", care:"medication", goal:"analysis", goals:"analysis", settings:"privacy",
} as const;
export function healthTabFromUrl(){
 if(typeof window==="undefined")return undefined;
 const key=new URLSearchParams(window.location.search).get("health");
 if(!key)return undefined;
 if(key==="privacy"||Object.hasOwn(sections,key))return key as HealthSection|"privacy";
 return Object.hasOwn(legacySections,key)?legacySections[key as keyof typeof legacySections]:undefined;
}
