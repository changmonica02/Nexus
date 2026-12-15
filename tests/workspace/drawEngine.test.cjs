require("../loadStudy.cjs");
const {test}=require("node:test"),assert=require("node:assert/strict");
const {emptyDatabase,readDatabase,numbers,shuffle,weightedIndex,drawGroups,planSize,candidateCount}=require("../../src/features/draw/engine.ts");
const {readQuick,writeQuick}=require("../../src/features/draw/quickPreferences.ts");
const rule=(id,include=[],exclude=[],match="all",amount=1)=>({id,name:id,include,exclude,match,amount});
const item=(id,tagIds,weight=1)=>({id,label:id,tagIds,weight});
test("quick draws respect integer bounds, no repeat, shuffle and weights",()=>{
 const result=numbers(1,29,29,false);assert.equal(new Set(result).size,29);assert.deepEqual([...result].sort((a,b)=>a-b),Array.from({length:29},(_,i)=>i+1));
 assert.deepEqual(numbers(7,7,5,true),[7,7,7,7,7]);assert.throws(()=>numbers(1,2,3,false));assert.throws(()=>numbers(2,1,1,false));
 assert.deepEqual(shuffle([1,2,3],()=>0),[2,3,1]);assert.equal(weightedIndex([0,1,0],()=>0.5),1);
});
test("global matching finds a feasible assignment even with overlapping rules and never repeats across groups",()=>{
 const db={...emptyDatabase(),items:[item("a",["red","rare"]),item("b",["red"]),item("c",["blue","rare"]),item("d",["blue"])]};
 const plan={id:"p",name:"pairs",groups:2,unique:true,rules:[rule("rare",["rare"]),rule("any",["red","blue"],[],"any")]};
 const result=drawGroups(db,plan,()=>0.5);
 assert.equal(planSize(plan),4);assert.equal(new Set(result.flat(2).map(x=>x.id)).size,4);
 for(const group of result)assert.ok(group[0][0].tagIds.includes("rare"));
 assert.equal(candidateCount(db,rule("both",["red","rare"])),1);
 assert.equal(candidateCount(db,rule("excluded",["red"],["rare"])),1);
 assert.throws(()=>drawGroups(db,{...plan,groups:3}),/候選資料不足/);
 assert.equal(drawGroups(db,{...plan,unique:false,groups:3}).length,3);
 assert.deepEqual(readDatabase({legacy:true}),emptyDatabase());
});
test("quick preferences remain local and isolated by owner and mode",()=>{
 const previous=global.localStorage,values=new Map();global.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
 try{const initial=readQuick("numbers","a");writeQuick("numbers","a",{...initial,count:"29"});assert.equal(readQuick("numbers","a").count,"29");assert.equal(readQuick("numbers","b").count,"1");assert.equal(readQuick("dice","a").count,"1");}finally{global.localStorage=previous;}
});
