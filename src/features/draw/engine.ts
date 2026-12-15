export type DrawTag={id:string;name:string};
export type DrawItem={id:string;label:string;tagIds:string[];weight:number};
export type DrawRule={id:string;name:string;include:string[];exclude:string[];match:"all"|"any";amount:number};
export type DrawPlan={id:string;name:string;groups:number;unique:boolean;rules:DrawRule[]};
export type DrawDatabase={version:2;items:DrawItem[];tags:DrawTag[];plans:DrawPlan[]};
export const emptyDatabase=():DrawDatabase=>({version:2,items:[],tags:[],plans:[]});
export function readDatabase(value:unknown):DrawDatabase {
 const v=value as Partial<DrawDatabase>|null;
 return v?.version===2&&Array.isArray(v.items)&&Array.isArray(v.tags)&&Array.isArray(v.plans)?v as DrawDatabase:emptyDatabase();
}
export function integer(value:number,min:number,max:number){if(!Number.isSafeInteger(value)||value<min||value>max)throw Error("請確認數量範圍");return value;}
export function shuffle<T>(values:readonly T[],random=Math.random):T[]{const result=[...values];for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}return result;}
export function weightedIndex(weights:readonly number[],random=Math.random){const total=weights.reduce((s,w)=>s+(Number.isFinite(w)&&w>0?w:0),0);if(!Number.isFinite(total)||total<=0)throw Error("候選權重無效");let n=random()*total;for(let i=0;i<weights.length;i++){const w=weights[i];if(Number.isFinite(w)&&w>0){n-=w;if(n<0)return i;}}return weights.findLastIndex(w=>Number.isFinite(w)&&w>0);}
export function numbers(min:number,max:number,count:number,repeat:boolean){integer(min,-1000000000,1000000000);integer(max,min,Math.min(1000000000,min+99999));integer(count,1,1000);const pool=Array.from({length:max-min+1},(_,i)=>min+i);if(!repeat&&count>pool.length)throw Error("候選號碼不足");return repeat?Array.from({length:count},()=>pool[Math.floor(Math.random()*pool.length)]):shuffle(pool).slice(0,count);}
export function matches(item:DrawItem,rule:DrawRule){return item.label.trim()&&item.weight>0&&!rule.exclude.some(t=>item.tagIds.includes(t))&&(!rule.include.length||(rule.match==="all"?rule.include.every(t=>item.tagIds.includes(t)):rule.include.some(t=>item.tagIds.includes(t))));}
/** Match all slots at once when uniqueness spans groups. No partial results. */
export function drawGroups(db:DrawDatabase,plan:DrawPlan,random=Math.random){
 integer(plan.groups,1,100);
 if(!plan.rules.length||plan.rules.length>20)throw Error("請建立抽選條件");
 const slots=plan.rules.flatMap((r,i)=>Array.from({length:integer(r.amount,1,100)},()=>i));
 if(slots.length*plan.groups>1000)throw Error("抽取總數不可超過 1000");
 const eligible=plan.rules.map(r=>db.items.filter(x=>matches(x,r)&&Number.isFinite(x.weight)));
 function assignSlots(indices:number[]):DrawItem[]{
  const candidates=indices.map(i=>eligible[i].map(x=>({x,key:-Math.log(Math.max(Number.MIN_VALUE,random()))/x.weight})).sort((a,b)=>a.key-b.key).map(v=>v.x));
  const assigned=new Map<string,number>(),chosen:DrawItem[]=[];
  function assign(slot:number,seen:Set<string>):boolean{
   for(const item of candidates[slot]){
    if(seen.has(item.id))continue;
    seen.add(item.id);
    const prev=assigned.get(item.id);
    if(prev===undefined||assign(prev,seen)){assigned.set(item.id,slot);chosen[slot]=item;return true;}
   }
   return false;
  }
  const order=indices.map((_,i)=>i).sort((a,b)=>candidates[a].length-candidates[b].length);
  if(!order.every(i=>assign(i,new Set())))throw Error("候選資料不足：無法同時滿足全部條件與不重複限制");
  return chosen;
 }
 const all=plan.unique?assignSlots(Array.from({length:plan.groups},()=>slots).flat()):undefined;
 return Array.from({length:plan.groups},(_,g)=>{
  const chosen=all?all.slice(g*slots.length,(g+1)*slots.length):assignSlots(slots);
  return plan.rules.map((_,i)=>chosen.filter((_,j)=>slots[j]===i));
 });
}
export function planSize(plan:DrawPlan){return plan.groups*plan.rules.reduce((n,r)=>n+r.amount,0);}
export function candidateCount(db:DrawDatabase,rule:DrawRule){return db.items.filter(x=>matches(x,rule)&&Number.isFinite(x.weight)).length;}
