require('../loadStudy.cjs');
const {recordLegacyEvent}=require('../fixtures/legacyStudyEvents.cjs');require('fake-indexeddb/auto');
const {openDB,deleteDB}=require('idb');
const test=require('node:test'),assert=require('node:assert/strict');
const {StudyQuestionChanged,StudyRepository,STUDY_STORES}=require('../../src/features/study/StudyRepository.ts');
const {State,createStudyEvent,emptyStudyState,localStudyDay,serializeFSRS,previewStudy,forgottenStudyState}=require('../../src/features/study/studyFSRS.ts');
const {planScheduled,scheduledStatus,dailyNewUsed,isShortStep}=require('../../src/features/study/scheduledStudy.ts');
const {isLearned}=require('../../src/features/study/studySessions.ts');
const {reliableEvent}=require('../../src/features/study/studyReliability.ts');
const now=new Date(2026,9,13,12).getTime();
async function fixture(count=80,owner=null){
 const name=crypto.randomUUID(),db=await openDB(name,1,{upgrade(db){for(const name of STUDY_STORES){const s=db.createObjectStore(name,{keyPath:'id'});if(['study_cards','study_states','study_events'].includes(name)){s.createIndex('deck','deck_id');if(name==='study_events')s.createIndex('deck_day',['deck_id','local_day']);}}}});
 const repo=new StudyRepository(db,()=>owner,'device');await repo.ensureDeck({id:'deck',workspace_owner_id:owner,study_items:[]});await repo.addCards('deck',Array.from({length:count},(_,i)=>({front:'word'+i,back:'字'+i})));
 return {db,repo,close:async()=>{db.close();await deleteDB(name);}};
}
async function grade(repo,id,rating,at=now){const {session,snapshot}=await repo.presentScheduled(id,at);const card=snapshot.cards.find(c=>c.id===session.queue[0]),state=snapshot.states.find(s=>s.id===card.id);const input={sessionId:id,cardId:card.id,revision:session.revision,contentRevision:card.content_revision,expectedHead:state.head,rating,actionId:crypto.randomUUID(),now:at};return {input,session:await repo.rateSession(input)};}
function pure(count=2000){const cards=Array.from({length:count},(_,i)=>({id:'c'+i,deck_id:'deck',owner_id:null,front:'word'+i,back:'字',sort_order:i,content_revision:1,deleted_at:null}));const states=cards.map(c=>createStudyEvent(c,emptyStudyState(c),'review',now-20*86400000,'device','old'+c.id,4).after);return {cards,states,events:[],settings:{id:'deck',owner_id:null,new_limit:20,direction_confirmed:true,schema:2,updated_at:now}};}
test('300 due cards form 3 distinct 100-card batches; unselected cards and due never change',()=>{
 const snapshot=pure(300),all=new Set();let batches=0;
 while(true){const selected=planScheduled(snapshot,now).cards;if(!selected.length)break;assert.equal(selected.length,100);const selectedIds=new Set(selected.map(c=>c.id));const unselected=snapshot.states.filter(s=>!selectedIds.has(s.id));const before=structuredClone(unselected);for(const c of selected){assert.equal(all.has(c.id),false);all.add(c.id);const index=snapshot.states.findIndex(s=>s.id===c.id);snapshot.states[index]=createStudyEvent(c,snapshot.states[index],'review',now,'device','new'+c.id,3,'scheduled').after;}assert.deepEqual(snapshot.states.filter(s=>!selectedIds.has(s.id)),before);batches++;}assert.equal(batches,3);assert.equal(all.size,300);
});
test('New Remember becomes Review through a real interval event; 20/day survives sessions, reset and refresh',async()=>{
 const f=await fixture();try{const session=await f.repo.startSession('deck','scheduled',now);assert.equal(session.targets.length,20);assert.equal((await f.repo.readDeck('deck',true)).events.length,0,'planning is not introduction');for(let i=0;i<20;i++)await grade(f.repo,session.id,3,now+i);const snapshot=await f.repo.readDeck('deck',true);assert.equal(snapshot.events.filter(e=>e.kind==='introduce').length,20);assert.equal(snapshot.events.filter(e=>e.kind==='review').length,20);assert.equal(snapshot.states.filter(s=>s.fixed?.state===State.Review).length,20);assert.ok(snapshot.events.every(reliableEvent));const reopened=new StudyRepository(f.db,()=>null,'second');assert.equal((await reopened.startSession('deck','scheduled',now+30)).targets.length,0);await reopened.updateCard(session.targets[0].card_id,{},true);assert.equal(dailyNewUsed(await reopened.readScheduledDeck('deck',now+40),now+40),20);assert.equal((await reopened.startSession('deck','scheduled',now+40)).targets.length,0);const next=await reopened.startSession('deck','scheduled',now+86400000);assert.equal(next.targets.length,20);}finally{await f.close();}
});
test('New Forgot waits for actual due, each repeat writes an interval event but occupies one slot; resumes waiting',async()=>{
 const f=await fixture(1);try{const session=await f.repo.startSession('deck','scheduled',now);const first=await grade(f.repo,session.id,1,now);await f.repo.rateSession(first.input);let data=await f.repo.readSession(session.id,now);assert.equal(data.session.queue.length,0);assert.equal(forgottenStudyState(data.snapshot.states[0]),true);assert.equal(data.session.completed_at,null);assert.equal(scheduledStatus(data.session,data.snapshot,now).waiting,1);const due=data.snapshot.states[0].fixed.due;const reopened=new StudyRepository(f.db,()=>null,'reopen');assert.equal((await reopened.startSession('deck','scheduled',due-1)).id,session.id);data=await reopened.presentScheduled(session.id,due);assert.equal(data.session.targets.length,1);await grade(reopened,session.id,1,due);data=await reopened.readSession(session.id,due);const next=data.snapshot.states[0].fixed.due;assert.equal(scheduledStatus(data.session,data.snapshot,due).slots,1);await grade(reopened,session.id,3,next);data=await reopened.readSession(session.id,next);assert.ok(data.session.completed_at);assert.equal(data.session.answers,3);const events=(await reopened.readDeck('deck',true)).events;assert.equal(events.filter(e=>e.kind==='review').length,3);assert.equal(events.filter(e=>e.kind==='introduce').length,1);assert.ok(events.every(reliableEvent));}finally{await f.close();}
});
test('Learning/Relearning occupy distinct slots within 100; unselected future steps are never studied early',()=>{
 const s=pure(160);for(let i=0;i<120;i++){s.states[i].fsrs.state=i%2?State.Relearning:State.Learning;s.states[i].fsrs.last_review=now-86400000;s.states[i].fsrs.due=now-1;}
 let p=planScheduled(s,now);assert.equal(p.cards.length,100);assert.equal(p.shortIds.size,100);assert.equal(new Set(p.cards.map(c=>c.id)).size,100);
 s.states[1].fsrs.due=now+600000;p=planScheduled(s,now);assert.equal(p.cards.length,100);assert.equal(p.cards.some(c=>c.id==='c1'),false);assert.equal(isShortStep(s.states[1],now),true);
});
test('local midnight keeps unfinished card state and new usage follows introduction day',async()=>{
 const f=await fixture(2);try{await f.repo.configure('deck',{new_limit:1});const late=new Date(2026,9,13,23,59,30).getTime();const session=await f.repo.startSession('deck','scheduled',late);await grade(f.repo,session.id,1,late);const snapshot=await f.repo.readDeck('deck',true),due=snapshot.states.find(s=>s.fixed).fixed.due;assert.notEqual(localStudyDay(late),localStudyDay(due));assert.equal((await f.repo.readSession(session.id,late)).session.completed_at,null,'a short step crossing midnight still waits for true due');const next=await f.repo.startSession('deck','scheduled',due);assert.equal(next.id,session.id);assert.equal(next.targets.filter(t=>t.counts_toward_limit).length,1);assert.equal(dailyNewUsed(await f.repo.readScheduledDeck('deck',due),due),0);assert.deepEqual((await f.repo.readDeck('deck',true)).states,snapshot.states);}finally{await f.close();}
});
test('order modes, earliest due, legacy ordering fallback, deterministic random and not-due exclusion',()=>{
 const s=pure(4);const newCard={...s.cards[0],id:'new',sort_order:5};s.cards.push(newCard);s.states.push(emptyStudyState(newCard));s.settings.review_limit=3;
 assert.equal(planScheduled(s,now).cards[0].id,'new');s.settings.card_order='review-first';assert.equal(planScheduled(s,now).cards[0].id,'c0');s.settings.card_order='mixed';assert.deepEqual(planScheduled(s,now).cards.map(c=>c.id),['new','c0','c1']);s.settings.card_order='review-first';s.settings.review_order='random';let i=0;assert.deepEqual(planScheduled(s,now,()=>[.9,.7,.5,.1][i++]).cards.map(c=>c.id),['c3','c2','c1']);s.settings.review_order='due';s.states[2].fsrs.due=now+10000;assert.ok(!planScheduled(s,now).cards.some(c=>c.id==='c2'));s.settings.review_order='retrievability';s.states[3].fsrs.stability=.1;assert.equal(planScheduled(s,now).cards[0].id,'c0','removed legacy ordering falls back to due');
});
test('endless practice persists across reopening and changes zero states/events/outbox',async()=>{
 const f=await fixture(2);try{await f.repo.configure('deck',{study_mode:'endless'});const formal=await f.repo.startSession('deck','scheduled',now);await assert.rejects(()=>f.repo.startPractice(formal.id,now));await grade(f.repo,formal.id,3);await grade(f.repo,formal.id,3);let practice=await f.repo.startPractice(formal.id,now);const before=await f.repo.readDeck('deck',true),outbox=await f.repo.pending();for(let i=0;i<8;i++){const card=before.cards.find(c=>c.id===practice.queue[0]);const input={sessionId:practice.id,cardId:card.id,revision:practice.revision,contentRevision:card.content_revision,rating:1+i%4,actionId:crypto.randomUUID(),now:now+i};practice=await f.repo.ratePractice(input);assert.deepEqual(await f.repo.ratePractice(input),practice);}const after=await f.repo.readDeck('deck',true);assert.deepEqual(after.states,before.states);assert.deepEqual(after.events,before.events);assert.deepEqual(await f.repo.pending(),outbox);const reopened=new StudyRepository(f.db,()=>null,'reopen');assert.equal((await reopened.startPractice(formal.id)).answers,8);await assert.rejects(()=>reopened.rateSession({sessionId:practice.id,cardId:practice.queue[0],revision:practice.revision,rating:3,actionId:'x',now}));}finally{await f.close();}
});
test('settings persist in existing owner-scoped source; reject invalid controls and cross-owner read/write',async()=>{
 const owner='11111111-1111-4111-8111-111111111111',f=await fixture(1,owner);try{const patch={study_mode:'endless',review_limit:75,new_limit:8,card_order:'mixed',review_order:'retrievability'};await f.repo.configure('deck',patch);const reopened=new StudyRepository(f.db,()=>owner,'again');const settings=(await reopened.readDeck('deck')).settings;for(const [k,v]of Object.entries(patch))assert.equal(settings[k],v);for(const patch of [{review_limit:0},{review_limit:1.5},{new_limit:-1},{study_mode:'bad'},{card_order:'bad'},{review_order:'bad'}])await assert.rejects(()=>reopened.configure('deck',patch));const other=new StudyRepository(f.db,()=> '22222222-2222-4222-8222-222222222222','other');await assert.rejects(()=>other.readDeck('deck'));await assert.rejects(()=>other.configure('deck',{new_limit:1}));}finally{await f.close();}
});
test('schedule conflict blocks unfinished batch, preserving history and selected quota',async()=>{
 const f=await fixture(1);try{const session=await f.repo.startSession('deck','scheduled',now);const state=(await f.repo.readDeck('deck')).states[0];await f.db.put('study_states',{...state,conflict:true});const data=await f.repo.readSession(session.id,now);assert.equal(data.session.completed_at,null);assert.equal(data.session.targets.length,1);assert.equal(scheduledStatus(data.session,data.snapshot,now).blocked,1);}finally{await f.close();}
});
test('daily 20 introductions accumulates over four 5-card batches and next batch leaves remaining New unchanged',async()=>{
 const f=await fixture(30);try{await f.repo.configure('deck',{review_limit:5});const used=new Set();for(let batch=0;batch<4;batch++){const session=await f.repo.startSession('deck','scheduled',now+batch);assert.equal(session.targets.length,5);for(let i=0;i<5;i++){const result=await grade(f.repo,session.id,3,now+batch);assert.equal(used.has(result.input.cardId),false);used.add(result.input.cardId);}}const s=await f.repo.readDeck('deck',true);assert.equal(dailyNewUsed(s,now),20);assert.equal((await f.repo.startSession('deck','scheduled',now+5)).targets.length,0);assert.equal(s.states.filter(state=>state.fsrs===null&&state.introduced_at===null).length,10);}finally{await f.close();}
});
test('scheduled answer rolls back session, history, state and outbox atomically if durable write fails',async()=>{
 const f=await fixture(1);try{const session=await f.repo.startSession('deck','scheduled',now),data=await f.repo.presentScheduled(session.id,now);const card=data.snapshot.cards[0],state=data.snapshot.states[0],before=await f.repo.exportData(),outbox=await f.repo.pending(),original=crypto.randomUUID;Object.defineProperty(crypto,'randomUUID',{configurable:true,value:()=>()=>{}});try{await assert.rejects(()=>f.repo.rateSession({sessionId:session.id,cardId:card.id,revision:data.session.revision,contentRevision:card.content_revision,expectedHead:state.head,rating:3,actionId:'attempt',now}));}finally{Object.defineProperty(crypto,'randomUUID',{configurable:true,value:original});}assert.deepEqual(await f.repo.exportData(),before);assert.deepEqual(await f.repo.pending(),outbox);}finally{await f.close();}
});
test('due Review Again enters true Relearning; repeated actual due grade returns to Review with one slot',async()=>{
 const f=await fixture(1);try{const [card]=(await f.repo.readDeck('deck')).cards;await recordLegacyEvent(f.db,card.id,'introduce',now,'device',crypto.randomUUID());await recordLegacyEvent(f.db,card.id,'review',now,'device','initial',4);const due=(await f.repo.readDeck('deck')).states[0].fsrs.due;const session=await f.repo.startSession('deck','scheduled',due);await grade(f.repo,session.id,1,due);let data=await f.repo.readSession(session.id,due);assert.equal(data.snapshot.states[0].fixed.state,State.Relearning);assert.equal(scheduledStatus(data.session,data.snapshot,due).slots,1);await grade(f.repo,session.id,3,data.snapshot.states[0].fixed.due);data=await f.repo.readSession(session.id,data.snapshot.states[0].fixed.due);assert.equal(data.snapshot.states[0].fixed.state,State.Review);assert.equal(isLearned(data.snapshot.states[0]),true);assert.ok(data.session.completed_at);assert.equal(data.session.answers,2);}finally{await f.close();}
});
test('empty endless practice is a stable empty state with no formal history or scheduling writes',async()=>{
 const f=await fixture(0);try{await f.repo.configure('deck',{study_mode:'endless'});const formal=await f.repo.startSession('deck','scheduled',now),before=await f.repo.readDeck('deck',true);const practice=await f.repo.startPractice(formal.id,now);assert.equal(practice.targets.length,0);assert.ok(practice.completed_at);const after=await f.repo.readDeck('deck',true);assert.deepEqual(after.states,before.states);assert.deepEqual(after.events,before.events);}finally{await f.close();}
});

