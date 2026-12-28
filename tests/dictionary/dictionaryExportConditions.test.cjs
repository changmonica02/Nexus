const {withRpcCompatibility}=require("../fixtures/rpcCompatibility.cjs");
require('../loadStudy.cjs');
require('fake-indexeddb/auto');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {selectExportRecords,matchesExportRule,publishedWordLinks,filterOptions}=require('../../src/features/dictionary/exportConditions.ts');
const {previewExport,readExportCandidates,createExportJob,continueExport,exportDocument}=require('../../src/features/dictionary/exchangeExport.ts');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=(n,entry,fields)=>({id:id(n),entry_id:id(entry),revision:1,updated_at:'2026-12-24T00:00:00Z',...fields});
const make=(n,kind,headword,extra={},status='published')=>{
 const {entry,...detail}=extra;
 return {entry_id:id(n),version:'a'.repeat(32),reviews:[],snapshot:{metadata:null,detail:{
 entry:{id:id(n),kind,headword,status,revision:1,published_at:'2026-12-24T00:00:00Z',updated_at:'2026-12-24T00:00:00Z',...entry},
 senses:[row(n+100,n,{part_of_speech:kind==='word'?'noun':null,gloss_zh_tw:'意思'})],
 relations:[],etymologies:[],learning_notes:[],pronunciations:[],examples:[],...(kind==='word'?{derivations:[],public_notes:[]}:{}),...detail}}};
};
const root=make(1,'root','act',{entry:{morpheme_profile:{gloss_zh_tw:'行動',source_language:'la',semantic_domain:'action',semantic_subdomain:'movement'}},senses:[
 row(101,1,{part_of_speech:null,gloss_zh_tw:'做',variants:[{id:id(1001),form:'act',condition:''}]}),
 row(102,1,{part_of_speech:null,gloss_zh_tw:'行動',variants:[{id:id(1002),form:'ag',condition:''}]})],
 etymologies:[row(204,1,{sense_id:id(101),body:'history',data_source:''})]});
const word=make(2,'word','action',{entry:{word_segments:[{id:id(300),text:'act',hint:'做',relation_id:id(200)},{id:id(301),text:'ion',hint:'',relation_id:null}]},relations:[row(200,2,{sense_id:null,target_entry_id:id(1),target_sense_id:id(101)})]});
const plain=make(3,'word','plain');
const draft=make(4,'word','draft',{},'draft');
const records=[root,word,plain,draft];
const rule=(field,op,value='')=>({id:1,field,op,value});
const select=(rules,logic='and',kinds=['word','root'])=>selectExportRecords(records,kinds,rules,logic).map(r=>r.entry_id);
test('condition applicability, mixed AND/OR, actual editor mappings and reverse links',()=>{
 assert.deepEqual(select([rule('split','missing')]),[id(3)]);
 assert.deepEqual(select([rule('hint','partial')]),[id(2)]);
 assert.deepEqual(select([rule('links','partial')]),[id(2)]);
 assert.deepEqual(select([rule('rootMeaning','contains','行動')]),[id(1)]);
 assert.deepEqual(select([rule('language','equals','la'),rule('domain','equals','action'),rule('subdomain','equals','movement')]),[id(1)]);
 assert.deepEqual(select([rule('form','equals','ag'),rule('derivedNote','partial'),rule('derivedLinks','partial')]),[id(1)]);
 assert.deepEqual(select([rule('derivedLinks','partial')],'and',['root']),[id(1)]);
 assert.deepEqual(select([rule('split','missing'),rule('derivedLinks','partial')],'or'),[id(1),id(3)]);
 assert.deepEqual(select([rule('split','missing'),rule('derivedLinks','partial')]),[]);
 assert.deepEqual(select([rule('pos','equals','noun')]),[id(2),id(3)]);
 assert.deepEqual(filterOptions('pos',records,false),[{value:'noun',label:'noun'}]);
 assert.equal(matchesExportRule(root.snapshot.detail,rule('links','unlinked'),publishedWordLinks(records)),false);
});
test('filtered export freezes exact membership, resumes, preserves V3 shape and rejects changed source',async()=>{
 const published=[word,plain];const seen=[];
 const client=withRpcCompatibility({rpc:async(name,args)=>{
  seen.push(args);assert.deepEqual(args.status_filters,['published']);
  const rows=published.filter(r=>!args.after_id||r.entry_id>args.after_id);
  return {data:{total:2,scope_version:'v1',records:args.preview_only?[]:rows.slice(0,1),cursor:rows[0]?.entry_id??null,has_more:rows.length>1},error:null};
 }});
 const scope={kinds:['word'],statuses:['published'],query:'',pending_only:false};
 const preview=await previewExport(client,scope);
 const candidates=await readExportCandidates(client,scope,preview,new AbortController().signal,()=>{});
 const selected=selectExportRecords(candidates,['word'],[rule('split','missing')],'and');
 assert.equal(selected.length,1);
 const initial=await createExportJob(id(999),scope,preview,{ids:selected.map(r=>r.entry_id),kinds:['word']});
 const abort=new AbortController();
 const paused=await continueExport(client,initial,()=>abort.abort(),abort.signal);
 assert.equal(paused.processed,0);assert.equal(paused.scanned,1);assert.equal(paused.complete,false);
 const finished=await continueExport(client,paused,()=>{});
 assert.equal(finished.total,1);assert.equal(finished.processed,1);assert.equal(finished.complete,true);
 const doc=await exportDocument(finished);
 assert.equal(doc.schema_version,3);assert.deepEqual(doc.records.map(r=>r.entry_id),[plain.entry_id]);
 assert.deepEqual(doc.records[0].snapshot,plain.snapshot);
 await assert.rejects(continueExport({rpc:async()=>({data:{records:[],total:2,scope_version:'v2',has_more:false},error:null})},initial,()=>{}),/changed/);
 assert.ok(seen.slice(1).every(a=>a.expected_scope==='v1'));
});

