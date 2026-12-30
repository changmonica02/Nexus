export type CredentialField={id:string;label:string;value:string;folderId?:string|null;order?:number;hideContent?:boolean};
export type CredentialFolder={id:string;title:string;order?:number;parentId?:string|null};
export type CredentialItem={id:string;title:string;content_json:{fields:CredentialField[];folders?:CredentialFolder[]}};
export type TrustedDevice={id:string;name:string;createdAt:number;lastUsedAt:number;current:boolean};
export type VaultSnapshot={status:"ready";revision:number;items:CredentialItem[];devices:TrustedDevice[]};
export type VaultStatus={status:"setup"|"pin"|"ready";revision?:number;lockedUntil?:number};
export const validPin=(x:unknown):x is string=>typeof x==="string"&&/^[0-9]{6}$/.test(x);
// Missing parentId is the legacy root representation.
export function folderPath(folders:CredentialFolder[],id:string|null):CredentialFolder[]|null{
 const byId=new Map(folders.map(f=>[f.id,f])),seen=new Set<string>(),path:CredentialFolder[]=[];
 while(id!==null){
  const folder=byId.get(id);
  if(!folder||seen.has(id))return null;
  seen.add(id);path.push(folder);id=folder.parentId??null;
 }
 return path.reverse();
}
export function moveRecord(content:CredentialItem["content_json"],kind:"field"|"folder",id:string,parentId:string|null){
 const folders=content.folders??[],path=folderPath(folders,parentId);
 if(!path||(kind==="folder"&&path.some(f=>f.id===id)))return content;
 const order=Math.max(0,...folders.filter(f=>(f.parentId??null)===parentId).map(f=>f.order??100000),...content.fields.filter(f=>(f.folderId??null)===parentId).map(f=>f.order??100001))+1;
 if(kind==="folder"){
  if(!folders.some(f=>f.id===id))return content;
  return {...content,folders:folders.map(f=>f.id===id?{...f,parentId,order}:f)};
 }
 if(!content.fields.some(f=>f.id===id))return content;
 return {...content,fields:content.fields.map(f=>f.id===id?{...f,folderId:parentId,order}:f)};
}
export function duplicateFolder(content:CredentialItem["content_json"],id:string,withContent:boolean,newId:()=>string){
 const folders=content.folders??[],root=folders.find(f=>f.id===id);
 if(!root)return content;
 const copies=new Map<string,string>([[id,newId()]]),queue=[id];
 for(let i=0;i<queue.length;i++)for(const f of folders){
  if(f.parentId===queue[i]&&!copies.has(f.id)){copies.set(f.id,newId());queue.push(f.id);}
 }
 const cloned=folders.filter(f=>copies.has(f.id)).map(f=>({...f,id:copies.get(f.id)!,...(f.id===id?{title:(f.title+"（副本）").slice(0,200)}:{parentId:copies.get(f.parentId!)!})}));
 const next=[...folders];next.splice(folders.indexOf(root)+1,0,...cloned);
 return {...content,folders:next,fields:[...content.fields,...content.fields.filter(f=>f.folderId&&copies.has(f.folderId)).map(f=>({...f,id:newId(),folderId:copies.get(f.folderId!)!,value:withContent?f.value:""}))]};
}
export function deleteFolder(content:CredentialItem["content_json"],id:string){
 const folders=content.folders??[],folder=folders.find(f=>f.id===id);
 if(!folder)return content;
 const parentId=folder.parentId??null;
 return {...content,folders:folders.filter(f=>f.id!==id).map(f=>f.parentId===id?{...f,parentId}:f),fields:content.fields.map(f=>f.folderId===id?{...f,folderId:parentId}:f)};
}
export function validItems(x:unknown):x is CredentialItem[]{
 if(!Array.isArray(x)||x.length>500)return false;
 const ids=new Set<string>();const validId=(v:unknown)=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
 for(const row of x){if(!row||!validId(row.id)||ids.has(row.id)||typeof row.title!=="string"||row.title.length>200||!Array.isArray(row.content_json?.fields)||row.content_json.fields.length>100)return false;ids.add(row.id);const folders=new Set<string>();if(row.content_json.folders!==undefined){if(!Array.isArray(row.content_json.folders)||row.content_json.folders.length>100)return false;for(const folder of row.content_json.folders){if(!folder||!validId(folder.id)||folders.has(folder.id)||typeof folder.title!=="string"||!folder.title.trim()||folder.title.length>200)return false;folders.add(folder.id);}for(const folder of row.content_json.folders){if(folder.parentId!=null&&(!validId(folder.parentId)||!folders.has(folder.parentId)))return false;if(!folderPath(row.content_json.folders,folder.id))return false;}}const fields=new Set<string>();for(const field of row.content_json.fields){if(!field||!validId(field.id)||fields.has(field.id)||typeof field.label!=="string"||!field.label.trim()||field.label.length>200||typeof field.value!=="string"||field.value.length>16384)return false;if(field.hideContent!==undefined&&typeof field.hideContent!=="boolean")return false;if(field.folderId!=null&&!folders.has(field.folderId))return false;fields.add(field.id);}}
 return JSON.stringify(x).length<=262144;
}
export function sanitizeItems(items:CredentialItem[]):CredentialItem[]{return items.map(({id,title,content_json})=>({id,title,content_json:{fields:content_json.fields.map(({id,label,value,folderId,order,hideContent})=>({id,label,value,...(hideContent===true?{hideContent:true}:{}),...(Number.isSafeInteger(order)?{order}:{}),...(folderId?{folderId}:{})})),...(content_json.folders?{folders:content_json.folders.map(({id,title,order,parentId})=>({id,title,...(Number.isSafeInteger(order)?{order}:{}),...(parentId?{parentId}:{})}))}:{})}}));}
