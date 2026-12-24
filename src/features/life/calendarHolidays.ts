import type { LifeCalendarEvent } from "./calendarSources";

const fixed: Record<string,string> = {"1-1":"元旦","2-28":"和平紀念日","4-4":"兒童節","5-1":"勞動節","10-10":"國慶日","10-25":"臺灣光復節","12-25":"行憲紀念日"};
const general: Record<string,string> = {"2-14":"情人節","10-31":"萬聖節","12-24":"平安夜","12-25":"聖誕節"};
const lunar: Record<string,string> = {"1-1":"春節","1-15":"元宵節","5-5":"端午節","7-7":"七夕","7-15":"中元節","8-15":"中秋節","9-9":"重陽節"};
const formatter = new Intl.DateTimeFormat("en-u-ca-chinese",{month:"numeric",day:"numeric"});
function lunarKey(date:Date) {
  const parts=formatter.formatToParts(date);
  return parts.find(p=>p.type==="month")?.value+"-"+parts.find(p=>p.type==="day")?.value;
}
export function holidayLabel(date:Date):string|undefined {
  const m=date.getMonth()+1,d=date.getDate(),key=m+"-"+d;
  // Christmas is the familiar calendar label for the shared December 25 date.
  if(key==="12-25") return general[key];
  if(fixed[key]) return fixed[key];
  const next=new Date(date.getFullYear(),date.getMonth(),d+1,12);
  if(lunarKey(next)==="1-1") return "除夕";
  const festival=lunar[lunarKey(new Date(date.getFullYear(),date.getMonth(),d,12))];
  if(festival) return festival;
  if(m===5&&date.getDay()===0&&d>=8&&d<=14) return "母親節";
  if(m===11&&date.getDay()===4&&d>=22&&d<=28) return "感恩節";
  return general[key];
}
export function calendarDayLabel(date:Date,items:LifeCalendarEvent[]):string|undefined {
  return items.find(item=>item.source==="milestones")?.title || holidayLabel(date);
}
