require('../loadStudy.cjs');
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseJSONBundleWithIgnored,normalizeDictionaryBundle}=require('../../src/features/dictionary/adminImport.ts');
const {draftsFromBundle,validateDictionaryDraft}=require('../../src/features/dictionary/draftPipeline.ts');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

const base=()=>({
 dictionary_entries:[{id:id(1),kind:'word',headword:'occupation'}],
 dictionary_senses:[{id:id(2),entry_id:id(1),part_of_speech:'noun',gloss_zh_tw:'職業'}],
 dictionary_sense_derivations:[{id:id(3),entry_id:id(1),sense_id:id(2),gloss_zh_tw:'工作',sort_order:0,revision:2}],
 dictionary_examples:[{id:id(4),entry_id:id(1),sense_id:id(2),body:'An occupation',translation_zh_tw:'一份職業',derivation_id:id(3),sort_order:0}],
 });
test('B2 JSON Bundle preserves derivation and bilingual example IDs and rejects retired inflections',()=>{
 const {bundle,ignoredFields}=parseJSONBundleWithIgnored(JSON.stringify(base()));
 assert.throws(()=>parseJSONBundleWithIgnored(JSON.stringify({...base(),dictionary_inflections:[{id:id(5),entry_id:id(1),form:'occupations'}]})),/不接受過時或未知欄位/);
 assert.deepEqual(bundle.dictionary_sense_derivations.map(x=>x.id),[id(3)]);
 assert.equal(bundle.dictionary_examples[0].translation_zh_tw,'一份職業');
 assert.equal(bundle.dictionary_examples[0].derivation_id,id(3));
 assert.equal(bundle.dictionary_inflections,undefined);
 assert.deepEqual(ignoredFields,[]);
 const drafts=draftsFromBundle(bundle);
 assert.deepEqual(validateDictionaryDraft(drafts),[]);
 assert.ok(validateDictionaryDraft([{...drafts[0],inflections:[{id:id(5),form_kind:'past',form:'occupied'}]}]).some(x=>x.field==='inflections'));
});
test('B2 JSON Bundle validates stable references, nullable translations and rejects invalid derivations',()=>{
 const b=base();b.dictionary_examples[0].translation_zh_tw=null;
 assert.equal(parseJSONBundleWithIgnored(JSON.stringify(b)).bundle.dictionary_examples[0].translation_zh_tw,null);
 const unlinked=base();unlinked.dictionary_examples[0].derivation_id=null;
 assert.throws(()=>parseJSONBundleWithIgnored(JSON.stringify(unlinked)),/derivation_id/);
 const bad=base();bad.dictionary_sense_derivations[0].sense_id=id(9);
 assert.ok(validateDictionaryDraft(draftsFromBundle(parseJSONBundleWithIgnored(JSON.stringify(bad)).bundle)).some(x=>x.field==='derivations'));
 const badReference=base();badReference.dictionary_examples[0].derivation_id=id(10);
 assert.ok(validateDictionaryDraft(draftsFromBundle(parseJSONBundleWithIgnored(JSON.stringify(badReference)).bundle)).some(x=>x.field==='derivations'));
 const badUUID=base();badUUID.dictionary_examples[0].derivation_id='invalid';
 assert.throws(()=>parseJSONBundleWithIgnored(JSON.stringify(badUUID)),/UUID/);
});
test('B2 partial bundle loads existing derivations before an example translation update',async()=>{
 const partial={dictionary_entries:[{id:id(1),kind:'word',headword:'occupation'}],dictionary_examples:[{id:id(4),entry_id:id(1),sense_id:id(2),body:'An occupation',translation_zh_tw:'一份職業',derivation_id:id(3),sort_order:0}]};
 const calls=[];
 const rpc=async(name,args)=>{
  calls.push(name);
  if(name!=='get_dictionary_entry'||args.entry_uuid!==id(1))throw Error('Unexpected RPC');
  return {data:{entry:{id:id(1),kind:'word',headword:'occupation',revision:1},senses:[{id:id(2),entry_id:id(1),part_of_speech:'noun',gloss_zh_tw:'職業'}],relations:[],etymologies:[],learning_notes:[],derivations:[{id:id(3),entry_id:id(1),sense_id:id(2),gloss_zh_tw:'工作',sort_order:0,revision:1}]},error:null};
 };
 const drafts=await normalizeDictionaryBundle({rpc},partial);
 assert.deepEqual(calls,['get_dictionary_entry']);
 assert.equal(drafts[0].derivations[0].id,id(3));
 assert.equal(drafts[0].examples[0].derivation_id,id(3));
 assert.deepEqual(validateDictionaryDraft(drafts),[]);
});

test('V3 exchange rejects V2 and rejects omitted Word sections and retired fields',()=>{
 const {parseExchangeV3,parseVersionedExchange,draftFromExchange}=require('../../src/features/dictionary/dictionaryExchange.ts');
 const stamp='2026-11-14T08:00:00Z';
 const record={operation:'create',review:{marked:false,issue_types:[],note:'',revision:null},entry_id:id(1),version:null,snapshot:{metadata:null,detail:{
  entry:{id:id(1),kind:'word',headword:'occupation',status:'draft',published_at:null,revision:1,updated_at:stamp},
  senses:[{id:id(2),entry_id:id(1),part_of_speech:'noun',gloss_zh_tw:'職業',revision:1,updated_at:stamp}],
  relations:[],etymologies:[],learning_notes:[],pronunciations:[],examples:[],
  derivations:[{id:id(3),entry_id:id(1),sense_id:id(2),gloss_zh_tw:'工作',sort_order:0,revision:1,updated_at:stamp}],
  public_notes:[{id:id(4),entry_id:id(1),body:'公共筆記',revision:1,updated_at:stamp}]
 }}};
 const document={format:'nexus-dictionary-exchange',schema_version:3,exported_at:stamp,
  scope:{kinds:['word'],query:''},records:[record]};
 const parsed=parseExchangeV3(JSON.stringify(document)).records[0];
 const b2=draftFromExchange({entry_id:parsed.entry_id,version:parsed.version,snapshot:parsed.snapshot,reviews:[]});
 assert.equal(b2.derivations[0].id,id(3));
 assert.equal(b2.public_notes[0].id,id(4));
 const legacy=structuredClone(document);legacy.schema_version=2;
 assert.throws(()=>parseVersionedExchange(JSON.stringify(legacy)));
 for(const field of ['derivations','public_notes']){
  const missing=structuredClone(document);delete missing.records[0].snapshot.detail[field];
  assert.throws(()=>parseExchangeV3(JSON.stringify(missing)));
 }
 for(const field of ['lexical_annotations','inflections']){
  const retired=structuredClone(document);retired.records[0].snapshot.detail[field]=[];
  assert.throws(()=>parseExchangeV3(JSON.stringify(retired)));
 }
});
