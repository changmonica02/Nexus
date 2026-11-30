import { body, type Fields, type HealthRecord, str } from "./model";

export type Catalog = "measurements" | "physiology" | "workouts" | "measurementTemplates" | "workoutTemplates";
export type HealthOption = {
 id:string; name:string; icon:string; color:string; archived?:boolean; disabled?:boolean;
 category?:string; unit?:string; precision?:number; overview?:boolean; fields?:string[]; favorite?:boolean; movements?:string;
};
export const bodyGroups = ["基本身體資料","身體組成","身體尺寸","生命徵象","代謝指標","自訂指標"];
const bodyGroupIndex = [0,0,1,1,2,3,3,3,3,4];
const option = (id:string,name:string):HealthOption => ({id,name,icon:"●",color:"#059669"});
const builtins:Record<Catalog,HealthOption[]> = {
 measurements:[
  ...Object.entries(body).map(([id,label],index)=>{
   const [name,unit]=label.slice(0,-1).split("（");
   return {...option(id,name),unit,category:bodyGroups[bodyGroupIndex[index]],precision:2,overview:true};
  }),
  {...option("oxygen","血氧"),unit:"%",category:bodyGroups[3],precision:1,disabled:true,overview:false},
 ],
 physiology:[],
 workouts:[
  {...option("步行","步行"),category:"有氧",fields:["distance"]},
  {...option("跑步","跑步"),category:"有氧",fields:["distance","pace"]},
  {...option("自行車","自行車"),category:"有氧",fields:["distance","speed"]},
  {...option("游泳","游泳"),category:"有氧",fields:["distance","stroke"]},
  {...option("阻力訓練","重量訓練"),category:"肌力",fields:["training"]},
  {...option("伸展","伸展"),category:"柔軟度",fields:["movement"]},
  {...option("球類","球類"),category:"球類",fields:[]},
 ],
 measurementTemplates:[],
 workoutTemplates:[],
};
export const physiologyPresets = ["經期","躁期","鬱期"].map((name,i)=>({...option(["period","mania","depression"][i],name),color:["#be185d","#a16207","#4338ca"][i]}));
export const selectable = (item:HealthOption)=>!item.archived&&!item.disabled;
export function catalog(settings:Fields,key:Catalog):HealthOption[] {
 const saved=settings[key];
 if(typeof saved!=="string")return builtins[key];
 try{
  const parsed:unknown=JSON.parse(saved);
  if(!Array.isArray(parsed))return builtins[key];
  const valid=parsed.filter((item):item is HealthOption=>!!item&&typeof item.id==="string"&&typeof item.name==="string"&&typeof item.icon==="string"&&
   typeof item.color==="string"&&/^#[a-f0-9]{6}$/i.test(item.color)&&
   (item.precision===undefined||Number.isInteger(item.precision)&&item.precision>=0&&item.precision<=6)&&
   (item.fields===undefined||Array.isArray(item.fields)&&item.fields.every((key:unknown)=>typeof key==="string"))&&
   (item.unit===undefined||typeof item.unit==="string"));
  return [...valid,...builtins[key].filter(item=>!valid.some(existing=>existing.id===item.id))];
 }catch{return builtins[key];}
}
export function newOption(key:Catalog):HealthOption {
 return {...option((key==="measurements"?"metric_":"")+crypto.randomUUID(),""),...(key==="measurements"?{category:"自訂指標",unit:"",precision:2,overview:false}:{})};
}
export const measurementLabel = (item:HealthOption)=>item.name+(item.unit?"（"+item.unit+"）":"");
export const measurementUnit = (row:HealthRecord,item:HealthOption)=>str(row,"unit_"+item.id)||item.unit||"";
export const physiologyId = (row:HealthRecord)=>str(row,"physiologyId")||"period";
export const physiologyEnd = (row:HealthRecord,today:string)=>row.data.recordMode==="ongoing"?today:str(row,"until")||str(row,"date");
export const workoutFields={distance:"距離",pace:"配速",speed:"速度",stroke:"泳姿",movement:"動作",training:"逐組訓練",kcal:"消耗熱量"};
