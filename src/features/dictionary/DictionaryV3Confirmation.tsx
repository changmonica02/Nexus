"use client";
import {useMemo,useState,useRef} from 'react';
import type {V3ServerChange} from './exchangeV3Bulk';
export type {V3ServerChange} from './exchangeV3Bulk';
const pageSize=50;
const labels:Record<string,string>={entry:'詞條',senses:'義項',relations:'構詞關聯',etymologies:'詞源',learning_notes:'學習筆記',examples:'例句',pronunciations:'發音',derivations:'衍生義項',public_notes:'公共筆記',component_order:'構詞順序',word_segments:'構詞分段',headword:'詞條名稱',gloss_zh_tw:'中文釋義',part_of_speech:'詞性',body:'內容',target_entry_id:'目標詞條',target_sense_id:'目標義項',kind:'類型',variants:'變體'};
const actions={create:'新增',update:'修改',delete:'刪除'} as const;
const style={create:'text-emerald-600 dark:text-emerald-400',update:'text-[var(--color-text)]',delete:'text-red-600 dark:text-red-400'};
const value=(v:unknown)=>v===undefined||v===null?'—':typeof v==='string'?v:JSON.stringify(v,null,2);
const fields=(c:V3ServerChange)=>{
 const object=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{內容:v};
 const a=object(c.before),b=object(c.after);
 return [...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k])).map(k=>({key:k,before:a[k],after:b[k]}));
};
export function DictionaryV3Confirmation({changes,entryNames={},onConfirm,onClose}:{changes:readonly V3ServerChange[];entryNames?:Readonly<Record<string,string>>;onConfirm:()=>Promise<void>;onClose:()=>void}){
 const [filter,setFilter]=useState<'all'|V3ServerChange['operation']>('all'),[query,setQuery]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[needsPreview,setNeedsPreview]=useState(false);
 const running=useRef(false);
 const [page,setPage]=useState(0);
 const counts=useMemo(()=>({create:changes.filter(c=>c.operation==='create').length,update:changes.filter(c=>c.operation==='update').length,delete:changes.filter(c=>c.operation==='delete').length}),[changes]);
 const groups=useMemo(()=>{const result=new Map<string,V3ServerChange[]>();for(const c of changes){if(filter!=='all'&&c.operation!==filter)continue;if(query.trim()&&!JSON.stringify([entryNames[c.entry_id],c]).toLowerCase().includes(query.trim().toLowerCase()))continue;const list=result.get(c.entry_id)??[];list.push(c);result.set(c.entry_id,list);}return [...result];},[changes,entryNames,filter,query]);
 async function confirmTransaction(){if(running.current||needsPreview||!changes.length)return;running.current=true;setBusy(true);setError('');try{await onConfirm();}catch(e){const message=e instanceof Error?e.message:String(e);setError(message);if(/預覽憑證已失效|詞條版本已變更|缺少預覽憑證/.test(message))setNeedsPreview(true);}finally{running.current=false;setBusy(false);}}
 return <section aria-label="確認字典變更" className="space-y-4">
 <div className="grid grid-cols-3 gap-2">{(['create','update','delete'] as const).map(a=><button type="button" key={a} aria-pressed={filter===a} disabled={busy} onClick={()=>{setFilter(filter===a?'all':a);setPage(0);}} className={'rounded-lg border p-3 text-left '+(filter===a?'border-current':'border-[var(--color-border)]')}><span className={style[a]}>{actions[a]}</span><strong className="block text-xl">{counts[a]}</strong></button>)}</div>
 <div className="flex gap-2"><input aria-label="搜尋變更" placeholder="搜尋詞條或變更內容" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}} className="min-w-0 flex-1 rounded border border-[var(--color-border)] bg-[var(--color-editor-bg)] p-2"/><button type="button" onClick={()=>{setFilter('all');setQuery('');setPage(0);}}>顯示全部</button></div>
 <p className="text-sm opacity-70">共 {new Set(changes.map(c=>c.entry_id)).size} 個詞條、{changes.length} 項變更；未變更內容不顯示。</p>
 {groups.slice(page*pageSize,(page+1)*pageSize).map(([id,rows])=><details key={id} className="rounded-lg border border-[var(--color-border)] p-3"><summary className="cursor-pointer break-all font-medium">{entryNames[id]??id} · {rows.length} 項變更</summary>{rows.map(c=><details key={c.collection+':'+c.id+':'+c.operation} className="mt-3 border-t border-[var(--color-border)] pt-2"><summary className="cursor-pointer text-sm"><span className={style[c.operation]}>{actions[c.operation]}</span> · {labels[c.collection]??c.collection}</summary>{fields(c).map(f=><div key={f.key} className="mt-2 text-sm"><div className="font-medium">{labels[f.key]??f.key}</div><div className="grid gap-2 sm:grid-cols-2"><div className="min-w-0 rounded bg-red-500/5 p-2"><span className="text-xs opacity-70">變更前</span><pre className="whitespace-pre-wrap break-all font-sans">{value(f.before)}</pre></div><div className="min-w-0 rounded bg-emerald-500/5 p-2"><span className="text-xs opacity-70">變更後</span><pre className="whitespace-pre-wrap break-all font-sans">{value(f.after)}</pre></div></div></div>)}</details>)}</details>)}
 {groups.length>pageSize&&<nav aria-label="變更預覽分頁" className="flex items-center justify-between gap-2 text-sm"><button type="button" disabled={page===0} onClick={()=>setPage(p=>p-1)}>上一頁</button><span>{page+1} / {Math.ceil(groups.length/pageSize)} 頁</span><button type="button" disabled={(page+1)*pageSize>=groups.length} onClick={()=>setPage(p=>p+1)}>下一頁</button></nav>}
 {!groups.length&&<p className="text-sm opacity-70">沒有符合條件的變更。</p>}
 <footer className="sticky bottom-0 z-[1] space-y-2 border-t border-[var(--color-border)] bg-[var(--color-bg)] py-3">{busy&&<div role="status" aria-live="polite" className="space-y-1 text-sm"><p>正在以單一交易套用全部變更，請勿關閉視窗。</p><progress aria-label="正式寫入進度" className="block w-full accent-[var(--color-text)]"/></div>}{error&&<p role="alert" className="whitespace-pre-wrap break-words text-sm text-red-600 dark:text-red-400">{error}</p>}<p className="text-sm">確認後整批寫入正式字典；篩選不影響提交範圍。</p><div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={onClose} className="rounded border border-[var(--color-border)] px-4 py-2">{needsPreview?'返回重新預覽':'取消'}</button><button type="button" disabled={busy||needsPreview||!changes.length} onClick={()=>void confirmTransaction()} className="rounded bg-[var(--color-text)] px-4 py-2 text-[var(--color-bg)] disabled:opacity-40">{busy?'處理中…':'確認全部變更'}</button></div></footer>
 </section>;
}
