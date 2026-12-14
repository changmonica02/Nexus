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

test('recurring finance upgrade preserves posted legacy settlements and validates shared cash through the workspace RPC',async()=>{
 const db=new PGlite();
 const amount='100', account='finance-cash';
 const legacy={title:'舊方案',notes:'',currency:'TWD',type:'income',amount,account,cycle:'month',interval:1,anchorDay:1,
  next:'2025-01-01',trial:'',url:'',state:'active',participants:['甲']};
 const cash=(source,type,amount,date='2025-01-01')=>({id:'subscription:'+source,kind:'transaction',
  payload:{title:'交易',account,type,amount,date,source,target:'',targetAmount:'0'}});
 const legacyPayment=cash('legacy|settlement|old','income','50');
 legacyPayment.payload.settlement={person:'甲',allocations:[{date:'2025-01-01',amount:'50'}]};
 const settings={mode:'automatic',payTotal:false,debitAccount:'',payer:'person',total:'300',selfShare:'100',
  members:[{id:'person',name:'甲',amount:'200'}]};
 const plan={...legacy,participants:undefined,type:'expense',scenario:'shared',sharedBalance:settings,sharedSequence:0,next:'2025-02-01'};
 const entity=(id,kind,payload)=>({id,kind,payload});
 const operation=(value,revision=0)=>({id:crypto.randomUUID(),entity_type:'life_finance_records',entity_id:value.id,kind:'save',expected_revision:revision,value});
 const shared=(id,sequence,event)=>entity(id,'shared_event',{plan:'legacy',sequence,event:{id,date:'2025-02-01',...event}});
 const post=async(...ops)=>(await db.query('select public.apply_workspace_operations($1) result',[JSON.stringify(ops)])).rows[0].result;
 try {
  await workspaceDatabase(db);
  for(const f of [...baseline,...pending,...fs.readdirSync(dir).filter(f=>/^202612.*life_finance/.test(f)&&f<'20261214').sort()]) {
   await db.exec(fs.readFileSync(dir+f,'utf8'));
  }
  await db.query('insert into auth.users values($1),($2)',[owner,other]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await db.exec('set role authenticated');
  await post(operation(entity(account,'account',{title:'帳戶',currency:'TWD',opening:'1000'})),
    operation(entity('legacy','subscription',legacy)),operation(legacyPayment));
  const before=(await db.query("select id,payload,revision from public.life_finance_records order by id")).rows;
  await db.exec('reset role');
  for(const f of fs.readdirSync(dir).filter(f=>/^20261214.*life_finance/.test(f)).sort())await db.exec(fs.readFileSync(dir+f,'utf8'));
  await db.exec('set role authenticated');
  assert.deepEqual((await db.query("select id,payload,revision from public.life_finance_records order by id")).rows,before);
  const historical={legacySettlement:legacy,legacyAccrualThrough:'2025-01-01'};
  await post(operation(entity('legacy','subscription',{...plan,...historical}),1));
  const charge=shared('charge',1,{kind:'charge',occurrence:'2025-02-01',snapshot:{total:'300',selfShare:'100'},payable:{id:'person',amount:'100'},shares:[],cash:null});
  const next={...plan,...historical,next:'2025-03-01',sharedSequence:1};
  const forged=shared('forged',1,{kind:'charge',occurrence:'2025-02-01',snapshot:{total:'280',selfShare:'80'},payable:{id:'person',amount:'80'},shares:[],cash:null});
  await assert.rejects(post(operation(forged),operation(entity('legacy','subscription',next),2)),/does not match recorded terms/);
  await post(operation(charge),operation(entity('legacy','subscription',next),2));
  const reimb=shared('pay',2,{kind:'payment',member:'person',amount:'35',account});
  const advance={...next,sharedSequence:2};
  await assert.rejects(post(operation(reimb),operation(entity('legacy','subscription',advance),3)),/Shared cash mismatch/);
  const actual=cash('legacy|shared|pay','expense','35','2025-02-01');
  const batch=[operation(reimb),operation(actual),operation(entity('legacy','subscription',advance),3)];
  await post(...batch);
  await post(...batch);
  await assert.rejects(post(operation(entity('legacy','subscription',advance),3)),/revision conflict/i);
  await assert.rejects(post(operation(cash('legacy|2025-02-01','expense','99','2025-02-01'))),/Duplicate recurring charge/);
  await assert.rejects(post(operation({...actual,payload:{...actual.payload,amount:'36'}},1)),/immutable/i);
  await post(operation(shared('reverse',3,{kind:'reverse',target:'pay'})),
   operation(entity('legacy','subscription',{...advance,scenario:'subscription',sharedSequence:3}),4));
  assert.equal((await db.query("select payload,deleted_at from public.life_finance_records where id=$1",[actual.id])).rows[0].deleted_at,null);
  assert.deepEqual((await db.query("select payload from public.life_finance_records where id=$1",[legacyPayment.id])).rows[0].payload,legacyPayment.payload);
  const remaining=cash('legacy|settlement|remaining','income','50','2025-02-01');
  remaining.payload.settlement={person:'甲',allocations:[{date:'2025-01-01',amount:'50'}]};
  await post(operation(remaining));
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.equal((await db.query("select count(*)::int count from public.life_finance_records")).rows[0].count,0);
 }finally{await db.close();}
});

test('retired creative writes are blocked at the database boundary without rewriting old receipts or mixed batches',async()=>{
 const db=new PGlite();
 const pageOp=(id,kind,revision=0,action='save')=>({id:crypto.randomUUID(),entity_type:'pages',entity_id:id,kind:action,expected_revision:revision,...(action==='save'?{value:{id,title:id,kind,device_id:'legacy',content_json:{},content_text:'history'}}:{})});
 const post=async(...ops)=>(await db.query('select public.apply_workspace_operations($1) result',[JSON.stringify(ops)])).rows[0].result;
 try{
  await workspaceDatabase(db);
  for(const f of [...baseline,...pending,...fs.readdirSync(dir).filter(f=>/^202612.*life_finance/.test(f)).sort()])await db.exec(fs.readFileSync(dir+f,'utf8'));
  await db.query('insert into auth.users values($1),($2)',[owner,other]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await db.exec('set role authenticated');
  const historical=pageOp('legacy-world','creative');
  await post(historical);
  await post(pageOp('legacy-chapter','novel_chapter'));
  const before=(await db.query('select * from public.pages order by id')).rows;
  await db.exec('reset role');
  await db.exec(fs.readFileSync(dir+'20261214120000_retire_creative_page_writes.sql','utf8'));
  await db.exec('set role authenticated');
  assert.deepEqual((await db.query('select * from public.pages order by id')).rows,before);
  await post(historical); // Existing receipt replay is read-only and still succeeds.
  await assert.rejects(post({...historical,value:{...historical.value,title:'changed'}}),/Operation ID payload conflict/);
  for(const kind of ['creative','novel_chapter'])await assert.rejects(post(pageOp('new-'+kind,kind)),/Retired creative page/);
  await assert.rejects(post(pageOp('legacy-world','note',1)),/Retired creative page/);
  await assert.rejects(post(pageOp('legacy-chapter','novel_chapter',1)),/Retired creative page/);
  const note=pageOp('valid-note','note');
  await assert.rejects(post(note,pageOp('blocked-world','creative')),/Retired creative page/);
  assert.deepEqual((await db.query('select * from public.pages order by id')).rows,before);
  await post(note); // Failed batch did not commit the normal row or its receipt.
  await post(pageOp('valid-note','note',1));
  await post(pageOp('legacy-world','creative',1,'soft_delete'));
  await assert.rejects(post(pageOp('legacy-world','creative',2,'restore')),/Retired creative page/);
  assert.equal((await db.query("select count(*)::int n from public.pages where id='valid-note' and revision=2")).rows[0].n,1);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.equal((await db.query('select count(*)::int n from public.pages')).rows[0].n,0);
 }finally{await db.close();}
});
