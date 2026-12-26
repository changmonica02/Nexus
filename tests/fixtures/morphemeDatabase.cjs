require('../loadStudy.cjs');
const base=require('./dictionaryTransferDatabase.cjs');
const {applyMigrations,migrationFiles}=require('./workspaceDatabase.cjs');
const migration='20261112012042_dictionary_morpheme_senses.sql';
async function database(){const pg=await base.database();await pg.exec('reset role');await applyMigrations(pg,[migration,'20261112120627_dictionary_catalog_query_plan.sql']);await pg.exec('set role authenticated');return pg;}
// Current V3 profile. Historical tests retain the original database() profile.
async function v3Database(){
 const pg=await database();
 try{
  await pg.exec('reset role');
  // Emulate the Supabase JWT session claim; the production admin guard also
  // checks the session against auth.sessions.
  await pg.exec(`create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}')$$;`);
  await pg.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({session_id:base.id(900010)})]);
  const files=migrationFiles(f=>/^202611(13|14|15|16|25).*dictionary.*\.sql$/.test(f));
  files.push('20261223103414_dictionary_v3_preview_only.sql','20261223134642_dictionary_v3_enable_confirmed_transactions.sql','20261224083000_dictionary_legacy_exchange_rpc_retirement.sql','20261224090000_dictionary_legacy_exchange_rpc_retirement_phase2.sql','20261224100000_dictionary_v3_bulk_import.sql','20261226053022_dictionary_v3_publication_dependency_order.sql','20261226093400_dictionary_revision_flags.sql','20261226100000_dictionary_v3_clear_revision_flags.sql');
  await applyMigrations(pg,files);
  await pg.query('select 1 from public.dictionary_v3_preview_receipts limit 1');
  await pg.exec('set role authenticated');
  return pg;
 }catch(error){await pg.close();throw error;}
}
function v3Request(pg,operations,changes=null,token=null){
 return base.sql(pg,'select confirm_dictionary_exchange_v3($1::jsonb,$2::jsonb,$3::uuid) v',[JSON.stringify(operations),changes===null?null:JSON.stringify(changes),token]);
}
function v3Baselines(pg,ids){return base.sql(pg,'select dictionary_v3_baselines($1::uuid[]) v',[ids]);}
function v3Client(pg,fallback=client(pg)){
 return { ...fallback,async rpc(name,args={}){
  try{
   if(name==='dictionary_v3_baselines')return {data:await v3Baselines(pg,args.entry_ids),error:null};
   if(name==='dictionary_v3_job_status'){
    // No pg_cron in the isolated fixture. Exercise the same private worker
    // as the schema owner, not the authenticated client.
    await pg.exec('reset role');
    try{await pg.exec('select public.dictionary_v3_run_job()');}
    finally{await pg.exec('set role authenticated');}
   }
   if(name==='confirm_dictionary_exchange_v3')return {data:await v3Request(pg,args.operations,args.expected_changes??null,args.preview_token??null),error:null};
   return await fallback.rpc(name,args);
  }catch(error){return {data:null,error:{message:error.message,code:error.code}};}
 }};
}
const identifier=value=>{if(!/^[a-z_][a-z0-9_]*$/.test(value))throw Error('Invalid test identifier');return '"'+value+'"';};
function client(pg){return {rpc:async(name,args={})=>{try{identifier(name);const entries=Object.entries(args);const v=await base.sql(pg,`select public.${name}(${entries.map(([key],i)=>`${identifier(key)}=>$${i+1}`).join(',')}) v`,entries.map(([key,v])=>v!==null&&typeof v==='object'&&(!Array.isArray(v)||['drafts','operations','proposals'].includes(key))?JSON.stringify(v):v));return {data:v,error:null};}catch(error){return {error:{message:error.message,code:error.code}};}},from(table){return query(pg,{table,columns:'*',filters:[],orders:[],limit:100});}};}
function query(pg,plan){
 const api={select(columns){plan.columns=columns;return api;},eq(key,value){plan.filters.push({key,value,op:'eq'});return api;},in(key,value){plan.filters.push({key,value,op:'in'});return api;},contains(key,value){plan.filters.push({key,value,op:'contains'});return api;},ilike(key,value){plan.filters.push({key,value,op:'ilike'});return api;},order(key,options={}){plan.orders.push({key,ascending:options.ascending!==false});return api;},limit(n){plan.limit=n;return api;},range(a,b){plan.offset=a;plan.limit=b-a+1;return api;},maybeSingle(){plan.single=true;return executeQuery(pg,plan);},then(resolve,reject){return executeQuery(pg,plan).then(resolve,reject);}};return api;
}
async function executeQuery(pg,plan){try{
 if(!/^dictionary_[a-z_]+$/.test(plan.table))throw Error('Only isolated dictionary fixture queries allowed');
 const fields=plan.columns==='*'?'*':plan.columns.split(',').map(identifier).join(','),values=[];
 const where=plan.filters.map(f=>{const col=identifier(f.key);if(f.op==='in')return `${col} in (${f.value.map(v=>{values.push(v);return '$'+values.length;}).join(',')||'null'})`;values.push(f.op==='contains'?JSON.stringify(f.value):f.value);return `${col} ${f.op==='contains'?'@>':f.op==='ilike'?'ilike':'='} $${values.length}${f.op==='contains'?'::jsonb':''}`;}).join(' and ');
 const ordering=plan.orders.map(o=>identifier(o.key)+(o.ascending?' asc':' desc')).join(',');
 if(!Number.isSafeInteger(plan.limit)||plan.limit<0||plan.limit>200)throw Error('Unbounded fixture query');
 const {rows}=await pg.query(`select ${fields} from public.${identifier(plan.table)}${where?' where '+where:''}${ordering?' order by '+ordering:''} limit ${plan.limit} offset ${Math.max(0,plan.offset??0)}`,values);
 return {data:plan.single?rows[0]??null:rows,error:null,count:rows.length};
 }catch(error){return {error:{message:error.message,code:error.code},data:null};}}
module.exports={...base,database,client,executeQuery,migration,v3Database,v3Request,v3Baselines,v3Client};
