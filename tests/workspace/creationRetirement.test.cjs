const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {workspaceDatabase}=require('../fixtures/workspaceDatabase.cjs');
const dir='supabase/migrations/';
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
test('permanent creation retirement: purge, mixed batch, immutable receipt, ordinary pages and owner isolation',async()=>{
 const db=new PGlite();
 const op=(id,kind,revision=0,action='save')=>({id:crypto.randomUUID(),entity_type:'pages',entity_id:id,kind:action,expected_revision:revision,...(action==='save'?{value:{id,title:id,kind,device_id:'legacy',content_json:{},content_text:'history',...(kind==='novel_chapter'?{parent_id:'legacy-world',sort_order:0}:{})}}:{})});
 const post=async(...ops)=>(await db.query('select public.apply_workspace_operations($1) result',[JSON.stringify(ops)])).rows[0].result;
 try{
  await workspaceDatabase(db);
  for(const f of fs.readdirSync(dir).filter(f=>/life_/.test(f)).sort())await db.exec(fs.readFileSync(dir+f,'utf8'));
  await db.query('insert into auth.users values($1),($2)',[owner,other]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await db.exec('set role authenticated');
  const historical=op('legacy-world','creative');
  await post(historical,op('legacy-chapter','novel_chapter'),op('kept-study','study_set'));
  await db.exec('reset role');
  await db.exec(fs.readFileSync(dir+'20261214120000_retire_creative_page_writes.sql','utf8'));
  await db.exec('set role authenticated');
  assert.deepEqual((await db.query('select id from public.pages order by id')).rows,[{id:'kept-study'}]);
  assert.equal((await post(historical))[0].hard_deleted,true);
  await assert.rejects(post({...historical,value:{...historical.value,title:'changed'}}),/Operation ID payload conflict/);
  const mixed=[op('new-world','creative'),op('valid-note','note'),op('new-chapter','novel_chapter')];
  const receipts=await post(...mixed);
  assert.deepEqual(receipts.map(r=>r.hard_deleted),[true,false,true]);
  assert.deepEqual(await post(...mixed),receipts);
  assert.equal((await post(op('new-world','creative',1,'restore')))[0].hard_deleted,true);
  await post(op('valid-note','note',1));
  await assert.rejects(post(op('valid-note','creative',2)),/pages_no_retired_creation/);
  assert.deepEqual((await db.query('select id from public.pages order by id')).rows,[{id:'kept-study'},{id:'valid-note'}]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.equal((await db.query('select count(*)::int n from public.pages')).rows[0].n,0);
 }finally{await db.close();}
});
