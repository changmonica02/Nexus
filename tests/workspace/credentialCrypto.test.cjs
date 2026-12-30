require("../loadStudy.cjs");
const {test}=require("node:test"),assert=require("node:assert/strict"),{randomBytes}=require("node:crypto");
const {seal,unseal,newPin,matchesPin,newToken,tokenHash,deviceFor,recordFailure,parseKey,deriveOwnerKey}=require("../../src/features/credentials/crypto.ts");
const {validItems,sanitizeItems}=require("../../src/features/credentials/model.ts");
test("authenticated encryption binds account, environment and revision and detects tampering",()=>{
 const key=randomBytes(32),owner="owner",scope="preview";
 const token=newToken(),state={version:1,...newPin("123456",key,owner,scope),failed:0,lockedUntil:0,devices:[{id:"d",name:"test",tokenHash:tokenHash(token),createdAt:1,lastUsedAt:1}],items:[{id:"a",title:"synthetic private title",content_json:{fields:[{id:"f",label:"Password",value:"synthetic secret"}]}}]};
 const encrypted=seal(state,key,owner,scope,1);assert.notEqual(encrypted,seal(state,key,owner,scope,1));assert.ok(!encrypted.includes("synthetic"));assert.deepEqual(unseal(encrypted,key,owner,scope,1),state);
 for(const args of [[randomBytes(32),owner,scope,1],[key,"other",scope,1],[key,owner,"production",1],[key,owner,scope,2]])assert.throws(()=>unseal(encrypted,...args));
 const parts=encrypted.split(".");const bytes=Buffer.from(parts[2],"base64");bytes[0]^=1;parts[2]=bytes.toString("base64");assert.throws(()=>unseal(parts.join("."),key,owner,scope,1));
 assert.ok(matchesPin("123456",state,key,owner,scope));assert.ok(!matchesPin("654321",state,key,owner,scope));assert.equal(deviceFor(state,token).id,"d");state.devices=[];assert.equal(deviceFor(state,token),undefined);
 for(let i=0;i<5;i++)recordFailure(state,1000);assert.equal(state.lockedUntil,901000);recordFailure(state,901001);assert.equal(state.failed,1);
 assert.deepEqual(parseKey(key.toString("base64")),key);assert.throws(()=>parseKey("123456"));
 assert.ok(validItems(state.items));assert.ok(!validItems([...state.items,...state.items]));assert.deepEqual(sanitizeItems(state.items),state.items);
});

test("per-owner HKDF keys, PIN verifiers and device tokens remain independent",()=>{
 const master=randomBytes(32),a=deriveOwnerKey(master,"a","production"),b=deriveOwnerKey(master,"b","production"),preview=deriveOwnerKey(master,"a","preview");
 assert.equal(a.length,32);assert.deepEqual(a,deriveOwnerKey(master,"a","production"));assert.notDeepEqual(a,b);assert.notDeepEqual(a,preview);
 const token=newToken(),state={version:1,...newPin("123456",a,"a","production"),failed:0,lockedUntil:0,devices:[{id:"a",name:"A",tokenHash:tokenHash(token),createdAt:1,lastUsedAt:1}],items:[]};
 const other={...state,...newPin("654321",b,"b","production"),devices:[]};
 const sealed=seal(state,a,"a","production",1);assert.throws(()=>unseal(sealed,b,"a","production",1));assert.throws(()=>unseal(sealed,preview,"a","production",1));assert.ok(!matchesPin("123456",other,b,"b","production"));assert.equal(deviceFor(other,token),undefined);
});

