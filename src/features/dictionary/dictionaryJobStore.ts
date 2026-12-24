import {openDB} from 'idb';
/** Preserve the existing database and stores so active V3 export checkpoints survive upgrades. */
export const dictionaryJobDatabase=()=>openDB('nexus-dictionary-import-review',2,{upgrade(db){
 if(!db.objectStoreNames.contains('sessions'))db.createObjectStore('sessions',{keyPath:'owner_id'});
 const items=db.createObjectStore('items',{keyPath:'key'});items.createIndex('session','session_key');
 db.createObjectStore('jobs',{keyPath:'key'});
 const pages=db.createObjectStore('export_pages',{keyPath:'key'});pages.createIndex('job','job_id');
}});
export async function loadDictionaryJob<T>(owner:string,type:string):Promise<T|null>{const db=await dictionaryJobDatabase();try{return (await db.get('jobs',JSON.stringify([owner,type])))?.value??null;}finally{db.close();}}
export async function saveDictionaryJob(owner:string,type:string,value:unknown){const db=await dictionaryJobDatabase();try{await db.put('jobs',{key:JSON.stringify([owner,type]),value});}finally{db.close();}}
