require('../loadStudy.cjs');require('fake-indexeddb/auto');
const {deleteDB}=require('idb');
const {fixture:sharedFixture,grade}=require('../fixtures/studyStyleRepository.cjs');
const {displayStudyCards,hasLearningData}=require('../../src/features/study/studySessions.ts');
const test=require('node:test'),assert=require('node:assert/strict');
const day=new Date(2026,8,24,23,55).getTime();
async function fixture(count=3){
 return sharedFixture(count,null,crypto.randomUUID(),'test');
}
async function rate(repo,sessionId,rating,now=day){
 return (await grade(repo,sessionId,rating,now)).session;
}

for(const mode of ['daily','free'])test(`an unfinished ${mode} session converts to the existing scheduled flow`,async()=>{
 const f=await fixture(1);try{
  const initial=await f.repo.startSession('deck','scheduled',day);
  const legacy={...initial,mode,settings_snapshot:undefined};
  await f.db.put('study_sessions',legacy);
  assert.deepEqual((await f.repo.readSession(legacy.id,day)).session,legacy);
  await assert.rejects(()=>f.repo.startSession('deck',mode,day),/正式排程/);
  const resumed=await f.repo.openScheduledSession('deck',day);
  assert.equal(resumed.session.id,legacy.id);
  assert.equal(resumed.session.mode,'scheduled');
  assert.equal(resumed.session.legacy_mode,mode);
  assert.equal((await f.repo.readDeck('deck',true)).events.filter(e=>e.kind==='review').length,0);
  await rate(f.repo,legacy.id,3);
  const history=(await f.repo.readDeck('deck',true)).events;
  assert.equal(history.filter(e=>e.kind==='review'&&e.source==='scheduled').length,1);
 }finally{await f.close();}
});

test('A–Z is live and independent of custom order; blank New state has no edit warning',async()=>{
 const f=await fixture();try{
 let snapshot=await f.repo.readDeck('deck',true);assert.equal(hasLearningData(snapshot.states[0]),false);
 for(const [i,front] of ['zebra','apple','pear'].entries())await f.repo.updateCard(snapshot.cards[i].id,{front,back:String(i)});
 await f.repo.configure('deck',{sort_mode:'az'});await f.repo.addCards('deck',[{front:'banana',back:'蕉'}]);snapshot=await f.repo.readDeck('deck',true);
 assert.deepEqual(displayStudyCards(snapshot.cards,'az').map(c=>c.front),['apple','banana','pear','zebra']);
 assert.deepEqual(displayStudyCards(snapshot.cards,'custom').map(c=>c.front),['zebra','apple','pear','banana']);
 await assert.rejects(()=>f.repo.reorder('deck',snapshot.cards.map(c=>c.id)),/A–Z/);
 }finally{await f.close();}
});
test('retired Page cards never create test resets or progress',async()=>{const f=await fixture(0);try{const page={id:'page_kXB_pon1cdluNzbAk2EBJ',study_items:[{id:'item_da626310-0b85-4ecd-88d0-dee59e00599d',front:'discard',back:'discard'}]};await f.repo.ensureDeck(page);await f.repo.ensureDeck(page);const snapshot=await f.repo.readDeck(page.id,true);assert.equal(snapshot.cards.length,0);assert.equal(snapshot.states.length,0);assert.equal(snapshot.events.length,0);}finally{await f.close();}});

test('v3 backup restores unfinished sessions and official IDs; old backups do not erase them',async()=>{
 const {IndexedDBAdapter}=require('../../src/infrastructure/storage/IndexedDBAdapter.ts');await deleteDB('nexus');let adapter=new IndexedDBAdapter();await adapter.init();
 try{
 const page=await adapter.createPage({kind:'study_set'});let repo=adapter.getStudyRepository();await repo.ensureDeck(page);await repo.addCards(page.id,[{front:'word',back:'字'}]);
 const {session}=await repo.openScheduledSession(page.id,day);
 const backup=await adapter.exportWorkspaceBackup();assert.equal(backup.study.sessions.length,1);
 await adapter.close();await deleteDB('nexus');adapter=new IndexedDBAdapter();await adapter.init();await adapter.importWorkspaceBackup(backup);repo=adapter.getStudyRepository();
 assert.equal((await repo.startSession(page.id,'scheduled',day+2)).id,session.id);await rate(repo,session.id,3,day+2);
 assert.equal((await repo.readDeck(page.id,true)).events.length,2);
 const old=structuredClone(backup);old.schema_version=2;delete old.study.sessions;await adapter.importWorkspaceBackup(old);
 assert.equal((await repo.exportData()).sessions.length,1);
 }finally{await adapter.close();await deleteDB('nexus');}
});

test('a cloud session cannot outrun its event/state snapshot; partial pulls roll back and retry safely',async()=>{
 const source=await fixture(1),target=await fixture(0);try{
 const {session}=await source.repo.openScheduledSession('deck',day);const before=await source.repo.exportData();
 await rate(source.repo,session.id,3);const complete=await source.repo.exportData();
 await assert.rejects(()=>target.repo.mergeRemote({...complete,states:before.states}),/不完整進度/);
 assert.equal((await target.repo.readDeck('deck',true)).events.length,0);
 assert.equal((await target.repo.exportData()).sessions.length,0);
 await target.repo.mergeRemote(complete);assert.equal((await target.repo.readDeck('deck',true)).events.length,2);
 await target.repo.mergeRemote(complete);
 assert.equal((await target.repo.readDeck('deck',true)).events.length,2);
 }finally{await source.close();await target.close();}
});
