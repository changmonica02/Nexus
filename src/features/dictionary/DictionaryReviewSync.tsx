"use client";
import {useState,useRef} from "react";
import {getSupabase} from "../../infrastructure/supabase/client";
import {DictionaryModal} from "./DictionaryModal";
import {invalidateDictionary} from "./dictionaryInvalidation";
import {useDictionaryText} from "./useDictionaryText";

export function DictionaryReviewSync({onClose,button,onRefresh}:{onClose:()=>void;button:string;onRefresh:()=>void}){
  const tr=useDictionaryText();
  const [busy,setBusy]=useState(false),[note,setNote]=useState("");
  const running=useRef(false);
  async function analyze(){
    if(running.current)return;
    running.current=true;setBusy(true);setNote("");
    try{
      const client=getSupabase();if(!client)throw Error("無法連線至字典資料庫");
      let next:string|null=null,total=0;
      do{
        const {data,error}=await client.rpc("recheck_dictionary_reviews",{after_id:next});
        if(error)throw Error(error.message);
        const page=data as {count:number;next:string|null};
        if(!page||!Number.isSafeInteger(page.count)||page.count<0||(page.next!==null&&(typeof page.next!=="string"||page.next===next)))throw Error("無效的重新分析結果");
        total+=page.count;next=page.next;
        setNote(tr("已分析匯入草稿")+" "+total);
      }while(next);
      setNote(tr("重新分析完成")+" · "+total+" · "+tr("純新增列為有草稿，修改、移除或仍有未決差異列為待審核。"));
    }catch(e){setNote(tr("操作中斷。部分批次可能已完成，請重新分析並預覽。")+" "+String(e));}
    finally{running.current=false;setBusy(false);invalidateDictionary();onRefresh();}
  }
  return <DictionaryModal title={tr("重新分析待審核")} busy={busy} onClose={onClose}>
    <div className="space-y-4 text-sm">
      <p>{tr("重新比對所有 JSON 匯入草稿與發布版本，只更新分類，不發布。")}</p>
      <button disabled={busy} className={button} onClick={()=>void analyze()}>{tr("重新分析待審核")}</button>
      <p role="status">{note}</p>
    </div>
  </DictionaryModal>;
}
