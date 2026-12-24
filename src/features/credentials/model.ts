export type CredentialField={id:string;label:string;value:string;folderId?:string|null;order?:number;hideContent?:boolean};
export type CredentialFolder={id:string;title:string;order?:number};
export type CredentialItem={id:string;title:string;content_json:{fields:CredentialField[];folders?:CredentialFolder[]}};
export type TrustedDevice={id:string;name:string;createdAt:number;lastUsedAt:number;current:boolean};
export type VaultSnapshot={status:"ready";revision:number;items:CredentialItem[];devices:TrustedDevice[]};
export type VaultStatus={status:"setup"|"pin"|"ready";revision?:number;lockedUntil?:number};
export const validPin=(x:unknown):x is string=>typeof x==="string"&&/^[0-9]{6}$/.test(x);
export function validItems(x:unknown):x is CredentialItem[]{
 if(!Array.isArray(x)||x.length>500)return false;
 const ids=new Set<string>();const validId=(v:unknown)=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
 for(const row of x){if(!row||!validId(row.id)||ids.has(row.id)||typeof row.title!=="string"||row.title.length>200||!Array.isArray(row.content_json?.fields)||row.content_json.fields.length>100)return false;ids.add(row.id);const folders=new Set<string>();if(row.content_json.folders!==undefined){if(!Array.isArray(row.content_json.folders)||row.content_json.folders.length>100)return false;for(const folder of row.content_json.folders){if(!folder||!validId(folder.id)||folders.has(folder.id)||typeof folder.title!=="string"||!folder.title.trim()||folder.title.length>200)return false;folders.add(folder.id);}}const fields=new Set<string>();for(const field of row.content_json.fields){if(!field||!validId(field.id)||fields.has(field.id)||typeof field.label!=="string"||!field.label.trim()||field.label.length>200||typeof field.value!=="string"||field.value.length>16384)return false;if(field.hideContent!==undefined&&typeof field.hideContent!=="boolean")return false;if(field.folderId!=null&&!folders.has(field.folderId))return false;fields.add(field.id);}}
 return JSON.stringify(x).length<=262144;
}
export function sanitizeItems(items:CredentialItem[]):CredentialItem[]{return items.map(({id,title,content_json})=>({id,title,content_json:{fields:content_json.fields.map(({id,label,value,folderId,order,hideContent})=>({id,label,value,...(hideContent===true?{hideContent:true}:{}),...(Number.isSafeInteger(order)?{order}:{}),...(folderId?{folderId}:{})})),...(content_json.folders?{folders:content_json.folders.map(({id,title,order})=>({id,title,...(Number.isSafeInteger(order)?{order}:{})}))}:{})}}));}
