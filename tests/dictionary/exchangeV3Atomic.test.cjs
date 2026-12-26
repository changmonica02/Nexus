require('../loadStudy.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {v3Database,v3Request,id,owner,sql,draft}=require('../fixtures/morphemeDatabase.cjs');
const {mapDictionaryDraft}=require('../../src/features/dictionary/draftPipeline.ts');
test('V3 native transaction: preview, create, update, stale rejection, rewire, delete and rollback',async()=>{
 const pg=await v3Database();
 try{
  const request=(ops,changes=null,token=null)=>v3Request(pg,ops,changes,token);
  const run=async(ops,preview=false)=>{const p=await request(ops);return preview?p:request(ops,p.changes,p.preview_token);};
  await assert.rejects(sql(pg,"select apply_dictionary_exchange_v3_drafts('[]',false) v"),/permission denied/i);
  // Internal snapshot RPC is deliberately not exposed to authenticated clients.
  const snapshot=async e=>{
   await pg.exec('reset role');
   try{return await sql(pg,'select public.dictionary_exchange_record($1) v',[e]);}
   finally{await pg.exec('set role authenticated');}
  };
  await assert.rejects(sql(pg,'select public.dictionary_exchange_record($1) v',[id(7100)]),/permission denied/i);
  const create=d=>({operation:'create',entry_id:d.entry_id,version:null,draft:mapDictionaryDraft(d)});
  const update=async(d)=>{const s=await snapshot(d.entry_id);return {operation:'update',entry_id:d.entry_id,version:s.version,draft:mapDictionaryDraft({...d,revision:s.snapshot.detail.entry.revision,senses:d.senses.map(x=>({...x,revision:s.snapshot.detail.senses.find(y=>y.id===x.id)?.revision}))})};};
  const remove=async(e)=>({operation:'delete',entry_id:e,version:(await snapshot(e)).version});
  const a=draft(7100,'root'),b=draft(7200,'root'),w=draft(7300);
  w.relations=[{id:id(7302),sense_id:id(7301),target_entry_id:a.entry_id,target_sense_id:id(7101)}];
  await run([create(w),create(a),create(b)],true);
  assert.equal(await snapshot(a.entry_id),null);
  await run([create(w),create(a),create(b)]);
  assert.equal((await snapshot(w.entry_id)).snapshot.detail.entry.status,'published');
  const before=await snapshot(w.entry_id);
  const changed={...w,headword:'changed',relations:[{...w.relations[0],target_entry_id:b.entry_id,target_sense_id:id(7201),revision:before.snapshot.detail.relations[0].revision}]};
  const op=await update(changed),del=await remove(a.entry_id);
  const preview=await run([del,op],true);
  assert.ok(preview.changes.some(c=>c.collection==='entry'&&c.operation==='delete'&&c.entry_id===a.entry_id));
  assert.ok(preview.changes.some(c=>c.collection==='relations'&&c.operation==='update'&&c.after.target_entry_id===b.entry_id));
  assert.deepEqual(await snapshot(w.entry_id),before);
  await assert.rejects(request([del,op],preview.changes.slice(1),preview.preview_token),/confirmed changes differ/i);
  assert.deepEqual(await snapshot(w.entry_id),before);
  assert.notEqual(await snapshot(a.entry_id),null);
  await assert.rejects(request([del,op],preview.changes),/token required/i);
  await assert.rejects(request([del,op],preview.changes,id(9999)),/invalid/i);
  await pg.exec('reset role');
  await pg.query("insert into dictionary_admins values($1)",[id(900001)]);
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[id(900001)]);
  await pg.exec('set role authenticated');
  await assert.rejects(request([del,op],preview.changes,preview.preview_token),/invalid/i);
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const expired=await request([del,op]);
  await pg.exec('reset role');
  await pg.query("update dictionary_v3_preview_receipts set expires_at=now()-interval '1 minute' where id=$1",[expired.preview_token]);
  await pg.exec('set role authenticated');
  await assert.rejects(request([del,op],expired.changes,expired.preview_token),/expired/i);
  const committed=await request([del,op],preview.changes,preview.preview_token);
  await assert.rejects(request([del,op],preview.changes,preview.preview_token),/consumed/i);
  await pg.exec('reset role');
  await pg.query("delete from dictionary_admins where user_id=$1",[id(900001)]);
  await pg.exec('set role authenticated');
  assert.deepEqual(committed.changes,preview.changes);
  assert.equal(await snapshot(a.entry_id),null);
  assert.equal((await snapshot(w.entry_id)).snapshot.detail.relations[0].target_entry_id,b.entry_id);
  await assert.rejects(run([op]),/version conflict/i);
  const protectedWord=draft(7600);
  await run([create(protectedWord)]);
  await pg.exec('reset role');
  await pg.query("insert into public.official_study_pack_entries(pack_id,dictionary_entry_id,level,sort_order) values('gsat-1-2',$1,1,0)",[protectedWord.entry_id]);
  await pg.exec('set role authenticated');
  const protectedBefore=await snapshot(protectedWord.entry_id);
  await assert.rejects(run([await remove(protectedWord.entry_id)]),/Protected entry reference/);
  assert.deepEqual(await snapshot(protectedWord.entry_id),protectedBefore);
  await sql(pg,"select download_official_study_pack('gsat-1-2') v");
  await pg.exec('reset role');
  await pg.query("delete from public.official_study_pack_entries where dictionary_entry_id=$1",[protectedWord.entry_id]);
  const links=await sql(pg,"select count(*)::int v from public.study_card_dictionary_links where dictionary_entry_id=$1",[protectedWord.entry_id]);
  assert.ok(links>0);
  await pg.exec('set role authenticated');
  await assert.rejects(run([await remove(protectedWord.entry_id)]),/Protected entry reference/);
  assert.deepEqual(await snapshot(protectedWord.entry_id),protectedBefore);
  const baseline=await snapshot(w.entry_id);
  await assert.rejects(run([create(draft(7400,'root')),await remove(b.entry_id)]));
  assert.equal(await snapshot(id(7400)),null);
  assert.deepEqual(await snapshot(w.entry_id),baseline);
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[id(900001)]);
  await assert.rejects(run([create(draft(7500,'root'))]),/admin required/i);
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  assert.equal(await snapshot(id(7500)),null);
 }finally{await pg.close();}
});

