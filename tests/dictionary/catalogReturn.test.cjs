require('../loadStudy.cjs')
const test=require('node:test'),assert=require('node:assert/strict')
const {adminListHref,adminWorkHref,adminReturnPath,adminContext}=require('../../src/features/dictionary/adminNavigation.ts')
const {clearCatalogPages,catalogPage}=require('../../src/features/dictionary/catalogMemory.ts')
test('editor and import review return to the same filtered page',()=>{
 const filter={catalog:true,kinds:['word'],scope:'word',work:['red','yellow'],statuses:['published'],query:'water & 水',page:17,domain:'nature',subdomain:null}
 for(const import_pending_count of [0,1]){
  const link=adminWorkHref({id:'id',work_status:'red',import_pending_count},filter)
  const from=new URL(link,'https://nexus.invalid').searchParams.get('from')
  assert.deepEqual(adminContext(from),filter)
  assert.equal(adminReturnPath(from),adminListHref(filter))
  assert.equal(adminReturnPath(from,true),adminListHref(filter)+'&deleted=1')
 }
 assert.equal(adminReturnPath('https://elsewhere.invalid/'),'/dictionary/admin')
})
test('deduplicates pending requests, invalidates saved pages and retries failures',async()=>{
 let n=0
 const read=async()=>++n
 assert.deepEqual(await Promise.all([catalogPage('key',read),catalogPage('key',read)]),[1,1])
 assert.equal(await catalogPage('key',read),1)
 clearCatalogPages()
 assert.equal(await catalogPage('key',read),2)
 await assert.rejects(catalogPage('fail',async()=>{throw Error('offline')}))
 assert.equal(await catalogPage('fail',read),3)
})
test('page reuse is isolated by account, query, status and page',async()=>{
 const {listAdminWork}=require('../../src/features/dictionary/adminQueries.ts')
 const before=global.window
 global.window={}
 try{
  let calls=0
  const client={rpc:async()=>({data:{total:++calls,items:[],stats:null}})}
  const base={kinds:['word'],scope:'word',catalog:true,query:'water',statuses:[],work:['yellow'],page:0}
  const read=async(filter={},owner='A')=>(await listAdminWork(client,{...base,...filter},owner)).total
  assert.equal(await read(),1)
  assert.equal(await read({page:1}),2)
  assert.equal(await read({work:['red']}),3)
  assert.equal(await read({query:'book'}),4)
  assert.equal(await read({},'B'),5)
  assert.equal(await read(),1)
  clearCatalogPages()
  assert.equal(await read(),6)
 }finally{clearCatalogPages();if(before===undefined)delete global.window;else global.window=before}
})
