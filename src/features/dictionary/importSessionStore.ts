import {dictionaryJobDatabase,saveDictionaryJob} from './dictionaryJobStore';
export {dictionaryJobDatabase,loadDictionaryJob,saveDictionaryJob} from './dictionaryJobStore';
import type {ImportItem,ImportSession} from './importReview';
export async function loadImportSession(owner:string):Promise<ImportSession|null>{
 const db=await dictionaryJobDatabase();try{const saved=await db.get('sessions',owner);if(!saved)return null;
 // v1 sessions survive upgrade without changing operation UUIDs or historical progress.
 if(Array.isArray(saved.items))return saved;
 const rows=await db.getAllFromIndex('items','session',JSON.stringify([owner,saved.id]));
 if(saved.item_count!==undefined&&saved.item_count!==rows.length)throw Error('Import checkpoint is incomplete; do not start a replacement import');
 const {item_count,...metadata}=saved;void item_count;
 return {...metadata,items:rows.sort((a,b)=>a.order-b.order).map(r=>r.item)};
 }finally{db.close();}
}
export async function persistImportSession(session:ImportSession,changed?:ImportItem[]):Promise<void>{
 const db=await dictionaryJobDatabase();try{const tx=db.transaction(['sessions','items'],'readwrite',{durability:'strict'});
 // Observe transaction rejection immediately, including failures before tx.done is awaited.
 const done=tx.done;void done.catch(()=>{});
 try{
 const previous=await tx.objectStore('sessions').get(session.owner_id);
 const {items,...metadata}=session;await tx.objectStore('sessions').put({...metadata,item_count:items.length});
 const order=new Map(items.map((item,index)=>[item.id,index]));
 for(const item of !previous||previous.id!==session.id||Array.isArray(previous.items)?items:changed??items)await tx.objectStore('items').put({key:JSON.stringify([session.owner_id,session.id,item.id]),session_key:JSON.stringify([session.owner_id,session.id]),order:order.get(item.id),item});
 await done;
 }catch(error){try{tx.abort();}catch{}await done.catch(()=>{});throw error;}
 }finally{db.close();}
}
/** Archive only metadata: item rows retain their original IDs and are never removed on replacement. */
export async function archiveImportSession(session:ImportSession){
 await persistImportSession(session);const {items,...metadata}=session;
 await saveDictionaryJob(session.owner_id,'import-archive:'+session.id,{...metadata,item_count:items.length});
}
export async function listArchivedImportSessions(owner:string):Promise<(Omit<ImportSession,'items'>&{item_count:number})[]>{
 const db=await dictionaryJobDatabase();try{return (await db.getAll('jobs')).filter(row=>{const key=JSON.parse(row.key);return key[0]===owner&&String(key[1]).startsWith('import-archive:');}).map(row=>row.value).sort((a,b)=>b.preview_at.localeCompare(a.preview_at));}finally{db.close();}
}
export async function loadArchivedImportSession(owner:string,id?:string):Promise<ImportSession|null>{
 const saved=(await listArchivedImportSessions(owner)).find(s=>!id||s.id===id);if(!saved)return null;
 const db=await dictionaryJobDatabase();try{const rows=await db.getAllFromIndex('items','session',JSON.stringify([owner,saved.id]));if(rows.length!==saved.item_count)throw Error('Archived import is incomplete; keep the original file');const {item_count,...metadata}=saved;void item_count;return {...metadata,items:rows.sort((a,b)=>a.order-b.order).map(r=>r.item)};}finally{db.close();}
}
