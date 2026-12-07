const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {workspaceDatabase}=require('../fixtures/workspaceDatabase.cjs');
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const dir='supabase/migrations/';
const pending=fs.readdirSync(dir).filter(f=>/^20261128.*life_/.test(f)).sort();
const baseline=fs.readdirSync(dir).filter(f=>/life_/.test(f)&&f<'20261128').sort();
test('fresh main Life baseline upgrades through all nine original migrations, preserves rows and old RPC writes',async()=>{
 const db=new PGlite();
 try{
  await workspaceDatabase(db);
  for(const f of baseline)await db.exec(fs.readFileSync(dir+f,'utf8'));
  await db.query('insert into auth.users values($1),($2)',[owner,other]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const op=async(entity,value,expected=0)=> (await db.query('select public.apply_workspace_operations($1) result',[JSON.stringify([{id:crypto.randomUUID(),entity_type:entity,entity_id:value.id,kind:'save',expected_revision:expected,value}])])).rows[0].result;
  await op('pages',{id:'legacy-task',title:'舊待辦',kind:'todo',device_id:'old',content_json:{},content_text:'原文',task_repeat:'daily',task_repeat_day:1});
  await op('life_lists',{id:'legacy-list',title:'舊清單',fields:[],schema_version:1,sort_order:0});
  await op('life_items',{id:'legacy-item',title:'舊物品',list_id:'legacy-list',category_id:null,values:{},attachment_ids:[],schema_version:1,sort_order:0});
  await op('life_habits',{id:'legacy-habit',title:'舊習慣',cadence:'daily',goal:1,started_on:'2026-11-01',quantities:{'2026-11-02':1}});
  await op('life_finance_records',{id:'legacy-account',kind:'account',payload:{title:'舊帳戶',opening:'10000',currency:'TWD'}});
  await op('life_finance_records',{id:'legacy-transaction',kind:'transaction',payload:{title:'舊支出',amount:'100',account:'legacy-account',type:'expense',date:'2026-11-01'}});
  await op('life_health_records',{id:'legacy-water',kind:'water',data:{date:'2026-11-01',amount:250}});
  const tables=(await db.query("select tablename from pg_tables where schemaname='public' and (tablename like 'life_%' or tablename in ('pages','workspace_operation_receipts','workspace_tombstones')) order by tablename")).rows.map(r=>r.tablename);
  const snapshot={};
  for(const t of tables){const cols=(await db.query('select column_name from information_schema.columns where table_schema=\'public\' and table_name=$1 order by ordinal_position',[t])).rows.map(r=>'"'+r.column_name+'"').join(',');snapshot[t]={cols,rows:(await db.query(`select ${cols} from public.${t} order by 1,2`)).rows};}
  await db.exec(fs.readFileSync("tests/fixtures/life-upgrade/00-preflight.sql","utf8"));
  await db.exec(fs.readFileSync("tests/fixtures/life-upgrade/02-data-conflicts.sql","utf8"));
  assert.equal(pending.length,9);
  for(const [i,f] of pending.entries()){await db.exec(fs.readFileSync(dir+f,'utf8'));await db.exec(fs.readFileSync(`tests/fixtures/life-upgrade/${String(i+3).padStart(2,'0')}-after-${f.slice(0,14)}.sql`,'utf8'));await db.exec(fs.readFileSync('tests/fixtures/life-upgrade/02-data-conflicts.sql','utf8'));for(const t of tables)assert.deepEqual((await db.query(`select ${snapshot[t].cols} from public.${t} order by 1,2`)).rows,snapshot[t].rows,f+': '+t);}
  await db.exec(fs.readFileSync("tests/fixtures/life-upgrade/12-final-integrity.sql","utf8"));
  // Same main-era payloads remain writable after upgrade, without new keys.
  await op('pages',{id:'legacy-task',title:'舊版更新',kind:'todo',device_id:'old',content_json:{},content_text:'原文',task_repeat:'daily',task_repeat_day:1},1);
  await op('life_items',{id:'legacy-item',title:'舊版物品更新',list_id:'legacy-list',category_id:null,values:{},attachment_ids:[],schema_version:1,sort_order:0},1);
  await op('life_finance_records',{id:'legacy-transaction',kind:'transaction',payload:{title:'舊支出更新',amount:'200',account:'legacy-account',type:'expense',date:'2026-11-01'}},1);
  await op('life_health_records',{id:'legacy-water',kind:'water',data:{date:'2026-11-01',amount:300}},1);
  for(const t of ['life_task_executions','life_stock_events','life_stock_positions']){
   assert.equal((await db.query('select relrowsecurity r from pg_class where oid=$1::regclass',['public.'+t])).rows[0].r,true);
   assert.equal((await db.query("select has_table_privilege('authenticated',$1,'INSERT') allowed",['public.'+t])).rows[0].allowed,false);
  }
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);await db.exec('set role authenticated');
  for(const t of ['pages','life_items','life_finance_records','life_health_records','life_habits','life_task_executions','life_stock_events','life_stock_positions'])assert.equal((await db.query(`select * from public.${t}`)).rows.length,0,t);
  await assert.rejects(op('life_items',{id:'legacy-item',title:'越權',list_id:'legacy-list',values:{},attachment_ids:[],schema_version:1},2));
 }finally{await db.close();}
});
