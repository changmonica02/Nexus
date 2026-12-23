import {validateDictionaryDraft} from "./draftPipeline";
import type {V3PlanItem} from "./exchangeV3Plan";
import type {DictionaryDraftInput} from "./draftPipeline";

export interface V3ProtectedReference {
  entry_id:string;
  sense_id?:string|null;
  kind:"private_card"|"official_pack"|"review"|"provenance";
}
/** Requires complete server-side inbound reference coverage for affected IDs.
 * This is a preview check only; the transaction must repeat it under locks. */
export function validateV3References(
  plans:readonly V3PlanItem[],
  existing:ReadonlyMap<string,DictionaryDraftInput>,
  protectedReferences:readonly V3ProtectedReference[],
):void {
  const final=new Map(existing);
  const ids=new Set<string>();
  for(const plan of plans){
    if(ids.has(plan.entry_id))throw Error("V3 duplicate plan identity: "+plan.entry_id);
    ids.add(plan.entry_id);
    if(plan.operation!=="create"&&!existing.has(plan.entry_id))throw Error("V3 missing server baseline: "+plan.entry_id);
    if(plan.operation==="create"&&existing.has(plan.entry_id))throw Error("V3 existing create identity: "+plan.entry_id);
    if(plan.after&&plan.after.entry_id!==plan.entry_id)throw Error("V3 mismatched plan identity");
  }
  for(const plan of plans){
    if(plan.after)final.set(plan.entry_id,plan.after);
    else final.delete(plan.entry_id);
  }
  const affected=new Set(plans.map(p=>p.entry_id));
  const removed=new Set(plans.filter(p=>!p.after).map(p=>p.entry_id));
  const removedSenses=new Set<string>();
  for(const p of plans){
    const kept=new Set(p.after?.senses.map(s=>s.id)??[]);
    for(const s of p.before?.senses??[])if(!kept.has(s.id))removedSenses.add(s.id);
  }
  for(const ref of protectedReferences){
    if(removed.has(ref.entry_id)||ref.sense_id&&removedSenses.has(ref.sense_id))
      throw Error("V3 protected reference: "+ref.kind+" "+ref.entry_id);
  }
  const owners=new Map<string,string>();
  const sections=["senses","relations","etymologies","learning_notes","examples","pronunciations","derivations","public_notes"] as const;
  for(const draft of final.values()){
    for(const section of sections)for(const row of draft[section]??[]){
      const key=row.id.toLowerCase();
      if(owners.has(key))throw Error("V3 duplicate child identity: "+row.id);
      owners.set(key,draft.entry_id);
    }
    if(affected.has(draft.entry_id)){
      const errors=validateDictionaryDraft([draft]);
      if(errors.length)throw Error(errors.map(e=>e.field+": "+e.error).join("\n"));
      const relations=new Set(draft.relations.map(r=>r.id));
      if(draft.component_order?.some(id=>!relations.has(id))||new Set(draft.component_order??[]).size!==(draft.component_order??[]).length)throw Error("V3 invalid component order: "+draft.entry_id);
      for(const segment of draft.word_segments??[])if(segment.relation_id&&!relations.has(segment.relation_id))throw Error("V3 orphan word segment: "+segment.id);
    }
    for(const relation of draft.relations){
      const targetId=String(relation.target_entry_id);
      if(!affected.has(draft.entry_id)&&!affected.has(targetId))continue;
      const target=final.get(targetId);
      if(!target||!target.senses.some(s=>s.id===relation.target_sense_id))
        throw Error("V3 missing composition target: "+draft.entry_id+" / "+relation.id);
    }
  }
}