test('endless early formal reviews update interval due and stay inside batch cap',async()=>{
 const f=await fixture(2);try{
  await f.repo.configure('deck',{study_mode:'scheduled',new_limit:2});
  const first=await f.repo.startSession('deck','scheduled',now);
  await grade(f.repo,first.id,3,now);await grade(f.repo,first.id,3,now+1);
  await f.repo.configure('deck',{study_mode:'endless',new_limit:0,review_limit:1});
  const second=await f.repo.startSession('deck','scheduled',now+1000);
  assert.equal(second.targets.length,1);assert.equal(second.targets[0].early_review,true);
  const before=(await f.repo.readDeck('deck',true)).states.find(s=>s.id===second.targets[0].card_id).fixed.due;
  await grade(f.repo,second.id,3,now+1000);
  const after=(await f.repo.readDeck('deck',true)).states.find(s=>s.id===second.targets[0].card_id).fixed.due;
  assert.notEqual(after,before);
 }finally{await f.close();}
});
test('200 due cards suspend introducing new cards in either study mode',()=>{
 const s=pure(200),newCard={...s.cards[0],id:'fresh',sort_order:200};s.cards.push(newCard);s.states.push(emptyStudyState(newCard));
 s.settings.study_mode='endless';s.settings.new_limit=20;s.settings.review_limit=50;
 assert.equal(planScheduled(s,now).cards.length,50);
 assert.equal(planScheduled(s,now).cards.some(c=>c.id==='fresh'),false);
 s.settings.study_mode='scheduled';assert.equal(planScheduled(s,now).cards.some(c=>c.id==='fresh'),false);
 s.settings.new_pause_threshold=201;assert.equal(planScheduled(s,now).cards[0].id,'fresh');
});
test('removed low-retrievability preference falls back to stable due order with mixed legacy memory',()=>{
 const snapshot=pure(4);snapshot.settings.review_order='retrievability';
 for(const [id,due] of [['c1',now-10000],['c3',now-20000]]){const s=snapshot.states.find(s=>s.id===id);s.fsrs=null;s.legacy_due_at=due;}
 const order=planScheduled(snapshot,now).cards.map(c=>c.id);assert.deepEqual(new Set(order.slice(0,2)),new Set(['c0','c2']));assert.deepEqual(order.slice(2),['c3','c1']);
 snapshot.cards.reverse();assert.deepEqual(planScheduled(snapshot,now).cards.map(c=>c.id),order);
});

