"use client";
import {useState} from "react";
import {getSupabase} from "../../infrastructure/supabase/client";
import {DictionaryModal} from "./DictionaryModal";
import {parseExchange} from "./dictionaryExchange";
import {invalidateDictionary} from "./dictionaryInvalidation";
import {useDictionaryText} from "./useDictionaryText";

type RequestRow = {id:string; word:string; base:number; keep:string[]; token?:string};
type Result = RequestRow & {status:string; dropped:{id:string;gloss_zh_tw:string;part_of_speech:string}[]};
const reasons:Record<string,string>={
  pending:"有人工編輯或未決差異",linked:"仍有關聯內容",unmatched:"無相符匯入紀錄",
  edited:"義項已修改",blocked:"草稿缺失、版本衝突或驗證失敗",missing:"保留項目尚未匯入",
  ready:"待移除",saved:"已更新草稿",unchanged:"無須移除",
};

async function rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  const {data,error}=await getSupabase()!.rpc(name,args);
  if(error)throw Error(error.message);
  return data as T;
}

export function DictionaryReviewSync({disabled,button,onRefresh}:{
  disabled:boolean;button:string;onRefresh:()=>void;
}){
  const tr=useDictionaryText();
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
  const [note,setNote]=useState(""),[rows,setRows]=useState<Result[]>([]);
  const [confirm,setConfirm]=useState(false),[limit,setLimit]=useState(50);
  const ready=rows.filter(r=>r.status==="ready");
  const count=ready.reduce((n,r)=>n+r.dropped.length,0);
  async function run(fn:()=>Promise<void>){
    if(busy)return;
    setBusy(true);setConfirm(false);setNote("");setLimit(50);
    try{await fn();}
    catch(e){setRows([]);setNote(tr("操作中斷。部分批次可能已完成，請重新分析並預覽。")+" "+String(e));}
    finally{setBusy(false);invalidateDictionary();onRefresh();}
  }
  async function analyze(){
    setRows([]);
    let next:string|null=null,total=0;
    do{
      const page:{count:number;next:string|null}=await rpc("recheck_dictionary_reviews",{after_id:next});
      total+=page.count;next=page.next;
      setNote(tr("已分析匯入草稿")+" "+total);
    }while(next);
    setNote(tr("重新分析完成")+" · "+total+" · "+tr("純新增列為有草稿，修改、移除或仍有未決差異列為待審核。"));
  }
  async function batch(items:RequestRow[],apply:boolean){
    const results:Result[]=[];
    const size=apply?10:100;
    for(let i=0;i<items.length;i+=size){
      const requests=items.slice(i,i+size).map(({id,word,base,keep,token})=>({id,word,base,keep,token}));
      const page=await rpc<Result[]>("sync_dictionary_review_senses",{requests,apply_changes:apply});
      if(page.length!==requests.length)throw Error(tr("回傳數量不符"));
      page.forEach((r,j)=>{
        if(r.id!==requests[j].id)throw Error(tr("詞條不符"));
        results.push({...requests[j],...r});
      });
      setNote(results.length+" / "+items.length);
    }
    const visible=results.filter(r=>r.status!=="unchanged");
    setRows(visible);
    const skipped=visible.filter(r=>!["saved","ready"].includes(r.status));
    setNote((apply?tr("已更新草稿")+" "+results.filter(r=>r.status==="saved").length:tr("預覽完成"))+
      " · "+tr("無須移除")+" "+(results.length-visible.length)+" · "+tr("需另行確認")+" "+skipped.length);
  }
  async function preview(file:File){
    setRows([]);
    const doc=parseExchange(await file.text());
    const seen=new Set<string>();
    const items:RequestRow[]=[];
    for(const r of doc.records){
      const d=r.snapshot?.detail;
      if(!d||d.entry.kind!=="word")continue;
      const {id,headword,revision}=d.entry;
      if(!id||seen.has(id)||r.entry_id!==id||!d.senses.length||d.senses.some(s=>s.entry_id!==id||!s.id))
        throw Error(tr("詞條或義項識別碼不完整，請檢查檔案。"));
      seen.add(id);
      items.push({id,word:headword,base:revision,keep:d.senses.map(s=>s.id)});
    }
    if(!items.length)throw Error(tr("找不到單字"));
    await batch(items,false);
  }
  return <>
    <button className={button} disabled={disabled||busy} onClick={()=>{setRows([]);setNote("");setOpen(true);}}>{tr("重新分析與同步")}</button>
    {open&&<DictionaryModal title={tr("重新分析與同步")} busy={busy} onClose={()=>setOpen(false)}>
      <div className="space-y-4 text-sm">
        <p>{tr("重新比對所有 JSON 匯入草稿與發布版本，只更新分類，不發布。")}</p>
        <button disabled={busy} className={button} onClick={()=>void run(analyze)}>{tr("重新分析待審核")}</button>
        <div className="space-y-2 border-t pt-4">
          <strong>{tr("同步主義項")}</strong>
          <p>{tr("選擇已匯入的完整 JSON，預覽檔案中未保留的義項。只處理檔案內的單字，不會重新匯入。")}</p>
          <input type="file" accept=".json,application/json" disabled={busy} aria-label={tr("選擇同步檔案")} onChange={e=>{
            const file=e.target.files?.[0];e.target.value="";
            if(file)void run(()=>preview(file));
          }}/>
        </div>
        <p role="status">{note}</p>
        {!!ready.length&&<p>{ready.length} {tr("個單字")} · {tr("待移除主義項")} {count}</p>}
        {!!rows.length&&<div className="max-h-64 overflow-y-auto">
          {rows.slice(0,limit).map(r=><div className="border-b py-2" key={r.id}>
            <b>{r.word}</b> · {tr(reasons[r.status]??"需另行確認")}
            {r.dropped.map(s=><div key={s.id}>{s.part_of_speech} {s.gloss_zh_tw}</div>)}
          </div>)}
          {limit<rows.length&&<button className={button} onClick={()=>setLimit(limit+100)}>{tr("顯示更多")}</button>}
        </div>}
        {!!ready.length&&<div className="space-y-2">
          <label><input type="checkbox" disabled={busy} checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> {tr("確認從草稿移除全部待移除義項，核准前維持原發布版本。")}</label>
          <div><button disabled={busy||!confirm} className={button} onClick={()=>void run(()=>batch(ready,true))}>{tr("從草稿移除")}（{count}）</button></div>
        </div>}
      </div>
    </DictionaryModal>}
  </>;
}
