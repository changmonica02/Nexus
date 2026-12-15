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