test('V3 queued batches: one preview and confirmation, bound actor, stale commit rolls back and retry is idempotent',async()=>{
 const pg=await v3Database();
 const actor=id(900001);
 const create=d=>({operation:'create',entry_id:d.entry_id,version:null,draft:mapDictionaryDraft(d)});
 const stage=(job,n,ops)=>sql(pg,'select dictionary_v3_stage_batch($1::uuid,$2::int,$3::jsonb) v',[job,n,JSON.stringify(ops)]);
 const enqueue=(job,kind,batches=null,count=null)=>sql(pg,'select dictionary_v3_enqueue($1::uuid,$2::text,$3::int,$4::int) v',[job,kind,batches,count]);
 const status=(job,kind)=>sql(pg,'select dictionary_v3_job_status($1::uuid,$2::text) v',[job,kind]);
 const page=token=>sql(pg,'select dictionary_v3_preview_page($1::uuid,0) v',[token]);
 async function worker(){await pg.exec('reset role');try{await pg.exec('select dictionary_v3_run_job()');}finally{await pg.exec('set role authenticated');}}
 async function switchActor(value){await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[value]);}
 async function completePreview(job,ops){
  await stage(job,0,ops.slice(0,1));await stage(job,1,ops.slice(1));
  await enqueue(job,'preview',2,ops.length);
  assert.equal((await status(job,'preview')).state,'pending');
  await worker();
  const done=await status(job,'preview');assert.equal(done.state,'done',done.error);return done.result;
 }
 try{
  await assert.rejects(sql(pg,'select dictionary_v3_run_job() v'),/permission denied/i);
  const root=draft(8200,'root'),word=draft(8100);
  word.relations=[{id:id(8102),sense_id:id(8101),target_entry_id:root.entry_id,target_sense_id:id(8201)}];
  const ops=[create(word),create(root)];
  const job=id(8400);
  await stage(job,0,[ops[0]]);await enqueue(job,'preview',2,2);await worker();
  assert.match((await status(job,'preview')).error,/incomplete/i);
  assert.equal(await sql(pg,'select count(*)::int v from dictionary_entries'),0);
  const p=await completePreview(id(8401),ops);
  assert.equal(await sql(pg,'select count(*)::int v from dictionary_entries'),0);
  const changes=await page(p.preview_token);
  assert.equal(changes.length,p.change_count);
  assert.ok(changes.some(c=>c.collection==='relations'&&c.after.target_entry_id===root.entry_id));
  await pg.exec('reset role');await pg.query('insert into dictionary_admins values($1)',[actor]);await pg.exec('set role authenticated');
  await switchActor(actor);
  await assert.rejects(page(p.preview_token),/expired|invalid/i);
  await assert.rejects(enqueue(p.preview_token,'commit'),/expired|invalid/i);
  await assert.rejects(status(id(8401),'preview'),/not found/i);
  await switchActor(owner);
  await enqueue(p.preview_token,'commit');await enqueue(p.preview_token,'commit');
  await worker();
  assert.equal((await status(p.preview_token,'commit')).state,'done');
  await enqueue(p.preview_token,'commit'); // lost-response retry does not write again
  assert.equal((await status(p.preview_token,'commit')).state,'done');
  assert.equal(await sql(pg,"select count(*)::int v from dictionary_entries where status='published'"),2);
  await assert.rejects(page(p.preview_token),/expired|invalid/i);

  // An intervening transaction creates the last candidate. Revalidation must
  // reject the entire queued transaction, including the previously valid row.
  const first=create(draft(8500)),last=create(draft(8600));
  const stale=await completePreview(id(8402),[first,last]);
  const raced=await v3Request(pg,[last]);await v3Request(pg,[last],raced.changes,raced.preview_token);
  await enqueue(stale.preview_token,'commit');await worker();
  const rejected=await status(stale.preview_token,'commit');
  assert.equal(rejected.state,'failed');assert.match(rejected.error,/version conflict|identity conflict/i);
  assert.equal(await sql(pg,'select count(*)::int v from dictionary_entries where id=$1',[first.entry_id]),0);
  assert.equal(await sql(pg,'select count(*)::int v from dictionary_entries where id=$1',[last.entry_id]),1);
  // Production ORDO additionally checks auth.jwt()->>'session_id' against
  // auth.sessions. Exercise a revoked session after enqueue without touching production.
  await pg.exec('reset role');
  await pg.exec(`create table public.fixture_active_sessions(id text primary key);
   insert into public.fixture_active_sessions values('${id(900010)}');
   create or replace function public.is_dictionary_admin() returns boolean language sql stable security definer set search_path='' as $$
    select exists(select 1 from public.dictionary_admins where user_id=auth.uid())
     and exists(select 1 from public.fixture_active_sessions where id=auth.jwt()->>'session_id')
   $$;`);
  await pg.exec('set role authenticated');
  const revocable=await completePreview(id(8403),[create(draft(8700)),create(draft(8800))]);
  await enqueue(revocable.preview_token,'commit');
  await pg.exec('reset role');
  await pg.exec('delete from public.fixture_active_sessions');
  await pg.exec('select dictionary_v3_run_job()');
  assert.equal(await sql(pg,"select state v from dictionary_v3_jobs where job_kind='commit' and job_id=$1",[revocable.preview_token]),'failed');
  assert.equal(await sql(pg,'select count(*)::int v from dictionary_entries where id=$1',[id(8700)]),0);

 }finally{await pg.close();}
});


