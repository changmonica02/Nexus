require("../loadStudy.cjs");
const test=require("node:test");
const assert=require("node:assert/strict");
const {prepareBatch}=require("../../src/features/life/batchFields.ts");

test("batch edits preserve unselected values, identities and source revisions",()=>{
  const field=(id,type,extra={})=>({id,type,name:id,...extra});
  const list={id:"list",workspace_owner_id:"owner",schema_version:1,fields:[
    field("brand","text"),field("tags","multiselect",{options:["甲","乙"]}),field("done","checkbox"),field("count","number")
  ]};
  const items=Array.from({length:100},(_,i)=>({id:String(i),title:"物品"+i,list_id:"list",workspace_owner_id:"owner",deleted_at:null,revision:i+1,values:{brand:"舊",tags:["甲"]}}));
  const apply=(id,mode,raw="",options=[])=>prepareBatch(list,items,"field:"+id,mode,raw,"TWD",options,new Set());
  assert.equal(apply("brand","keep").length,0);
  assert.throws(()=>apply("brand","set",""),/輸入新值/);
  const renamed=apply("brand","set","新");
  assert.equal(renamed.length,100);
  assert.equal(renamed[99].revision,100);
  assert.equal(items[0].values.brand,"舊");
  assert.deepEqual(renamed[0].values.tags,["甲"]);
  assert.equal(Object.hasOwn(apply("brand","clear")[0].values,"brand"),false);
  assert.deepEqual(apply("tags","add","",["乙"])[0].values.tags,["甲","乙"]);
  assert.deepEqual(apply("tags","remove","",["甲"])[0].values.tags,[]);
  assert.equal(apply("done","set","false")[0].values.done,false);
  assert.throws(()=>apply("count","set","NaN"),/數值/);
  assert.throws(()=>prepareBatch(list,[{...items[0],list_id:"other"}],"field:brand","set","新","",[],new Set()),/項目已變更/);
});