test('new-card sampling reaches every original position, has no duplicates and leaves input progress unchanged',()=>{
 const {sampleNewCards}=require('../../src/features/study/scheduledStudy.ts');
 const values=[0,1,2,3],counts=new Map(values.map(v=>[v,0]));
 // Enumerate the complete Fisher-Yates choice space: every ordered pair equally represented.
 for(let a=0;a<4;a++)for(let b=0;b<3;b++){
  const draws=[(a+.5)/4,(b+.5)/3];const pair=sampleNewCards(values,2,()=>draws.shift());
  assert.equal(new Set(pair).size,2);for(const v of pair)counts.set(v,counts.get(v)+1);
 }
 assert.deepEqual([...counts.values()],[6,6,6,6]);assert.deepEqual(values,[0,1,2,3]);
 const snapshot=pure(8);snapshot.states=snapshot.cards.map(emptyStudyState);snapshot.settings.new_limit=2;snapshot.settings.review_limit=2;snapshot.settings.sort_mode='az';
 const before=structuredClone(snapshot);
 const selected=planScheduled(snapshot,now,()=>.99999).cards.map(c=>c.id);
 assert.ok(selected.includes('c7'),'the end of the deck is eligible even with an A-Z display preference');
 assert.equal(new Set(selected).size,2);assert.deepEqual(snapshot,before);
});

