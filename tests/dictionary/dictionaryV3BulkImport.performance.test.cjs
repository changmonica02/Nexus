require('../loadStudy.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {v3Database,v3Client,id,sql}=require('../fixtures/morphemeDatabase.cjs');
const {prepareV3Bulk,commitV3Bulk}=require('../../src/features/dictionary/exchangeV3Bulk.ts');
const stamp='2026-12-24T00:00:00Z';
const record=(n)=>({operation:'create',review:{marked:false,issue_types:[],note:'',revision:null},entry_id:id(n*10),version:null,snapshot:{metadata:null,detail:{
 entry:{id:id(n*10),kind:'word',headword:'bulk-word-'+n,status:'draft',published_at:null,revision:1,updated_at:stamp},
 senses:[{id:id(n*10+1),entry_id:id(n*10),part_of_speech:'noun',gloss_zh_tw:'詞義'+n,revision:1,updated_at:stamp}],
 relations:[],etymologies:[],learning_notes:[],pronunciations:[],examples:[],derivations:[],public_notes:[]
}}});
const raw=n=>JSON.stringify({format:'nexus-dictionary-exchange',schema_version:3,exported_at:stamp,scope:{kinds:['word'],query:''},records:Array.from({length:n},(_,i)=>record(i+1))});
const sizes=process.env.NEXUS_V3_SCALE_SIZES?.split(',').map(Number)??[300,1000,5000,10000,50000];
for(const n of sizes)test(`V3 bulk import ${n} real SQL entries`,{timeout:1800000},async()=>{
 const pg=await v3Database();
 try{
  const input=raw(n),base=v3Client(pg),calls={};let maxBatch=0,maxPage=0;const started=performance.now();let uploaded,validated;
  const client={rpc:async(name,args)=>{
   calls[name]=(calls[name]??0)+1;
   if(name==='dictionary_v3_stage_batch')maxBatch=Math.max(maxBatch,args.operations.length);
   const r=await base.rpc(name,args);
   if(name==='dictionary_v3_job_status'&&args.job_kind==='preview'&&r.data?.state==='done')validated=performance.now();
   if(name==='dictionary_v3_preview_page')maxPage=Math.max(maxPage,r.data?.length??0);
   return r;
  }};
  const preview=await prepareV3Bulk(client,input,p=>{
   if(p.phase==='validate'){uploaded=performance.now();console.log('V3 uploaded',n,Math.round(uploaded-started),'ms');}
   if(p.phase==='preview'&&p.done===p.total)console.log('V3 preview ready',n,Math.round(performance.now()-started),'ms');
  });
  const previewReady=performance.now();
  assert.equal(preview.changes.length,n*2);assert.ok(preview.token);
  assert.equal(await sql(pg,"select count(*)::int v from dictionary_entries"),0);
  assert.equal(calls.dictionary_v3_baselines,undefined);assert.equal(maxBatch,Math.min(n,200));assert.ok(maxPage<=1000);
  assert.equal(calls.dictionary_v3_stage_batch,Math.ceil(n/200));
  assert.equal(calls.dictionary_v3_enqueue,1);assert.equal(calls.dictionary_v3_job_status,1);assert.equal(calls.dictionary_v3_preview_page,Math.ceil(n*2/1000));
  const commitStart=performance.now();await commitV3Bulk(client,preview);const finish=performance.now();
  assert.equal(calls.dictionary_v3_enqueue,2);assert.equal(calls.dictionary_v3_job_status,2);
  assert.equal(await sql(pg,"select count(*)::int v from dictionary_entries where status='published'"),n);
  assert.equal(await sql(pg,"select count(*)::int v from dictionary_senses"),n);
  await pg.exec('reset role');
  assert.equal(await sql(pg,"select count(*)::int v from dictionary_v3_upload_batches"),0);
  assert.equal(await sql(pg,"select count(*)::int v from dictionary_v3_preview_receipts"),0);
  assert.equal(await sql(pg,"select count(*)::int v from dictionary_v3_preview_pages"),0);
  assert.equal(await sql(pg,"select count(*)::int v from dictionary_v3_write_capability"),0);
  console.log('V3_BULK_SCALE',JSON.stringify({n,bytes:Buffer.byteLength(input),upload_ms:Math.round(uploaded-started),server_preview_ms:Math.round(validated-uploaded),preview_pages_ms:Math.round(previewReady-validated),preview_total_ms:Math.round(previewReady-started),confirm_ms:Math.round(finish-commitStart),maxBatch,maxPage,calls}));
 }finally{await pg.close();}
});
