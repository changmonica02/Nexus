"use client";
import {Blocks,Link2} from 'lucide-react';
import { OutlinedField } from "../../components/OutlinedField";
import {useState} from 'react';
import {usePaginationLanguage} from '../../lib/LanguageContext';
import {RelationSelectionDialog,RelationTargetPicker} from './RelationTargetPicker';
import {type WordSegment} from './wordSegments';
type Row=Record<string,unknown>;
const control='min-h-11 w-full min-w-0 rounded-md border border-transparent bg-zinc-500/5 hover:border-[var(--color-border)] focus:border-[var(--color-border)] px-2';
export default function WordSegmentsEditor({entryId,segments,relations,senses=[],onChange}:{entryId:string;segments:WordSegment[];relations:Row[];senses?:Row[];onChange:(segments:WordSegment[],relations:Row[])=>void}) {
  const {t}=usePaginationLanguage(),[linking,setLinking]=useState<string|null>(null);
  const update=(id:string,patch:Partial<WordSegment>)=>onChange(segments.map(s=>s.id===id?{...s,...patch}:s),relations);
  const otherRelations=relations.filter(r=>!segments.some(segment=>segment.relation_id===r.id));
  return <div className="min-w-0 space-y-2" data-word-segments>

    <div className="flex items-center gap-2"><Blocks size={16} className="opacity-60"/><span className="font-medium">構詞</span><span className="text-xs opacity-60">{segments.length}</span><span className="flex-1"/><button type="button" className="min-h-11 rounded px-2 hover:bg-zinc-500/10 text-sm" onClick={()=>onChange([...segments,{id:crypto.randomUUID(),text:'',hint:'',relation_id:null}],relations)}>{t('segments.add')}</button></div>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] gap-2 text-xs opacity-60"><span>{t('segments.text')}</span><span>{t('segments.hint')}</span></div>
    {segments.map((segment,index)=>{const relation=relations.find(r=>r.id===segment.relation_id);return <div key={segment.id} data-segment-row className="min-w-0">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] items-center gap-2">
        <input className={control} placeholder={t('segments.text')} enterKeyHint="done" aria-label={t('segments.text')+' '+(index+1)} value={segment.text} onChange={e=>update(segment.id,{text:e.target.value})}/>
        <input className={control} placeholder={t('segments.hint')} enterKeyHint="done" aria-label={t('segments.hint')+' '+(index+1)} value={segment.hint} onChange={e=>update(segment.id,{hint:e.target.value})}/>
        <button type="button" className="min-h-11 rounded text-xl disabled:opacity-30" aria-label={t('segments.remove')+' '+(index+1)} disabled={segments.length===1} onClick={()=>onChange(segments.filter(s=>s.id!==segment.id),relations)}>×</button>
      </div>
      {relation?<RelationTargetPicker compact entryId={String(relation.target_entry_id)} senseId={String(relation.target_sense_id)} excludeEntryId={entryId} onUnlink={()=>update(segment.id,{relation_id:null})} onChange={(entry,sense)=>onChange(segments,relations.map(r=>r.id===relation.id?{...r,target_entry_id:entry,target_sense_id:sense}:r))}/>:<button type="button" className="flex min-h-9 items-center gap-2 text-xs opacity-70 hover:opacity-100" onClick={()=>setLinking(segment.id)}><Link2 size={14}/>{t('segments.link')}</button>}

    </div>;})}
    {!!otherRelations.length&&<details className="space-y-2 rounded border border-[var(--color-border)] p-2" data-unassigned-composition-links>
      <summary className="cursor-pointer text-sm">其他構詞關聯（{otherRelations.length}）</summary>
      <p className="text-xs opacity-70">尚未連結到構詞分段的關聯保留在此，可重新指定或刪除。</p>
      {otherRelations.map(relation=><div key={String(relation.id)} className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <RelationTargetPicker compact entryId={String(relation.target_entry_id)} senseId={String(relation.target_sense_id)} excludeEntryId={entryId} onChange={(entry,sense)=>onChange(segments,relations.map(r=>r.id===relation.id?{...r,target_entry_id:entry,target_sense_id:sense}:r))}/>
          <OutlinedField className="block text-xs" label={"適用義項"}><select className={control} value={String(relation.sense_id??'')} onChange={e=>onChange(segments,relations.map(r=>r.id===relation.id?{...r,sense_id:e.target.value||null}:r))}>
            <option value="">詞條共用</option>
            {senses.map((sense,index)=><option key={String(sense.id)} value={String(sense.id)}>{index+1} · {String(sense.gloss_zh_tw??'')}</option>)}
          </select></OutlinedField>
        </div>
        <button type="button" className="min-h-11 shrink-0 rounded border px-2 text-sm" onClick={()=>onChange(segments,relations.filter(r=>r.id!==relation.id))} aria-label="刪除未指定構詞關聯">刪除</button>
      </div>)}
    </details>}
    {linking&&<RelationSelectionDialog excludeEntryId={entryId} onClose={()=>setLinking(null)} onSelect={(entry,sense)=>{
      const existing=relations.find(r=>r.sense_id==null&&r.target_entry_id===entry&&r.target_sense_id===sense),id=existing?.id??crypto.randomUUID();
      onChange(segments.map(s=>s.id===linking?{...s,relation_id:String(id)}:s),existing?relations:[...relations,{id,entry_id:entryId,sense_id:null,target_entry_id:entry,target_sense_id:sense}]);setLinking(null);
    }}/>}
  </div>;
}
