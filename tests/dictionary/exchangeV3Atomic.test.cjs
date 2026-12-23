require('../loadStudy.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {database,id,owner,sql,draft}=require('../fixtures/morphemeDatabase.cjs');
const {mapDictionaryDraft}=require('../../src/features/dictionary/draftPipeline.ts');
test('V3 native transaction: preview, create, update, stale rejection, rewire, delete and rollback',async()=>{
 const pg=await database();
 try{
  await pg.exec('reset role');
  const migrations=fs.readdirSync('supabase/migrations').filter(f=>/^202611(13|14|15|16|25).*dictionary.*\.sql$/.test(f)).sort();
  for(const f of migrations)await pg.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  await pg.exec(fs.readFileSync('src/features/dictionary/exchangeV3Atomic.sql','utf8'));
  await pg.exec('set role authenticated');
  const request=(ops,changes=null)=>sql(pg,'select confirm_dictionary_exchange_v3($1::jsonb,$2::jsonb) v',[JSON.stringify(ops),changes===null?null:JSON.stringify(changes)]);
  const run=async(ops,preview=false)=>{const p=await request(ops);return preview?p:request(ops,p.changes);};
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
  await assert.rejects(request([del,op],preview.changes.slice(1)),/confirmed changes differ/i);
  assert.deepEqual(await snapshot(w.entry_id),before);
  assert.notEqual(await snapshot(a.entry_id),null);
  const committed=await request([del,op],preview.changes);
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
