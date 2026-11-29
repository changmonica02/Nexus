import {attachmentIds,lifeBase,validateRequiredFields,type LifeField,type LifeItem,type LifeList} from "./lists";

export function compatibleField(a:LifeField,b:LifeField){
 return a.type===b.type&&a.unit===b.unit&&a.relation===b.relation&&JSON.stringify(a.formula)===JSON.stringify(b.formula)
  &&(a.options??[]).every(value=>b.options?.includes(value));
}
export function defaultMapping(source:LifeList,target:LifeList){
 return Object.fromEntries(source.fields.map(field=>{
  const candidates=target.fields.filter(other=>compatibleField(field,other));
  return [field.id,(candidates.find(other=>other.id===field.id)??candidates.find(other=>other.name===field.name))?.id??"+"];
 }));
}
export function prepareListMove(source:LifeList,target:LifeList,items:LifeItem[],mapping:Record<string,string>,category:string|null,copy:boolean){
 if(!items.length||source.id===target.id||source.workspace_owner_id!==target.workspace_owner_id||target.deleted_at!==null)throw Error("目的清單無效");
 const fields=[...target.fields],keys=new Map<string,string>(),assigned=new Set<string>();
 for(const field of source.fields){
  if(!items.some(item=>Object.hasOwn(item.values,field.id)))continue;
  let id=mapping[field.id];
  if(id==="+"){
   if(field.formula)throw Error("請先建立相容計算欄位");
   id=fields.some(other=>other.id===field.id)?crypto.randomUUID():field.id;
   fields.push({...field,id,required:false});
  }else if(!fields.some(other=>other.id===id&&compatibleField(field,other)))throw Error("欄位型別、單位或選項不相容："+field.name);
  if(assigned.has(id))throw Error("多個來源欄位不可對應同一欄位");
  assigned.add(id);keys.set(field.id,id);
 }
 const list=fields.length===target.fields.length?target:{...target,fields,schema_version:target.schema_version+1,updated_at:Date.now()};
 const rows=items.map(item=>{
  if(item.list_id!==source.id||item.workspace_owner_id!==source.workspace_owner_id||item.deleted_at!==null)throw Error("來源項目已變更");
  const values:Record<string,unknown>=Object.fromEntries(fields.filter(field=>!field.archived&&field.defaultValue!==undefined).map(field=>[field.id,structuredClone(field.defaultValue)]));
  for(const [key,value] of Object.entries(item.values)){
   const id=keys.get(key);if(!id)throw Error("來源欄位缺少對應");
   values[id]=structuredClone(value);
  }
  const next:LifeItem={...(copy?lifeBase(target.workspace_owner_id,item.title):item),list_id:target.id,category_id:category,values,attachment_ids:[],schema_version:list.schema_version,updated_at:Date.now()};
  next.attachment_ids=attachmentIds(next,list);validateRequiredFields(list,next);return next;
 });
 return {list,rows};
}
