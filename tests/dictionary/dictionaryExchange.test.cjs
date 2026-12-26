require("../loadStudy.cjs");
require("fake-indexeddb/auto");
const test = require("node:test"),
  assert = require("node:assert/strict");
const { exchangeCategory } = require("../helpers/dictionaryExchangeCategory.cjs");
const {
  database,
  id,
  owner,
  sql,
  client,
  draft,
} = require("../fixtures/morphemeRetirementDatabase.cjs");
const {
  mapDictionaryDraft,
} = require("../../src/features/dictionary/draftPipeline.ts");
const {loadDictionaryJob,saveDictionaryJob}=require("../../src/features/dictionary/dictionaryJobStore.ts");
test("current job checkpoints survive reopen and isolate owners",async()=>{
 const checkpoint={processed:100,complete:false};
 await saveDictionaryJob(owner,"export",checkpoint);
 assert.deepEqual(await loadDictionaryJob(owner,"export"),checkpoint);
 assert.equal(await loadDictionaryJob(id(900001),"export"),null);
 await saveDictionaryJob(owner,"export",{processed:101,complete:true});
 assert.deepEqual(await loadDictionaryJob(owner,"export"),{processed:101,complete:true});
});
test("V3 parser validates explicit deletion and rejects retired formats", () => {
  const {parseVersionedExchange, parseExchangeV3} = require("../../src/features/dictionary/dictionaryExchange.ts");
  const base = {format:"nexus-dictionary-exchange", schema_version:3,
    exported_at:"2026-12-23T00:00:00Z",scope:{kinds:["root"],query:""},records:[]};
  const deletion = {operation:"delete",entry_id:id(10),version:"a".repeat(32),review:{marked:false,issue_types:[],note:'',revision:null}};
  const raw = records => JSON.stringify({...base,records});
  assert.deepEqual(parseVersionedExchange(raw([deletion])).records,[deletion]);
  assert.throws(()=>parseExchangeV3(raw([deletion,deletion])),/duplicate/);
  assert.throws(()=>parseExchangeV3(raw([{...deletion,version:null}])),/version/);
  assert.throws(()=>parseExchangeV3(raw([{...deletion,snapshot:{}}])),/unsupported field/);
  assert.throws(()=>parseExchangeV3(raw([{...deletion,operation:"merge"}])),/operation/);
  const {review,...oldV3}=deletion;
  assert.throws(()=>parseExchangeV3(raw([oldV3])),/V3 review/);
  const marked={marked:true,issue_types:[1,3],note:'example',revision:id(99)};
  assert.deepEqual(parseExchangeV3(raw([{...deletion,review:marked}])).records[0].review,marked);
  for(const invalid of [{...marked,issue_types:[1,1]},{...marked,issue_types:[9]},{...marked,issue_types:[]},{...marked,revision:null},{...review,note:'residue'}])assert.throws(()=>parseExchangeV3(raw([{...deletion,review:invalid}])),/V3 review/);
  const v2 = {...base,schema_version:2,scope:{...base.scope,statuses:[]}};
  assert.throws(()=>parseVersionedExchange(JSON.stringify({...v2,schema_version:1})),/schema version/);
  assert.throws(()=>parseVersionedExchange(JSON.stringify(v2)),/schema version/);
  assert.throws(()=>parseExchangeV3(JSON.stringify({...base,scope:{...base.scope,statuses:[]}})),/unsupported field statuses/);
});
