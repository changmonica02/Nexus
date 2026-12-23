import {canonical,draftFromExchange,exchangeV3Collections,type ExchangeV3Document,type ExchangeV3Collection} from "./dictionaryExchange";
import {validateDictionaryDraft,type DictionaryDraftInput,type DraftRow} from "./draftPipeline";
import type {ExchangeRecord} from "./dictionaryExchange";

type RowCollection = Exclude<ExchangeV3Collection,"word_segments"|"component_order">;
const rowCollections = exchangeV3Collections.filter((s):s is RowCollection=>s!=="word_segments"&&s!=="component_order");
export interface V3Change {
  entry_id:string;
  collection:ExchangeV3Collection|"entry";
  operation:"create"|"update"|"delete";
  id:string;
}
export interface V3PlanItem {
  entry_id:string;
  version:string|null;
  operation:"create"|"update"|"delete";
  before:DictionaryDraftInput|null;
  after:DictionaryDraftInput|null;
  changes:V3Change[];
}
/** Pure plan: the caller must supply fresh server snapshots, never file baselines.
 * No writes, no implicit cross-entry transfers and no cascading deletion. */
export function planExchangeV3(doc:ExchangeV3Document,current:ReadonlyMap<string,ExchangeRecord>):V3PlanItem[]{
  const plans:V3PlanItem[]=doc.records.map((record,index)=>{
    const id=record.entry_id??record.snapshot.detail.entry.id;
    const stored=current.get(id);
    if(record.operation==="create" ? !!stored : !stored||stored.version!==record.version)
      throw Error("V3 entry version conflict: "+id);
    if(stored&&(stored.reviews.length||stored.import_reviews?.length))
      throw Error("V3 entry has active review: "+id);
    const before=stored?draftFromExchange(stored,index+1):null;
    const changes:V3Change[]=[];
    const add=(collection:V3Change["collection"],operation:V3Change["operation"],rowId:string)=>changes.push({entry_id:id,collection,operation,id:rowId});
    if(record.operation==="delete"){
      add("entry","delete",id);
      return {entry_id:id,version:record.version,operation:record.operation,before,after:null,changes};
    }
    const {operation,replace_collections,...payload}=record;
    const incoming=draftFromExchange(payload,index+1);
    const replace=new Set(replace_collections??[]);
    const after=structuredClone(incoming);
    if(before){
      if(incoming.kind!==before.kind||incoming.headword!==before.headword||
         incoming.morpheme_profile!==undefined&&canonical(incoming.morpheme_profile)!==canonical(before.morpheme_profile))
        add("entry","update",id);
      if(incoming.morpheme_profile===undefined)after.morpheme_profile=before.morpheme_profile;
      for(const section of rowCollections){
        const old=(before[section]??[]) as DraftRow[];
        const next=(incoming[section]??[]) as DraftRow[];
        const byId=new Map(old.map(r=>[r.id,r]));
        const nextIds=new Set(next.map(r=>r.id));
        if(nextIds.size!==next.length)throw Error("Duplicate V3 child: "+section);
        for(const row of next){
          const previous=byId.get(row.id);
          if(!previous)add(section,"create",row.id);
          else if(canonical(previous)!==canonical(row))add(section,"update",row.id);
        }
        const retained=old.filter(r=>!nextIds.has(r.id));
        if(replace.has(section))for(const row of retained)add(section,"delete",row.id);
        const result=replace.has(section)?next:[...old.map(r=>next.find(n=>n.id===r.id)??r),...next.filter(r=>!byId.has(r.id))];
        if(incoming[section]!==undefined||before[section]!==undefined)
          Object.assign(after,{[section]:result});
      }
      for(const section of ["word_segments","component_order"] as const){
        const old=before[section],next=incoming[section];
        if(next===undefined){Object.assign(after,{[section]:old});continue;}
        if(!replace.has(section)&&canonical(old)!==canonical(next)){
          // Ordered values cannot be merged safely by position.
          if(old!==undefined&&old!==null&&old.length)throw Error("V3 ordered change requires replace_collections: "+section);
        }
        if(canonical(old)!==canonical(next))add(section,next===null||next.length===0?"delete":"update",id);
      }
    }else add("entry","create",id);
    const relationIds=new Set(after.relations.map(r=>r.id));
    if(after.component_order&&(new Set(after.component_order).size!==after.component_order.length||after.component_order.some(r=>!relationIds.has(r))))
      throw Error("V3 invalid component order: "+id);
    return {entry_id:id,version:record.version,operation,before,after,changes};
  });
  const errors=validateDictionaryDraft(plans.flatMap(p=>p.after?[p.after]:[]));
  if(errors.length)throw Error(errors.map(e=>e.field+": "+e.error).join("\n"));
  return plans;
}
