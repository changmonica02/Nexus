const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {workspaceDatabase,applyMigrations,migrationFiles}=require('../fixtures/workspaceDatabase.cjs');
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const pending=migrationFiles(f=>/^20261128.*life_/.test(f));
const baseline=migrationFiles(f=>/life_/.test(f)&&f<'20261128');
test('fresh main Life baseline upgrades through all nine original migrations, preserves rows and old RPC writes',async()=>{
 const db=new PGlite();
 try{
  await workspaceDatabase(db);
  await applyMigrations(db,baseline);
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
  for(const [i,f] of pending.entries()){await applyMigrations(db,[f]);await db.exec(fs.readFileSync(`tests/fixtures/life-upgrade/${String(i+3).padStart(2,'0')}-after-${f.slice(0,14)}.sql`,'utf8'));await db.exec(fs.readFileSync('tests/fixtures/life-upgrade/02-data-conflicts.sql','utf8'));for(const t of tables)assert.deepEqual((await db.query(`select ${snapshot[t].cols} from public.${t} order by 1,2`)).rows,snapshot[t].rows,f+': '+t);}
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
  for(const f of [...baseline,...pending,...migrationFiles(f=>/^202612.*life_finance/.test(f)&&f<'20261214')]) {
   await applyMigrations(db,[f]);
  }
  await db.query('insert into auth.users values($1),($2)',[owner,other]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await db.exec('set role authenticated');
  await post(operation(entity(account,'account',{title:'帳戶',currency:'TWD',opening:'1000'})),
    operation(entity('legacy','subscription',legacy)),operation(legacyPayment));
  const before=(await db.query("select id,payload,revision from public.life_finance_records order by id")).rows;
  await db.exec('reset role');
  for(const f of migrationFiles(f=>/^20261214.*life_finance/.test(f)))await applyMigrations(db,[f]);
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
  await db.exec('reset role');
  for(const f of migrationFiles(f=>/life_finance_shared_collection|finance_recurring_posting_edits/.test(f))) await applyMigrations(db,[f]);
  await db.exec('set role authenticated');
  await post(operation({...actual,payload:{...actual.payload,amount:'36',cashOverride:true}},1));
  const edited=(await db.query("select payload from public.life_finance_records where id=$1",[actual.id])).rows[0].payload;
  assert.equal(edited.amount,'36');
  assert.equal((await db.query("select payload#>>'{event,amount}' amount from public.life_finance_records where id='pay'")).rows[0].amount,'35');
  const deletion={...operation(actual,2),kind:'soft_delete'};
  delete deletion.value;
  await post(deletion);

  await post(operation(shared('reverse',3,{kind:'reverse',target:'pay'})),
   operation(entity('legacy','subscription',{...advance,scenario:'subscription',sharedSequence:3}),4));
  assert.notEqual((await db.query("select payload,deleted_at from public.life_finance_records where id=$1",[actual.id])).rows[0].deleted_at,null);
  assert.deepEqual((await db.query("select payload from public.life_finance_records where id=$1",[legacyPayment.id])).rows[0].payload,legacyPayment.payload);
  const remaining=cash('legacy|settlement|remaining','income','50','2025-02-01');
  remaining.payload.settlement={person:'甲',allocations:[{date:'2025-01-01',amount:'50'}]};
  await post(operation(remaining));
  // New migration must not rewrite any row; test deleted plans and immutable events.
  const wallet='wallet-reference';
  const walletPlan={...plan,account:wallet,sharedBalance:{...settings,payTotal:true,payer:undefined,debitAccount:wallet},sharedSequence:0};
  await post(operation(entity(wallet,'account',{title:'零錢',currency:'TWD',opening:'1000'})),
    operation(entity('wallet-plan','subscription',walletPlan)));
  const eraseWallet={...operation(entity(wallet,'account',{}),1),kind:'soft_delete'};delete eraseWallet.value;
  await assert.rejects(post(eraseWallet),/Finance relationship|Invalid shared debit/);
  const walletCharge=entity('wallet-charge','shared_event',{plan:'wallet-plan',sequence:1,event:{id:'wallet-charge',kind:'charge',date:'2025-02-01',occurrence:'2025-02-01',snapshot:{total:'300',selfShare:'100'},shares:[{id:'person',amount:'200'}],cash:{account:wallet,delta:'-300'}}});
  const walletPosting=entity('subscription:wallet-plan|shared|wallet-charge','transaction',{title:'扣款',account:wallet,type:'expense',amount:'300',date:'2025-02-01',source:'wallet-plan|shared|wallet-charge',target:'',targetAmount:'0'});
  const charged={...walletPlan,next:'2025-03-01',sharedSequence:1};
  await post(operation(walletCharge),operation(walletPosting),operation(entity('wallet-plan','subscription',charged),1));
  const deletedPlan={...charged,deleted:true,state:'cancelled'};
  await post(operation(entity('wallet-plan','subscription',deletedPlan),2));
  const beforeWalletMigration=(await db.query("select id,payload,deleted_at,revision from public.life_finance_records order by id")).rows;
  await db.exec('reset role');
  await applyMigrations(db,migrationFiles(f=>/finance_wallet_reference_lifecycle/.test(f)));
  await db.exec('set role authenticated');
  assert.deepEqual((await db.query("select id,payload,deleted_at,revision from public.life_finance_records order by id")).rows,beforeWalletMigration);
  await assert.rejects(post({...eraseWallet,id:crypto.randomUUID()}),/Finance relationship/);
  await assert.rejects(post(operation(entity('wallet-plan','subscription',{...charged,deleted:false}),3)),/cannot be reopened/);
  await post(operation({...walletPosting,payload:{...walletPosting.payload,account,cashOverride:true}},1));
  await post({...eraseWallet,id:crypto.randomUUID()});
  assert.deepEqual((await db.query("select payload from public.life_finance_records where id='wallet-charge'")).rows[0].payload,walletCharge.payload);
  assert.deepEqual((await db.query("select payload from public.life_finance_records where id='wallet-plan'")).rows[0].payload,JSON.parse(JSON.stringify(deletedPlan)));
  // Legacy invalid reference: prove the old global validator blocks normal spending.
  const stale={...walletPlan,account:'',sharedBalance:{...walletPlan.sharedBalance,debitAccount:account}};
  await post(operation(entity('stale-plan','subscription',stale)));
  await db.exec('reset role');
  await db.query("update public.life_finance_records set payload=jsonb_set(payload,'{sharedBalance,debitAccount}',to_jsonb('missing-wallet'::text)) where id='stale-plan'");
  await db.exec('set role authenticated');
  const normal=entity('unrelated-expense','transaction',{title:'一般支出',account,type:'expense',amount:'170',date:'2025-02-01',source:'',target:'',targetAmount:'0'});
  await assert.rejects(post(operation(normal)),/Invalid shared debit/);
  await db.exec('reset role');
  await applyMigrations(db,migrationFiles(f=>/finance_shared_debit_scope/.test(f)));
  await db.exec('set role authenticated');
  await post(operation(normal));
  assert.equal((await db.query("select payload#>>'{sharedBalance,debitAccount}' debit from public.life_finance_records where id='stale-plan'")).rows[0].debit,'missing-wallet');
  await assert.rejects(post(operation(entity('new-invalid','subscription',{...stale,sharedBalance:{...stale.sharedBalance,debitAccount:'missing-wallet'}}))),/Invalid shared debit/);
  await assert.rejects(post(operation(entity('missing-wallet','account',{title:'錯誤幣別',currency:'USD',opening:'0'}))),/Invalid shared debit/);
  await post(operation(entity('stale-plan','subscription',stale),1));
  // A wallet referenced only by the shared debit field cannot be deleted.
  const guardedWallet='guarded-wallet';
  await post(operation(entity(guardedWallet,'account',{title:'專用錢包',currency:'TWD',opening:'0'})),
    operation(entity('guarded-plan','subscription',{...stale,sharedBalance:{...stale.sharedBalance,debitAccount:guardedWallet}})));
  const removeGuarded={...operation(entity(guardedWallet,'account',{}),1),kind:'soft_delete'};delete removeGuarded.value;
  await assert.rejects(post(removeGuarded),/Invalid shared debit/);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.equal((await db.query("select count(*)::int count from public.life_finance_records")).rows[0].count,0);
 }finally{await db.close();}
});
