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
  for(const draft of final.values()){
    for(const relation of draft.relations){
      const targetId=String(relation.target_entry_id);
      if(!affected.has(draft.entry_id)&&!affected.has(targetId))continue;
      const target=final.get(targetId);
      if(!target||!target.senses.some(s=>s.id===relation.target_sense_id))
        throw Error("V3 missing composition target: "+draft.entry_id+" / "+relation.id);
    }
  }
}
