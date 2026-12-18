require('../loadStudy.cjs');
require('fake-indexeddb/auto');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {IndexedDBAdapter}=require('../../src/infrastructure/storage/IndexedDBAdapter.ts');

test('retired editors purge cached pages and pending payloads without removing quick notes', async t=>{
  const storage=new IndexedDBAdapter();
  await storage.init();
  t.after(()=>storage.close());
  const quick=await storage.createPage({kind:'quick_note',title:'keep'});
  const operations=[];
  for(const kind of ['score','note','document','web','presentation']){
    const page={...quick,id:crypto.randomUUID(),kind,deleted_at:kind==='web'?Date.now():null};
    await storage.db.put('pages',page);
    operations.push({id:crypto.randomUUID(),entity_type:'pages',entity_id:page.id,value:page});
    await assert.rejects(storage.createPage({kind}),/Unsupported/);
  }
  const keep={id:crypto.randomUUID(),entity_type:'pages',entity_id:quick.id,value:quick};
  await storage.db.put('workspace_outbox',{id:'mixed',owner_id:'owner',sequence:2,operations:[...operations,keep]});
  await storage.getWorkspacePersistence().purgeRetiredCreation();
  for(const op of operations)assert.equal(await storage.db.get('pages',op.entity_id),undefined);
  assert.equal((await storage.db.get('pages',quick.id)).title,'keep');
  assert.deepEqual((await storage.db.get('workspace_outbox','mixed')).operations,[keep]);
});
