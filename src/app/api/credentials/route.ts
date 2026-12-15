import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {randomUUID} from "node:crypto";
import {parseKey,deriveOwnerKey,seal,unseal,newPin,matchesPin,newToken,tokenHash,deviceFor,recordFailure,type VaultRecord,type DeviceRecord} from "../../../features/credentials/crypto";
import {validItems,sanitizeItems,validPin} from "../../../features/credentials/model";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const cookieName=(owner:string)=>"__Secure-nexus-vault-"+owner;
const noStore={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","Vary":"Authorization, Cookie","X-Content-Type-Options":"nosniff"};
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:noStore});
const error=(code:string,status:number)=>reply({error:code},status);
const cookie=(res:NextResponse,owner:string,value:string,maxAge=31536000)=>{res.cookies.set(cookieName(owner),value,{httpOnly:true,secure:true,sameSite:"strict",path:"/api/credentials",maxAge});return res;};
const noSession={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
const uncached:typeof fetch=(input,init)=>fetch(input,{...init,cache:"no-store"});
function configuration(){
 const scope=process.env.NEXUS_VAULT_ENVIRONMENT;
 const actual=process.env.VERCEL_ENV??(process.env.NODE_ENV==="development"||process.env.NODE_ENV==="test"?"development":undefined);
 const authUrl=process.env.NEXT_PUBLIC_SUPABASE_URL,authKey=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 const capability=process.env.NEXUS_VAULT_DB_CAPABILITY;
 if(!scope||scope!==actual||!["preview","production","development"].includes(scope)||!authUrl||!authKey||!capability||! /^[0-9a-f]{64}$/.test(capability))throw Error("Vault configuration");
 return {scope,key:parseKey(process.env.NEXUS_VAULT_KEY),capability,authUrl,authKey,auth:createClient(authUrl,authKey,{auth:noSession,global:{fetch:uncached}})};
}
export async function POST(req:NextRequest){
 try{
  if(req.headers.get("origin")!==req.nextUrl.origin||!req.headers.get("content-type")?.startsWith("application/json"))return error("origin",403);
  const bearer=req.headers.get("authorization");if(!bearer?.startsWith("Bearer "))return error("login",401);
  const {scope,key:masterKey,capability,authUrl,authKey,auth}=configuration();
  const {data:{user},error:authError}=await auth.auth.getUser(bearer.slice(7));if(authError||!user)return error("login",401);if(user.is_anonymous)return error("forbidden",403);
  const owner=user.id,now=Date.now(),key=deriveOwnerKey(masterKey,owner,scope);
  const db=createClient(authUrl,authKey,{auth:noSession,global:{fetch:uncached,headers:{Authorization:bearer}}});
  const args={p_scope:scope,p_capability:capability};
  if(Number(req.headers.get("content-length")??0)>1048576)return error("size",413);
  const raw=await req.text();if(raw.length>1048576)return error("size",413);
  let body:Record<string,unknown>;try{body=JSON.parse(raw);if(!body||typeof body!=="object"||Array.isArray(body))return error("input",400);}catch{return error("input",400);}
  const action=body.action,token=req.cookies.get(cookieName(owner))?.value;
  const {data:rows,error:readError}=await db.rpc("nexus_vault_read",args);if(readError||!Array.isArray(rows)||rows.length>1)throw Error("Vault database");const row=rows[0];
  const newDevice=()=>{const token=newToken();const name=typeof body.name==="string"?body.name.trim().slice(0,80):"";return {token,record:{id:randomUUID(),name:name||"Browser",tokenHash:tokenHash(token),createdAt:now,lastUsedAt:now} satisfies DeviceRecord};};
  const snapshot=(state:VaultRecord,revision:number,current:string)=>reply({status:"ready",revision,items:state.items,devices:state.devices.map(({id,name,createdAt,lastUsedAt})=>({id,name,createdAt,lastUsedAt,current:id===current}))});
  if(!row){
   if(action==="status")return reply({status:"setup"});
   if(action!=="setup"||!validPin(body.pin)||body.confirm!==body.pin)return error("setup",400);
   const device=newDevice();const state:VaultRecord={version:1,...newPin(body.pin,key,owner,scope),failed:0,lockedUntil:0,devices:[device.record],items:[]};
   const {data:created,error:e}=await db.rpc("nexus_vault_cas",{...args,p_expected:0,p_sealed:seal(state,key,owner,scope,1)});
   if(e)throw Error("Vault database");if(created!==1)return error("conflict",409);
   return cookie(snapshot(state,1,device.record.id),owner,device.token);
  }
  const revision=Number(row.revision);if(!Number.isSafeInteger(revision)||revision<1)throw Error("Vault revision");
  const state=unseal(row.sealed,key,owner,scope,revision),device=deviceFor(state,token);
  const persist=async()=>{const next=revision+1;const {data,error:e}=await db.rpc("nexus_vault_cas",{...args,p_expected:revision,p_sealed:seal(state,key,owner,scope,next)});if(e)throw Error("Vault database");return data===next?next:null;};
  if(action==="status")return reply(device?{status:"ready",revision}:{status:"pin",lockedUntil:state.lockedUntil>now?state.lockedUntil:0});
  if(action==="setup")return error("conflict",409);
  if(action==="authorize"||action==="change_pin"){
   if(action==="change_pin"&&!device)return error("device",403);
   if(!validPin(body.pin)||(action==="change_pin"&&(!validPin(body.newPin)||body.confirm!==body.newPin)))return error("input",400);
   if(state.lockedUntil>now)return reply({error:"locked",lockedUntil:state.lockedUntil},429);
   if(!matchesPin(body.pin,state,key,owner,scope)){recordFailure(state,now);const saved=await persist();return saved===null?error("conflict",409):reply({error:state.lockedUntil>now?"locked":"pin",lockedUntil:state.lockedUntil>now?state.lockedUntil:0},state.lockedUntil>now?429:403);}
   state.failed=0;state.lockedUntil=0;
   if(action==="authorize"){if(state.devices.length>=30)return error("devices_full",409);const added=newDevice();state.devices.push(added.record);const saved=await persist();return saved===null?error("conflict",409):cookie(snapshot(state,saved,added.record.id),owner,added.token);}
   if(!device||!validPin(body.newPin))return error("device",403);
   Object.assign(state,newPin(body.newPin,key,owner,scope));state.devices=[device];device.lastUsedAt=now;
   const saved=await persist();return saved===null?error("conflict",409):snapshot(state,saved,device.id);
  }
  if(!device)return cookie(error("device",403),owner,"",0);
  if(action==="read")return snapshot(state,revision,device.id);
  if(action==="write"){
   if(body.revision!==revision)return error("conflict",409);
   if(!validItems(body.items))return error("input",400);
   state.items=sanitizeItems(body.items);device.lastUsedAt=now;
  }else if(action==="revoke"){
   if(typeof body.id!=="string"||!state.devices.some(d=>d.id===body.id))return error("input",400);
   state.devices=state.devices.filter(d=>d.id!==body.id);
  }else if(action==="revoke_others"){state.devices=[device];}
  else return error("input",400);
  const saved=await persist();if(saved===null)return error("conflict",409);
  if(!state.devices.some(d=>d.id===device.id))return cookie(reply({status:"pin"}),owner,"",0);
  return snapshot(state,saved,device.id);
 }catch{return error("unavailable",503);}
}
