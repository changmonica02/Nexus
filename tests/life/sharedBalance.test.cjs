require("../loadStudy.cjs");
const test=require("node:test"),assert=require("node:assert/strict");
const {chargeEvent,receiptEvent,sharedBalances}=require("../../src/features/life/finance/sharedBalance.ts");
const settings={mode:"manual",payTotal:true,debitAccount:"bank",total:300n,selfShare:60n,members:["a","b","c","d"].map(id=>({id,amount:60n}))};
const charge=(id,occurrence,s=settings)=>chargeEvent(s,id,occurrence,"2026-12-14");
test("signed balance: charge, overpayment, automatic future offset",()=>{
 const events=[charge("c1","dec"),receiptEvent("r1","2026-12-14","a",180n,"cash"),charge("c2","jan"),charge("c3","feb"),charge("c4","mar")];
 const result=sharedBalances(events);
 assert.equal(result.members.get("a"),-60n);
 assert.equal(result.members.get("b"),-240n);
 assert.equal(result.accounts.get("bank"),-1200n);
 assert.equal(result.accounts.get("cash"),180n);
 assert.equal(result.outstanding,780n);
 assert.equal(result.prepaid,0n);
});
test("credit never offsets another member's debt",()=>{
 const result=sharedBalances([charge("c1","dec"),receiptEvent("r1","2026-12-14","a",180n,"cash")]);
 assert.equal(result.outstanding,180n);assert.equal(result.prepaid,120n);
});
test("no personal debit, but member obligations still accrue",()=>{
 const result=sharedBalances([charge("c1","dec",{...settings,payTotal:false,selfShare:0n,debitAccount:""})]);
 assert.equal(result.accounts.size,0);assert.equal(result.outstanding,240n);
});
test("reversal restores both cash and balances; duplicate occurrence rejected",()=>{
 const c=charge("c1","dec"),r=receiptEvent("r1","2026-12-14","a",30n,"cash");
 assert.throws(()=>sharedBalances([c,charge("c2","dec")]),/已扣款/);
 const result=sharedBalances([c,r,{id:"v1",date:"2026-12-14",kind:"reverse",target:"c1"}]);
 assert.equal(result.members.get("a"),30n);assert.equal(result.accounts.has("bank"),false);
 const restored=sharedBalances([c,r,{id:"v1",date:"2026-12-14",kind:"reverse",target:"r1"}]);
 assert.equal(restored.members.get("a"),-60n);assert.equal(restored.accounts.has("cash"),false);
});
test("manual balance adjustment does not move cash",()=>{
 const result=sharedBalances([charge("c1","dec"),{id:"a1",kind:"adjustment",date:"2026-12-14",member:"a",delta:60n}]);
 assert.equal(result.members.get("a"),0n);assert.equal(result.accounts.get("bank"),-300n);
});