test('hyphen marks reviewed unsplittable words and exempts nonsemantic segments from links',()=>{
 const marked=structuredClone(plain);marked.snapshot.detail.entry.word_segments=[{id:id(901),text:'plain',hint:'-',relation_id:null}];
 const mixed=structuredClone(word);mixed.snapshot.detail.entry.word_segments[1].hint='-';
 const check=(r,f,o)=>matchesExportRule(r.snapshot.detail,rule(f,o),new Set());
 assert.equal(check(marked,'split','present'),true);
 assert.equal(check(marked,'hint','present'),true);
 assert.equal(check(marked,'links','unlinked'),false);
 assert.equal(check(mixed,'links','linked'),true);
 assert.equal(check(mixed,'hint','partial'),false);
 assert.equal(marked.snapshot.detail.entry.word_segments[0].hint,'-');
});

test('example and translation completeness are independent binary conditions',()=>{
 const d=structuredClone(word.snapshot.detail);
 const check=(f,o)=>matchesExportRule(d,rule(f,o),new Set());
 assert.equal(check('example','incomplete'),true);
 d.derivations=[{id:id(801)},{id:id(802)}];
 d.examples=[{derivation_id:id(801),body:'One',translation_zh_tw:'一'}];
 assert.equal(check('example','complete'),false);
 assert.equal(check('example','incomplete'),true);
 d.examples.push({derivation_id:id(802),body:'Two',translation_zh_tw:' '});
 assert.equal(check('example','complete'),true);
 assert.equal(check('translation','incomplete'),true);
 d.examples[1].translation_zh_tw='二';
 assert.equal(check('translation','complete'),true);
 const {exportFields}=require('../../src/features/dictionary/exportConditions.ts');
 assert.deepEqual(exportFields.example.ops,['complete','incomplete']);
 assert.deepEqual(exportFields.translation.ops,['complete','incomplete']);
});
test('subdomain options follow AND parent constraints and clear incompatible values',()=>{
 const {reconcileCategoryRules}=require('../../src/features/dictionary/exportConditions.ts');
 const all=filterOptions('subdomain',[],false);
 const parent={...rule('domain','equals','action'),id:1};
 const restricted=filterOptions('subdomain',[],false,[parent],'and');
 assert.ok(restricted.some(o=>o.value==='movement'));
 assert.ok(restricted.length<all.length);
 const outside=all.find(o=>!restricted.some(v=>v.value===o.value));
 assert.ok(outside);
 const child={...rule('subdomain','equals',outside.value),id:2};
 assert.equal(reconcileCategoryRules([parent,child],'and')[1].value,'');
 assert.equal(reconcileCategoryRules([parent,child],'or')[1].value,outside.value);
 assert.deepEqual(filterOptions('subdomain',[],false,[parent],'or'),all);
});