test('V3 publishes word dependencies before their dependents, independent of input ordering',async()=>{
 const pg=await v3Database();
 try{
  const create=d=>({operation:'create',entry_id:d.entry_id,version:null,draft:mapDictionaryDraft(d)});
  const leaf=draft(9100),middle=draft(9200),top=draft(9300);
  middle.relations=[{id:id(9202),sense_id:id(9201),target_entry_id:leaf.entry_id,target_sense_id:id(9101)}];
  top.relations=[{id:id(9302),sense_id:id(9301),target_entry_id:middle.entry_id,target_sense_id:id(9201)}];
  // Deliberately put dependents first; preview and commit must use the same ordering.
  const ops=[create(top),create(middle),create(leaf)];
  const preview=await v3Request(pg,ops);
  assert.equal(await sql(pg,'select count(*)::int v from dictionary_entries'),0);
  await v3Request(pg,ops,preview.changes,preview.preview_token);
  assert.equal(await sql(pg,"select count(*)::int v from dictionary_entries where status='published'"),3);
  assert.equal(await sql(pg,'select count(*)::int v from dictionary_relations'),2);
  // Cycle: reject the entire transaction including an independent ready word.
  const a=draft(9400),b=draft(9500),independent=draft(9600);
  a.relations=[{id:id(9402),sense_id:id(9401),target_entry_id:b.entry_id,target_sense_id:id(9501)}];
  b.relations=[{id:id(9502),sense_id:id(9501),target_entry_id:a.entry_id,target_sense_id:id(9401)}];
  await assert.rejects(v3Request(pg,[create(independent),create(a),create(b)]),/cyclic dependency|cycle|circular/i);
  assert.equal(await sql(pg,'select count(*)::int v from dictionary_entries'),3);
 }finally{await pg.close();}
});