test('resuming an unfinished batch never samples again or mutates unpresented due/quota',async()=>{
 const f=await fixture(60);try{
   await f.repo.configure('deck',{new_limit:10,review_limit:5});
   const session=await f.repo.startSession('deck','scheduled',now),before=await f.repo.exportData(),pending=await f.repo.pending();
   const original=Math.random;Math.random=()=>{throw Error('existing session must not sample');};
   try{const resumed=await f.repo.startSession('deck','scheduled',now);assert.equal(resumed.id,session.id);assert.deepEqual(resumed.targets,session.targets);assert.deepEqual(resumed.queue,session.queue);}finally{Math.random=original;}
   const after=await f.repo.exportData();assert.deepEqual(after.states,before.states);assert.deepEqual(after.events,before.events);assert.deepEqual(await f.repo.pending(),pending);
 }finally{await f.close();}
});

test('a change to another target keeps the shown answer valid and retry records it once',async()=>{
 const f=await fixture(3);
 try{
  const {session,snapshot}=await f.repo.openScheduledSession('deck',now);
  const card=snapshot.cards.find(c=>c.id===session.queue[0]);
  const state=snapshot.states.find(s=>s.id===card.id);
  const input={sessionId:session.id,cardId:card.id,revision:session.revision,contentRevision:card.content_revision,expectedHead:state.head,rating:3,actionId:crypto.randomUUID(),now};
  await f.repo.setCardHidden('deck',session.queue[1],true);
  const refreshed=await f.repo.readSession(session.id,now);
  assert.ok(refreshed.session.revision>session.revision);
  const next=await f.repo.rateSession(input,true);
  assert.equal(next.session.answers,1);
  assert.equal(next.session.presented_card_id,next.session.queue[0]);
  await f.repo.rateSession(input,true);
  assert.equal((await f.repo.readDeck('deck',true)).events.filter(e=>e.kind==='review').length,1);
  const nextCard=next.snapshot.cards.find(c=>c.id===next.session.queue[0]);
  const nextState=next.snapshot.states.find(s=>s.id===nextCard.id);
  await f.repo.updateCard(nextCard.id,{front:'edited elsewhere'});
  const before=await f.repo.exportData();
  await assert.rejects(f.repo.rateSession({...input,cardId:nextCard.id,contentRevision:nextCard.content_revision,expectedHead:nextState.head,revision:next.session.revision,actionId:crypto.randomUUID()},true),StudyQuestionChanged);
  assert.deepEqual(await f.repo.exportData(),before);
 }finally{await f.close();}
});

