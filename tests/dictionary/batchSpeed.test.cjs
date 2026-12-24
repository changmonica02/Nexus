require('../loadStudy.cjs')
const assert=require('node:assert/strict')
const test=require('node:test')
const {importOrder}=require('../../src/features/dictionary/importOrder.ts')
const {inspectDrafts}=require('../../src/features/dictionary/importReview.ts')
const {draft}=require('../fixtures/dictionaryExchangeDatabase.cjs')
function reference(rows){
 const result=[],remaining=rows.slice()
 while(remaining.length){
  const ids=new Set(remaining.map(r=>r.entry_id))
  const index=remaining.findIndex(r=>!r.item.draft.relations.some(x=>ids.has(String(x.target_entry_id))))
  result.push(remaining.splice(Math.max(0,index),1)[0])
 }
 return result
}
test('stable import order for dependency chains, repeated keys, self references and cycles',()=>{
 let seed=7
 const random=n=>(seed=seed*16807%2147483647)%n
 for(let trial=0;trial<100;trial++){
  const rows=Array.from({length:random(80)},(_,id)=>({
   id,entry_id:String(random(40)),item:{draft:{relations:Array.from({length:random(4)},()=>({target_entry_id:String(random(45))}))}}
  }))
  assert.deepEqual(importOrder(rows),reference(rows))
 }
})
test('read-only preview preserves ordered batches when responses arrive out of order',async()=>{
 let active=0,peak=0
 const rows=Array.from({length:102},(_,n)=>draft(2*n))
 const client={rpc:async(name,{drafts})=>{
  assert.equal(name,'inspect_dictionary_review_context')
  assert.ok(drafts.length<=25)
  peak=Math.max(peak,++active)
  await new Promise(r=>setTimeout(r,active===1?15:1))
  active--
  return {data:drafts.map(x=>x.bundle.dictionary_entries[0].id)}
 }}
 const progress=[]
 const ids=await inspectDrafts(client,rows,{exchange:true,onProgress:n=>progress.push(n)})
 assert.equal(peak,3)
 assert.deepEqual(ids,rows.map(r=>r.entry_id))
 assert.deepEqual(progress,[25,50,75,100,102])
 await assert.rejects(inspectDrafts({rpc:async()=>({data:[]})},rows,{exchange:true}),/Invalid import context/)
})