const {folderPath,moveRecord,duplicateFolder,deleteFolder}=require("../../src/features/credentials/model.ts");
const nestedContent=()=>({folders:[
 {id:"a",title:"A",order:1},{id:"b",title:"B",parentId:"a",order:2},
 {id:"c",title:"C",parentId:"b",order:3},{id:"d",title:"D",parentId:"c",order:4},
 {id:"s",title:"Sibling",order:5}
],fields:[
 {id:"root",label:"Root",value:"root"},{id:"f",label:"Field",value:"value",folderId:"b",hideContent:true,order:1},
 {id:"g",label:"Deep",value:"deep",folderId:"d",order:2}
]});
const asItems=content_json=>[{id:"record",title:"Record",content_json}];
test("nested record paths, legacy roots and validation reject missing parents and cycles",()=>{
 const c=nestedContent();
 assert.ok(validItems(asItems(c)));
 assert.deepEqual(folderPath(c.folders,"d").map(f=>f.id),["a","b","c","d"]);
 assert.deepEqual(folderPath(c.folders,null),[]);
 assert.deepEqual(sanitizeItems(asItems(c)),asItems(c));
 assert.deepEqual(sanitizeItems(asItems({folders:[{id:"a",title:"A"}],fields:[]})),asItems({folders:[{id:"a",title:"A"}],fields:[]}));
 for(const parentId of ["missing","a","d",42,{}]){
  const bad={...c,folders:c.folders.map(f=>f.id==="a"?{...f,parentId}:f)};
  assert.equal(validItems(asItems(bad)),false);
 }
 const deep={fields:[],folders:Array.from({length:100},(_,i)=>({id:"f"+i,title:"Folder "+i,...(i?{parentId:"f"+(i-1)}:{})}))};
 assert.ok(validItems(asItems(deep)));assert.equal(folderPath(deep.folders,"f99").length,100);
});
test("moving fields and folders preserves subtrees, supports root and rejects circular moves",()=>{
 const c=nestedContent();
 for(const target of ["a","b","d","missing"])assert.equal(moveRecord(c,"folder","a",target),c);
 const moved=moveRecord(c,"folder","b","s");
 assert.deepEqual(folderPath(moved.folders,"d").map(f=>f.id),["s","b","c","d"]);
 assert.deepEqual(moved.fields,c.fields);
 const root=moveRecord(moved,"folder","b",null);
 assert.deepEqual(folderPath(root.folders,"d").map(f=>f.id),["b","c","d"]);
 const field=moveRecord(root,"field","g","s");
 assert.equal(field.fields.find(f=>f.id==="g").folderId,"s");
 assert.equal(moveRecord(field,"field","g",null).fields.find(f=>f.id==="g").folderId,null);
 assert.ok(validItems(asItems(field)));
});
test("recursive folder duplication remaps every descendant and field with or without values",()=>{
 const c=nestedContent();
 for(const withContent of [false,true]){
  let id=0;
  const next=duplicateFolder(c,"b",withContent,()=>"copy"+(++id));
  assert.equal(next.folders.length,8);assert.equal(next.fields.length,5);
  assert.deepEqual(next.folders.slice(0,2),c.folders.slice(0,2));
  assert.deepEqual(folderPath(next.folders,"copy3").map(f=>f.id),["a","copy1","copy2","copy3"]);
  assert.equal(next.folders.find(f=>f.id==="copy1").title,"B（副本）");
  const copied=next.fields.find(f=>f.id==="copy4");
  assert.deepEqual(copied,{...c.fields[1],id:"copy4",folderId:"copy1",value:withContent?"value":""});
  assert.equal(next.fields.find(f=>f.id==="copy5").folderId,"copy3");
  assert.ok(validItems(asItems(next)));
 }
});
test("deleting nested folders promotes direct children only and preserves legacy roots",()=>{
 const c=nestedContent(),next=deleteFolder(c,"b");
 assert.equal(next.folders.some(f=>f.id==="b"),false);
 assert.deepEqual(folderPath(next.folders,"d").map(f=>f.id),["a","c","d"]);
 assert.equal(next.fields.find(f=>f.id==="f").folderId,"a");
 assert.equal(next.fields.find(f=>f.id==="g").folderId,"d");
 const root=deleteFolder(next,"a");
 assert.equal(root.folders.find(f=>f.id==="c").parentId,null);
 assert.equal(root.fields.find(f=>f.id==="f").folderId,null);
 assert.ok(validItems(asItems(root)));
});
