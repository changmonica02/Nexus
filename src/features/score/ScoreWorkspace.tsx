"use client";
import { OutlinedField, OutlinedFieldGroup } from "../../components/OutlinedField";
import { SidebarToggle, WorkspaceTitleSwitch } from "../../components/WorkspaceNavigation";
import FeatureOverview from "../../components/FeatureOverview";
import {type PageActions} from "../../components/PageCollection";
import {useLanguage} from "../../lib/LanguageContext";
import {useState} from 'react';
import type {Page} from '../../lib/types';
import {addEvent,addMeasure,deleteEvent,durations,notationTypes,readScore,setDuration,updateMetadata,type Duration,type Score,type Tone} from './score';
import {notationAdapters} from './notation';
const control='min-w-0 rounded border bg-[var(--color-bg)] p-2';
const durationLabels:Record<Duration,string>={whole:'全音符',half:'二分',quarter:'四分',eighth:'八分',sixteenth:'十六分'};
export function ScoreOverview({pages,onCreate,onOpen,...actions}:PageActions&{pages:Page[];onCreate:()=>void;onOpen:(id:string)=>void}){
 const {t}=useLanguage();
 return <FeatureOverview title={t('ui.feature.score')} description={t('ui.description.score')} feature="score" actionLabel={t('ui.create.score')} pages={pages.map(p=>{const score=readScore(p.content_json);return {...p,content_text:score?`${notationAdapters[score.metadata.notationType].label} · ♩ ${score.metadata.tempo} · ${score.metadata.timeSignature.beats}/${score.metadata.timeSignature.beatUnit} · ${score.metadata.keySignature}`:p.content_text};})} onCreate={onCreate} onSelectPage={onOpen} {...actions}/>;
}
export default function ScoreWorkspace({page,onChange,onSave,onBack}:{page:Page;onChange:(patch:Partial<Page>)=>void;onSave:()=>Promise<void>;onBack:()=>Promise<void>}){
 const score=readScore(page.content_json);
 const [trackId,setTrack]=useState(score?.tracks[0].id??''),[measureId,setMeasure]=useState(score?.tracks[0].measures[0].id??''),[eventId,setEvent]=useState<string|null>(null);
 const [tone,setTone]=useState<Tone>(notationAdapters[score?.metadata.notationType??'numbered'].defaultTone),[duration,chooseDuration]=useState<Duration>('quarter'),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const persist=async(back=false)=>{setSaving(true);setError('');try{if(back)await onBack();else await onSave();}catch(e){setError(String(e));}finally{setSaving(false);}};
 if(!score)return <main className="flex-1 overflow-auto p-6"><SidebarToggle/><button onClick={()=>void persist(true)}>← 返回</button><p role="alert">樂譜格式不支援或資料無效；原始內容保留，未覆寫。</p>{error&&<p>{error}</p>}</main>;
 const adapter=notationAdapters[score.metadata.notationType],track=score.tracks.find(t=>t.id===trackId)??score.tracks[0],measure=track.measures.find(m=>m.id===measureId)??track.measures[0];
 const apply=(fn:()=>Score)=>{try{const next=fn();onChange({title:next.metadata.title,content_json:next,content_text:`${next.metadata.title} ${notationAdapters[next.metadata.notationType].label}`});setError('');}catch(e){setError(String(e));}};
 return <main className="min-w-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]" style={{color:'var(--color-text)',background:'var(--color-editor-bg)'}}>
 <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b p-3" style={{background:'var(--color-bg)'}}><SidebarToggle/><button disabled={saving} className={control} onClick={()=>void persist(true)}>← 返回</button><h1 className="min-w-0 flex-1 truncate font-semibold"><WorkspaceTitleSwitch title={"製譜 · " + page.title}/></h1><button disabled={saving} className={control} onClick={()=>void persist()}>{saving?'儲存中…':'儲存'}</button></header>
 <div className="mx-auto max-w-5xl space-y-5 p-4">{error&&<p role="alert">{error}</p>}
 <section aria-label="樂譜基本資料" className="grid gap-3 sm:grid-cols-2"><OutlinedField label={"標題"}><input className={`${control} block w-full`} value={score.metadata.title} onChange={e=>apply(()=>updateMetadata(score,{title:e.target.value}))}/></OutlinedField>
 <OutlinedField label={"記譜方式"}><select className={`${control} block w-full`} value={score.metadata.notationType} onChange={e=>{const type=e.target.value as Score['metadata']['notationType'];apply(()=>updateMetadata(score,{notationType:type}));setTone(notationAdapters[type].defaultTone);}}>{notationTypes.map(t=><option key={t} value={t}>{notationAdapters[t].label}</option>)}</select></OutlinedField>
 <OutlinedField label={"速度 BPM"}><input key={score.metadata.tempo} className={`${control} block w-full`} type="number" min={20} max={400} defaultValue={score.metadata.tempo} onBlur={e=>apply(()=>updateMetadata(score,{tempo:Number(e.target.value)}))}/></OutlinedField>
 <OutlinedFieldGroup label="拍號"><div className="flex gap-2"><input aria-label="每小節拍數" key={score.metadata.timeSignature.beats} className={`${control} w-24`} type="number" min={1} max={32} defaultValue={score.metadata.timeSignature.beats} onBlur={e=>apply(()=>updateMetadata(score,{timeSignature:{...score.metadata.timeSignature,beats:Number(e.target.value)}}))}/><span>/</span><select aria-label="拍號單位" className={control} value={score.metadata.timeSignature.beatUnit} onChange={e=>apply(()=>updateMetadata(score,{timeSignature:{...score.metadata.timeSignature,beatUnit:Number(e.target.value) as 2|4|8|16}}))}>{[2,4,8,16].map(n=><option key={n}>{n}</option>)}</select></div></OutlinedFieldGroup>
 <OutlinedField label={"調號"}><input className={`${control} block w-full`} value={score.metadata.keySignature} onChange={e=>apply(()=>updateMetadata(score,{keySignature:e.target.value}))}/></OutlinedField></section>
 <p className="text-xs opacity-60">基礎事件編輯器，尚不進行正式排版、節拍填滿檢查或播放。切換記譜方式不會改寫既有音高／級數。</p>
 <OutlinedField label={"聲部"}><select className={`${control} ml-2`} value={track.id} onChange={e=>{setTrack(e.target.value);setEvent(null);}}>{score.tracks.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></OutlinedField>
 <nav aria-label="小節" className="flex flex-wrap gap-2">{track.measures.map((m,i)=><button key={m.id} className={control} aria-pressed={m.id===measure.id} onClick={()=>{setMeasure(m.id);setEvent(null);}}>小節 {i+1}{m.id===measure.id?' ✓':''}</button>)}<button className={control} onClick={()=>apply(()=>{const next=addMeasure(score,track.id);setMeasure(next.tracks.find(t=>t.id===track.id)!.measures.at(-1)!.id);setEvent(null);return next;})}>＋新增小節</button></nav>
 <section aria-label="新增音樂事件" className="flex flex-wrap items-center gap-2">
 <OutlinedField label="音高或級數"><select aria-label="音高或級數" className={control} value={tone.kind==='pitch'?tone.step:tone.value} onChange={e=>setTone(tone.kind==='pitch'?{...tone,step:e.target.value as 'C'}:{...tone,value:Number(e.target.value) as 1})}>{(tone.kind==='pitch'?['C','D','E','F','G','A','B']:[1,2,3,4,5,6,7]).map(v=><option key={v} value={v}>{v}</option>)}</select></OutlinedField>
 <OutlinedField label="升降記號"><select aria-label="升降記號" className={control} value={tone.accidental} onChange={e=>setTone({...tone,accidental:e.target.value as Tone['accidental']})}><option value="natural">本位</option><option value="sharp">升 ♯</option><option value="flat">降 ♭</option></select></OutlinedField>
 <OutlinedField label="音域"><select aria-label="音域" className={control} value={tone.octave} onChange={e=>setTone({...tone,octave:Number(e.target.value)})}>{[0,1,2,3,4,5,6,7,8].map(n=><option key={n} value={n}>音域 {n}</option>)}</select></OutlinedField>
 <OutlinedField label="新增時值"><select aria-label="新增時值" className={control} value={duration} onChange={e=>chooseDuration(e.target.value as Duration)}>{durations.map(d=><option key={d} value={d}>{durationLabels[d]}</option>)}</select></OutlinedField>
 {(['note','rest'] as const).map(type=><button key={type} className={control} onClick={()=>apply(()=>{const next=addEvent(score,measure.id,type,duration,tone);setEvent(next.tracks.flatMap(t=>t.measures).find(m=>m.id===measure.id)!.events.at(-1)!.id);return next;})}>{type==='note'?'＋音符':'＋休止符'}</button>)}</section>
 <section aria-label="目前小節事件" className="space-y-2">{!measure.events.length&&<p className="p-4 opacity-60">此小節尚無音符或休止符。</p>}{measure.events.map((e,i)=><div key={e.id} className="flex flex-wrap items-center gap-2 rounded border p-2"><button aria-pressed={eventId===e.id} className="min-w-0 flex-1 break-words text-left" onClick={()=>setEvent(e.id)}>{eventId===e.id?'● ':''}{i+1}. {adapter.describeEvent(e,score.metadata)}</button><OutlinedField label="時值"><select aria-label={`事件 ${i+1} 時值`} className={control} value={e.duration} onChange={ev=>apply(()=>setDuration(score,measure.id,e.id,ev.target.value as Duration))}>{durations.map(d=><option key={d} value={d}>{durationLabels[d]}</option>)}</select></OutlinedField><button className={control} onClick={()=>apply(()=>{if(eventId===e.id)setEvent(null);return deleteEvent(score,measure.id,e.id);})}>刪除</button></div>)}</section>
 </div></main>;
}