test('resuming a batch accounts for due cards outside it and their visibility',async()=>{
 for(const hidden of [false,true]){
  const f=await fixture(3);
  try{
   await f.repo.configure('deck',{review_limit:2,new_pause_threshold:1});
   const opened=await f.repo.openScheduledSession('deck',now);
   const outside=opened.snapshot.cards.find(card=>!opened.session.queue.includes(card.id));
   const review=createStudyEvent(outside,emptyStudyState(outside),'review',now-60*86400000,'device',crypto.randomUUID(),3);
   await f.db.put('study_states',review.after);
   if(hidden)await f.repo.setCardHidden('deck',outside.id,true);
   const resumed=await f.repo.openScheduledSession('deck',now);
   assert.equal(resumed.session.id,opened.session.id);
   assert.equal(resumed.session.queue.length,hidden?2:1);
   const card=resumed.snapshot.cards.find(c=>c.id===resumed.session.queue[0]);
   const state=resumed.snapshot.states.find(s=>s.id===card.id);
   const answered=await f.repo.rateSession({sessionId:resumed.session.id,cardId:card.id,revision:resumed.session.revision,contentRevision:card.content_revision,expectedHead:state.head,rating:3,actionId:crypto.randomUUID(),now},true);
   assert.equal(answered.session.queue.length,hidden?1:0);
  }finally{await f.close();}
 }
});
