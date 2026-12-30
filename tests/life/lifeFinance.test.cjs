require("../loadStudy.cjs");
require("fake-indexeddb/auto");
const test=require("node:test"),assert=require("node:assert/strict");
const {IndexedDBAdapter}=require("../../src/infrastructure/storage/IndexedDBAdapter.ts");
const {budgetAt,budgetMode,budgetHistory,budgetSpent,financeRow,financeRows,preferencesId}=require("../../src/features/life/finance/model.ts");
const {minorUnits,exchange}=require("../../src/features/life/finance/money.ts");
const {accountBalances,financeTotals,holdings,subscriptionNext}=require("../../src/features/life/finance/ledger.ts");
const {scheduleOccurrences}=require("../../src/features/life/scheduleRecurrence.ts");
const owner="finance-unit-owner";
const common={title:"測試",notes:""};
test("finance forms preserve the required hidden notes field for every editable record",()=>{
 const {initialDraft,fieldsFor,encodeDraft}=require("../../src/features/life/finance/financeFields.ts");
 for(const kind of ["account","transaction","estimate","budget","subscription","asset","goal","contribution","instrument","trade"]){
   const draft={...initialDraft(kind,"TWD",new Date(2026,0,1)),title:"測試",amount:"100",quantity:"1",notes:"既有備註"};
   const fields=fieldsFor(kind,draft,[],[]);
   assert.equal(encodeDraft(kind,draft,fields).notes,"既有備註",kind);
   delete draft.notes;
   assert.equal(encodeDraft(kind,draft,fields).notes,"",kind);
 }
});

const account=(id,type,currency,opening)=>financeRow(owner,"account",{...common,type,currency,opening,icon:"",color:"#000000",archived:false,limit:"0",statementDay:1,paymentDay:15,due:""},id);
const transaction=(id,type,account,amount,target="",targetAmount="0")=>financeRow(owner,"transaction",{...common,date:"2026-01-31",type,account,amount,target,targetAmount,category:"餐飲",source:"",attachment:""},id);
test("minor units, manual rates, card charges and transfers yield distinct cash flow and balances",()=>{
 assert.equal(minorUnits("0.10","USD")+minorUnits("0.20","USD"),30n);
 assert.equal(exchange(999n,"USD","TWD","32.543"),32510n);
 assert.throws(()=>minorUnits("14.1","JPY"));
 const records=[account("bank","bank","TWD","1000000"),account("visa","card","TWD","0"),account("usd","wallet","USD","100"),
 financeRow(owner,"preferences",{currency:"TWD",rates:{USD:"32.5"},categories:["餐飲"]},preferencesId(owner)),
 transaction("income","income","bank","50000"),transaction("meal","expense","visa","12000"),
 transaction("pay","cardPayment","bank","12000","visa","12000"),transaction("fx","transfer","bank","3250","usd","100")];
 const result=financeTotals(records,"2026-01-01","2026-01-31");
 assert.equal(result.income,50000n);assert.equal(result.expense,12000n);
 assert.equal(result.balances.get("visa"),0n);assert.equal(result.balances.get("usd"),200n);
 assert.equal(result.net,1041250n);assert.deepEqual(result.missing,[]);
});
test("weighted average retains exact remaining cost and omits missing market prices",()=>{
 const stock=financeRow(owner,"instrument",{...common,type:"etf",currency:"TWD",price:""},"stock");
 const trade=(id,type,quantity,price,fee,date)=>financeRow(owner,"trade",{...common,instrument:"stock",type,quantity,price,fee,date},id);
 const rows=[stock,trade("first","buy","2000000","150","1","2026-01-01"),trade("second","sell","1000000","200","2","2026-01-02")];
 const [position]=holdings(rows);
 assert.equal(position.cost,150n);assert.equal(position.realized,47n);assert.equal(position.market,null);
 assert.throws(()=>holdings([...rows,trade("third","sell","2000000","200","0","2026-01-03")]),/持倉/);
});
test("net trade amounts preserve exact cash settlement and proportional cost",()=>{
 const stock=financeRow(owner,"instrument",{...common,type:"etf",currency:"TWD",price:""},"stock");
 const trade=(id,type,quantity,amount,date)=>financeRow(owner,"trade",{...common,instrument:"stock",type,quantity,amount,date,account:"bank"},id);
 const rows=[account("bank","bank","TWD","10000000"),stock,
 trade("buy","buy","3000000","10001","2026-01-01"),
 trade("sell","sell","1000000","4000","2026-01-02"),
 trade("div","dividend","0","25","2026-01-03")];
 const [position]=holdings(rows);
 assert.equal(position.cost,6667n);assert.equal(position.realized,666n);assert.equal(position.dividends,25n);
 assert.equal(financeTotals(rows,"2026-01-01","2026-01-31").balances.get("bank"),9994024n);
 const final=[...rows,trade("final","sell","2000000","8000","2026-01-04")];
 assert.equal(holdings(final)[0].cost,0n);
});
test("confirming the same subscription period concurrently leaves one expense and keeps the month anchor",async()=>{
 const db=new IndexedDBAdapter();await db.init();db.setWorkspaceOwner(owner);
 try{
  const repo=db.getLifeRepository();await repo.saveFinance(account("bank","bank","TWD","100000"));
  const record=financeRow(owner,"subscription",{...common,amount:"12900",currency:"TWD",cycle:"month",interval:1,anchorDay:31,next:"2026-01-31",account:"bank",category:"訂閱",state:"active",trial:"",url:"",icon:""},"sub");
  assert.equal(subscriptionNext({...record.payload,next:"2026-02-28"}),"2026-03-31");
  await repo.saveFinance(record);
  const active=financeRows(await repo.readFinance(),"subscription")[0];
  const results=await Promise.allSettled([repo.confirmSubscription(active,"2026-01-31"),repo.confirmSubscription(active,"2026-01-31")]);
  assert.equal(results.filter(result=>result.status==="fulfilled").length,1);
  const rows=await repo.readFinance();
  assert.equal(financeRows(rows,"transaction").length,1);
  assert.equal(financeRows(rows,"subscription")[0].payload.next,"2026-02-28");
  db.setWorkspaceOwner("another-finance-owner");
  assert.deepEqual(await db.getLifeRepository().readFinance(),[]);
 }finally{await db.close();}
});
test("repeat rules retain monthly anchor, handle weekly exceptions and preserve wall clock through DST",()=>{
 const iso=(value)=>Date.parse(value);
 const event={id:"s",title:"行程",category:"",notes:"",all_day:true,starts_at:iso("2024-01-31"),ends_at:iso("2024-01-31"),
 repeat_rule:{frequency:"month",interval:1,count:3,until:"",weekdays:[],zone:"UTC",exceptions:[],overrides:{}}};
 assert.deepEqual(scheduleOccurrences(event,"2024-06-01").map(item=>item.key),["2024-01-31","2024-02-29","2024-03-31"]);
 const weekly={...event,all_day:false,starts_at:iso("2026-03-01T14:00:00Z"),ends_at:iso("2026-03-01T15:00:00Z"),
 repeat_rule:{...event.repeat_rule,frequency:"week",count:4,weekdays:[0],zone:"America/New_York",exceptions:["2026-03-15"]}};
 const result=scheduleOccurrences(weekly,"2026-04-01");
 assert.deepEqual(result.map(item=>item.key),["2026-03-01","2026-03-08","2026-03-22"]);
 assert.deepEqual(result.map(item=>new Date(item.event.starts_at).getUTCHours()),[14,13,13]);
});

test("historical cash flow uses transaction-date rates and excludes future rates",()=>{
 const records=[account("usd","wallet","USD","0"),
   financeRow(owner,"preferences",{currency:"TWD",rates:{USD:"99"},categories:[],rateHistory:[
     {date:"2026-01-15",base:"TWD",currency:"USD",rate:"30"},
     {date:"2026-02-01",base:"TWD",currency:"USD",rate:"35"},
   ]},preferencesId(owner)),
   transaction("january","expense","usd","100"),
   {...transaction("early","expense","usd","100"),payload:{...transaction("early","expense","usd","100").payload,date:"2026-01-01"}},
 ];
 const january=financeTotals(records,"2026-01-01","2026-01-31");
 assert.equal(january.expense,3000n);
 assert.deepEqual(january.missing,["USD"]);
 const february=financeTotals(records,"2026-01-01","2026-02-28");
 assert.equal(february.expense,3000n);
 assert.equal(february.debts,7000n);
});

test("budget thresholds use dated currency conversion and exclude credit card settlement",()=>{
 const {budgetAlerts}=require("../../src/features/life/finance/budgetAlerts.ts");
 const prefs=financeRow(owner,"preferences",{currency:"TWD",rates:{USD:"99"},categories:[],rateHistory:[
  {date:"2026-01-01",base:"TWD",currency:"USD",rate:"30"},
  {date:"2026-02-01",base:"TWD",currency:"USD",rate:"40"},
 ]},preferencesId(owner));
 const budget=financeRow(owner,"budget",{...common,title:"餐飲",month:"2026-01",amount:"100",currency:"USD",category:"餐飲"},"budget");
 const records=[prefs,budget,account("bank","bank","TWD","10000"),account("card","card","TWD","0"),
  transaction("charge","expense","card","2400"),transaction("pay","cardPayment","bank","2400","card","2400")];
 assert.deepEqual(budgetAlerts(records,"2026-01-31"),[{id:"budget",title:"餐飲",percent:80}]);
 assert.deepEqual(budgetAlerts([{...prefs,payload:{...prefs.payload,hiddenSections:["budget"]}},...records.slice(1)],"2026-01-31"),[]);
});

test("budget modes, nested folder spending and historical limits retain monthly semantics",()=>{
 const base={...common,month:"2026-01",category:"",currency:"TWD",amount:"1000",mode:"repeat",folder:"root"};
 assert.equal(budgetMode(base,"2026-02"),"repeat");
 assert.equal(budgetMode({...base,mode:"once"},"2026-02"),"off");
 assert.equal(budgetAt({...base,mode:"off"},"2026-01"),undefined);
 assert.equal(budgetMode({...base,mode:undefined},"2026-01"),"once");
 const edited={...base,month:"2026-03",amount:"2000",mode:"off",history:budgetHistory(base,"2026-03")};
 assert.equal(budgetAt(edited,"2026-02").amount,"1000");
 assert.equal(budgetAt(edited,"2026-03"),undefined);
 const categories=[{id:"a",type:"expense",folder:"root"},{id:"b",type:"expense",folder:"child"},{id:"c",type:"expense"}];
 const folders=[{id:"root"},{id:"child",parent:"root"}];
 assert.equal(budgetSpent(base,{expense:90n,categories:new Map([["a",20n],["b",30n],["c",40n]])},categories,folders),50n);
});

test("scheduled income and a one-time override affect the ledger only on confirmation", async () => {
 const db = new IndexedDBAdapter();
 await db.init();
 const recurringOwner = owner + "-recurring";
 db.setWorkspaceOwner(recurringOwner);
 try {
  const repo = db.getLifeRepository();
  await repo.saveFinance({ ...account("salary-bank", "bank", "TWD", "1000"), workspace_owner_id: recurringOwner });
  const payload = { ...common, type: "income", amount: "500", currency: "TWD", cycle: "month",
   interval: 1, anchorDay: 31, next: "2026-01-31", account: "salary-bank", category: "薪資",
   state: "active", trial: "", url: "", icon: "", until: "2026-03-31" };
  await repo.saveFinance(financeRow(recurringOwner, "subscription", payload, "salary"));
  const series = async () => financeRows(await repo.readFinance(), "subscription")[0];
  await repo.editRecurringFinance(await series(), { ...payload, amount: "700" }, "2026-01-31", "single");
  await repo.skipRecurringFinance(await series(), "2026-02-28");
  assert.equal(financeTotals(await repo.readFinance(), "2026-01-01", "2026-01-31").income, 0n);
  await repo.resolveRecurringFinance(await series(), "2026-01-31");
  const totals = financeTotals(await repo.readFinance(), "2026-01-01", "2026-01-31");
  assert.equal(totals.income, 700n);
  assert.equal(totals.net, 1700n);
  assert.equal((await series()).payload.next, "2026-03-31");
  await repo.resolveRecurringFinance(await series());
  assert.equal((await series()).payload.state, "cancelled");
  assert.equal(financeRows(await repo.readFinance(), "transaction").length, 1);
 } finally {
  await db.close();
 }
});

test("a loan repayment reduces principal and counts only interest as spending", () => {
 const records = [account("cash", "bank", "TWD", "9000"), account("loan", "loan", "TWD", "-5000"),
  { ...transaction("settlement", "repayment", "cash", "1000", "loan", "1000"),
   payload: { ...transaction("settlement", "repayment", "cash", "1000", "loan", "1000").payload, interest: "100", category: "" } }];
 const totals = financeTotals(records, "2026-01-01", "2026-01-31");
 assert.equal(totals.balances.get("cash"), 7900n);
 assert.equal(totals.balances.get("loan"), -4000n);
 assert.equal(totals.net, 3900n);
 assert.equal(totals.expense, 100n);
 assert.equal(totals.categories.get("貸款利息"), 100n);
});

test("category rename preserves legacy references and transfer updates recurring overrides atomically", async () => {
 const { categoryReferences, financeCategories } = require("../../src/features/life/finance/categories.ts");
 const categoryOwner = "finance-category-owner";
 const db = new IndexedDBAdapter();
 await db.init();
 db.setWorkspaceOwner(categoryOwner);
 try {
  const repo = db.getLifeRepository();
  await repo.saveFinance({ ...account("category-bank", "bank", "TWD", "50000"), workspace_owner_id: categoryOwner });
  const prefs = financeRow(categoryOwner, "preferences", { currency: "TWD", rates: {}, categories: ["餐飲", "日用品"] }, preferencesId(categoryOwner));
  await repo.saveFinance(prefs);
  await repo.saveFinance({ ...transaction("category-meal", "expense", "category-bank", "50"), workspace_owner_id: categoryOwner });
  const terms = { ...common, amount: "500", currency: "TWD", account: "category-bank", category: "餐飲" };
  await repo.saveFinance(financeRow(categoryOwner, "subscription", { ...terms, category: "日用品", cycle: "month", interval: 1,
   anchorDay: 15, next: "2026-02-15", state: "active", trial: "", url: "", icon: "", overrides: { "2026-02-15": terms },
  }, "category-series"));

  let records = await repo.readFinance();
  let stored = financeRows(records, "preferences")[0];
  const settings = financeCategories(stored.payload, records).map(item => item.id === "餐飲" ? { ...item, name: "外食" } : item);
  await repo.saveFinanceCategories({ ...stored, payload: { ...stored.payload, categorySettings: settings } }, stored);
  records = await repo.readFinance();
  stored = financeRows(records, "preferences")[0];
  const affected = records.filter(row => categoryReferences(row).includes("餐飲"));
  assert.equal(financeRows(records, "transaction")[0].payload.category, "餐飲");
  assert.equal(financeCategories(stored.payload, records).find(item => item.id === "餐飲").name, "外食");
  await assert.rejects(repo.saveFinanceCategories(stored, stored, { source: "餐飲", affected }), /仍有/);

  await repo.saveFinanceCategories(stored, stored, { source: "餐飲", target: "日用品", affected });
  records = await repo.readFinance();
  assert.equal(financeRows(records, "transaction")[0].payload.category, "日用品");
  assert.equal(financeRows(records, "subscription")[0].payload.overrides["2026-02-15"].category, "日用品");
  assert.equal(financeTotals(records, "2026-01-01", "2026-01-31").categories.get("日用品"), 50n);
 } finally {
  await db.close();
 }
});

test("cumulative settlement allocates across periods and rejects stale concurrent confirmation", async () => {
 const db = new IndexedDBAdapter();
 await db.init();
 const settlementOwner = owner + "-cumulative";
 db.setWorkspaceOwner(settlementOwner);
 try {
  const { settlementPeriods } = require("../../src/features/life/finance/settlement.ts");
  const repo = db.getLifeRepository();
  await repo.saveFinance({ ...account("shared-bank", "bank", "TWD", "1000"), workspace_owner_id: settlementOwner });
  await repo.saveFinance({ ...transaction("shared-bill", "expense", "shared-bank", "900"), workspace_owner_id: settlementOwner });
  const payload = { ...common, type: "income", amount: "100", currency: "TWD", cycle: "month",
   interval: 1, anchorDay: 31, next: "2026-01-31", account: "shared-bank", category: "",
   state: "active", trial: "", url: "", icon: "", originalExpense: "shared-bill", participants: ["甲", "乙"] };
  await repo.saveFinance(financeRow(settlementOwner, "subscription", payload, "family"));
  const row = financeRows(await repo.readFinance(), "subscription")[0];
  await repo.editRecurringFinance(row, { ...payload, amount: "120" }, "2026-01-31", "single");
  const adjusted = financeRows(await repo.readFinance(), "subscription")[0];
  assert.equal(financeTotals(await repo.readFinance(), "2026-01-01", "2026-03-31").net, 100n);
  const dates = ["2026-01-31", "2026-02-28"];
  await repo.saveFinance({ ...account("settlement-wallet", "wallet", "TWD", "0"), workspace_owner_id: settlementOwner });
  await repo.saveFinance({ ...account("settlement-usd", "bank", "USD", "0"), workspace_owner_id: settlementOwner });
  await assert.rejects(repo.settleRecurringFinance(adjusted, "甲", dates, "2026-03-31", 150n, {account:"settlement-usd"}), /幣別相同/);
  const options = {account:"settlement-wallet", notes:"兩期一起支付"};
  const outcomes = await Promise.allSettled([
   repo.settleRecurringFinance(adjusted, "甲", dates, "2026-03-31", 150n, options),
   repo.settleRecurringFinance(adjusted, "甲", dates, "2026-03-31", 150n, options),
  ]);
  assert.equal(outcomes.filter(outcome => outcome.status === "fulfilled").length, 1);
  const records = await repo.readFinance();
  const latest = financeRows(records, "subscription")[0];
  const entry = financeRows(records, "transaction").find(row => row.payload.settlement);
  assert.equal(entry.payload.account, "settlement-wallet");
  assert.equal(entry.payload.notes, options.notes);
  assert.deepEqual(entry.payload.settlement.allocations, [{ date: dates[0], amount: "120" }, { date: dates[1], amount: "30" }]);
  assert.deepEqual(settlementPeriods(latest, records, dates[1], "甲"), [{ date: dates[1], remaining: 70n }]);
  assert.equal(settlementPeriods(latest, records, dates[1], "乙")[0].remaining, 120n);
  const totals = financeTotals(records, "2026-01-01", "2026-03-31");
  assert.equal(totals.income, 0n);
  assert.equal(totals.expense, 750n);
  assert.equal(totals.net, 250n);
  await assert.rejects(repo.settleRecurringFinance(latest, "甲", dates, "2026-03-31", 71n), /未結算金額/);
  await repo.reverseRecurringSettlement(latest, entry);
  const reversed=await repo.readFinance();
  assert.equal(financeRows(reversed,"transaction").some(row=>row.id===entry.id),false);
  assert.equal(financeTotals(reversed,dates[0],dates[1]).balances.get("settlement-wallet"),0n);
  assert.deepEqual(settlementPeriods(latest,reversed,dates[1],"甲"),[{date:dates[0],remaining:120n},{date:dates[1],remaining:100n}]);
  await assert.rejects(repo.reverseRecurringSettlement(latest,entry));

  const restored = financeRows(reversed, "subscription")[0];
  const payments = ["甲","乙"].map(person => ({person, dates, amount: 220n}));
  await assert.rejects(repo.settleRecurringBatch(restored, [payments[0], {...payments[1], amount: 221n}], dates[1]));
  assert.equal(financeRows(await repo.readFinance(), "transaction").filter(row => row.payload.settlement).length, 0);
  await repo.settleRecurringBatch(restored, payments, dates[1]);
  await assert.rejects(repo.settleRecurringBatch(restored, payments, dates[1]));
  const receipts = financeRows(await repo.readFinance(), "transaction").filter(row => row.payload.settlement);
  assert.deepEqual(receipts.map(row => row.payload.settlement.person).sort(), ["乙","甲"].sort());
  for (const receipt of receipts) assert.deepEqual(receipt.payload.settlement.allocations,
    [{date: dates[0], amount: "120"}, {date: dates[1], amount: "100"}]);

 } finally { await db.close(); }
});

test("linked single-period advance distinguishes cash flow, personal share and unpaid returns", () => {
 const {linkedAdvanceSummary}=require("../../src/features/life/finance/ledger.ts");
 const day="2026-01-31";
 const subscription=financeRow(owner,"subscription",{...common,type:"income",amount:"75",currency:"TWD",cycle:"month",
  interval:1,anchorDay:31,next:day,until:day,account:"bank",category:"",state:"active",trial:"",url:"",icon:"",
  originalExpense:"advance",participants:["甲","乙","丙"]},"shared");
 const refund=transaction("refund","income","bank","75");
 refund.payload.source="shared|settlement|refund";
 refund.payload.settlement={person:"甲",originalExpense:"advance",allocations:[{date:day,amount:"75"}]};
 const records=[account("bank","bank","TWD","1000"),transaction("advance","expense","bank","300"),subscription,refund];
 assert.deepEqual(linkedAdvanceSummary(subscription,records,day),{
  paid:300n,netOutflow:225n,personal:75n,received:75n,outstanding:150n,
 });
 const totals=financeTotals(records,day,day);
 assert.equal(totals.income,0n);
 assert.equal(totals.expense,75n);
 assert.equal(totals.advanceOutflow,300n);
 assert.equal(totals.reimbursements,75n);
 assert.equal(totals.balances.get("bank"),775n);
 assert.equal(linkedAdvanceSummary({...subscription,payload:{...subscription.payload,until:undefined}},records,day),null);
});

test("shared splits conserve minor units and use persisted order for tied remainders", () => {
 const {sharedAmounts} = require("../../src/features/life/finance/sharedAmounts.ts");
 assert.deepEqual(sharedAmounts(301n,"equal",[1n,1n,1n,1n]),[76n,75n,75n,75n]);
 assert.deepEqual(sharedAmounts(10n,"ratio",[1n,2n,3n]),[2n,3n,5n]);
 for (const method of ["fixed","custom"]) {
  assert.deepEqual(sharedAmounts(450n,method,[100n,150n,200n]),[100n,150n,200n]);
  assert.throws(() => sharedAmounts(449n,method,[100n,150n,200n]));
 }
});

test("renames, exits and later rejoining retain amounts and allocations by period inside each plan", () => {
 const {memberPeriods}=require("../../src/features/life/finance/settlement.ts");
 const {validateFinance}=require("../../src/features/life/finance/model.ts");
 const base={...common,account:"bank",currency:"JPY",category:"",amount:"100",type:"income",participants:["甲"]};
 const payload={...base,next:"2026-01-01",cycle:"month",anchorDay:1,interval:1,state:"active",trial:"",icon:"",url:"",
  versions:{"2026-02-01":{...base,participants:["乙"],memberAmounts:{"乙":"150"}},
            "2026-03-01":{...base,participants:["甲"],memberAmounts:{"甲":"200"}}}};
 const row=financeRow(owner,"subscription",payload,"local-plan");
 const paid=transaction("receipt","income","bank","30");
 paid.payload.source="local-plan|settlement|receipt"; paid.payload.settlement={person:"甲",allocations:[{date:"2026-01-01",amount:"30"}]};
 const through="2026-03-01";
 assert.deepEqual(memberPeriods(row,[paid],through,"甲").map(p=>p.remaining),[70n,200n]);
 assert.deepEqual(memberPeriods(row,[paid],through,"乙").map(p=>p.remaining),[150n]);
 assert.deepEqual(memberPeriods({...row,id:"other-plan"},[paid],through,"甲").map(p=>p.remaining),[100n,200n]);
 assert.throws(()=>validateFinance({...row,payload:{...payload,participants:["甲"," 甲"]}}));
});

test("dated common bills distinguish original payments, receipts, obligations and personal shares", () => {
 const {planSettlementSummary}=require("../../src/features/life/finance/settlement.ts");
 const base={...common,type:"income",currency:"JPY",category:"",amount:"0",account:"bank",participants:["甲","乙","丙"],
  memberAmounts:{"甲":"75","乙":"75","丙":"75"},split:{method:"equal",total:"300",inputs:["1","1","1","1"]}};
 const plan=financeRow(owner,"subscription",{...base,next:"2026-01-01",cycle:"month",anchorDay:1,interval:1,state:"active",trial:"",icon:"",url:"",
  expenseByPeriod:{"2026-01-01":"dinner","2026-02-01":"lunch"},
  versions:{"2026-02-01":{...base,split:{method:"fixed",total:"400",inputs:["90","100","110","100"]},memberAmounts:{"甲":"100","乙":"110","丙":"100"}}}},"plan");
 const one=transaction("dinner","expense","bank","300"), two=transaction("lunch","expense","bank","400");
 one.payload.date="2026-01-01"; two.payload.date="2026-02-01";
 const receipt=transaction("receipt","income","bank","75");
 receipt.payload.source="plan|settlement|r"; receipt.payload.settlement={person:"甲",originalExpense:"dinner",allocations:[{date:"2026-01-01",amount:"75"}]};
 const rows=[account("bank","bank","JPY","1000"),financeRow(owner,"preferences",{currency:"JPY",rates:{},categories:[]},preferencesId(owner)),plan,one,two,receipt];
 const jan=financeTotals(rows,"2026-01-01","2026-01-31");
 assert.deepEqual([jan.cashOut-jan.cashIn,jan.expense,jan.income,jan.reimbursements],[225n,75n,0n,75n]);
 assert.deepEqual(planSettlementSummary(plan,rows,"2026-01-31"),{outstanding:150n,ownCost:75n,cash:75n,prepaid:0n});
 const feb=financeTotals(rows,"2026-02-01","2026-02-28");
 assert.equal(feb.expense,90n);
 assert.equal(planSettlementSummary(plan,rows,"2026-02-28").outstanding,460n);
 const unlinked={...receipt,payload:{...receipt.payload,settlement:{person:"甲",allocations:receipt.payload.settlement.allocations}}};
 const unverified=financeTotals([rows[0],rows[1],plan,unlinked],"2026-01-01","2026-01-31");
 assert.deepEqual([unverified.income,unverified.advanceOutflow,unverified.reimbursements],[0n,0n,75n]);
});

test("recurring workbench keeps overdue dates separate from future previews and paid history", () => {
 const {dueStatus,scheduledDates,recurringPeriods,estimateRecurring}=require("../../src/features/life/finance/recurringWorkspace.ts");
 const row=financeRow(owner,"subscription",{...common,currency:"TWD",account:"bank",category:"",amount:"4500",
  cycle:"month",interval:1,anchorDay:31,next:"2028-01-31",state:"active",trial:"",url:""},"workbench");
 assert.deepEqual(scheduledDates(row.payload,3),["2028-01-31","2028-02-29","2028-03-31"]);
 assert.deepEqual(scheduledDates({...row.payload,cycle:"week",interval:2},3),["2028-01-31","2028-02-14","2028-02-28"]);
 assert.equal(estimateRecurring(row.payload,"2028-02-01","expense",true),54000n);
 assert.equal(estimateRecurring(row.payload,"2028-02-01","income"),0n);
 assert.equal(dueStatus(row.payload.next,"2028-02-01"),"已逾期");
 assert.equal(recurringPeriods(row,[],"2028-02-01")[0].pending,true);
 const receipt=transaction("receipt","expense","bank","4500");
 receipt.payload.source="workbench|2028-01-31";
 assert.equal(recurringPeriods(row,[receipt],"2028-02-01")[0].pending,false);
 assert.equal(recurringPeriods(row,[receipt],"2028-02-01")[0].paid,4500n);
});

test("retired lifestyle icons are ignored without dropping colors, attachments or unrelated fields", () => {
 const {withoutCustomIcons}=require("../../src/features/life/withoutCustomIcons.ts");
 const prefs={payload:{categorySettings:[{id:"a",icon:"●",color:"#ffffff"}],rates:{}}};
 assert.deepEqual(withoutCustomIcons("life_finance_records",prefs),{payload:{categorySettings:[{id:"a",color:"#ffffff"}],rates:{}}});
 assert.equal(prefs.payload.categorySettings[0].icon,"●");
 assert.deepEqual(withoutCustomIcons("life_schedule_events",{milestone:{icon:"◆",image:"image"}}),{milestone:{image:"image"}});
 assert.deepEqual(withoutCustomIcons("life_lists",{configuration:{icon:"★",cover:"sage"}}),{configuration:{cover:"sage"}});
 assert.deepEqual(withoutCustomIcons("life_health_records",{kind:"privacy",data:{workouts:'[{"name":"運動","icon":"●"}]'}}),
  {kind:"privacy",data:{workouts:'[{"name":"運動"}]'}});
});

test("cancelled recurring periods stay absent and deleting an actual payment restores balance", async()=>{
 const db=new IndexedDBAdapter();
 await db.init();
 const accountOwner="finance-recurring-deletion-test";
 db.setWorkspaceOwner(accountOwner);
 try {
  const repo=db.getLifeRepository();
  await repo.saveFinance({ ...account("deletion-wallet","bank","TWD","100000"),workspace_owner_id:accountOwner });
  await repo.saveFinance(financeRow(accountOwner,"subscription",{
   ...common,amount:"12900",currency:"TWD",cycle:"month",interval:1,anchorDay:31,
   next:"2026-01-31",account:"deletion-wallet",category:"訂閱",state:"active",trial:"",url:"",icon:""
  },"deletion-plan"));
  const current=async()=>financeRows(await db.getLifeRepository().readFinance(),"subscription").find(row=>row.id==="deletion-plan");
  await repo.deleteRecurringPeriod(await current(),"2026-01-31","period");
  const afterSkip=await current();
  assert.deepEqual(afterSkip.payload.skipped,["2026-01-31"]);
  assert.equal(afterSkip.payload.next,"2026-02-28");
  await repo.confirmSubscription(afterSkip,"2026-02-28");
  const paid=await repo.readFinance();
  const posted=financeRows(paid,"transaction").find(row=>row.payload.source==="deletion-plan|2026-02-28");
  assert.ok(posted);
  assert.equal(financeTotals(paid,"2026-01-01","2026-02-28").balances.get("deletion-wallet"),87100n);
  await repo.saveFinance(posted,true);
  const afterDelete=await db.getLifeRepository().readFinance();
  assert.equal(financeRows(afterDelete,"transaction").some(row=>row.id===posted.id),false);
  assert.equal(financeTotals(afterDelete,"2026-01-01","2026-02-28").balances.get("deletion-wallet"),100000n);
  const next=await current();
  assert.equal(next.payload.next,"2026-03-31");
  await repo.deleteRecurringPeriod(next,"2026-03-31","through");
  const cancelled=await current();
  assert.equal(cancelled.payload.state,"cancelled");
  assert.deepEqual(cancelled.payload.skipped,["2026-01-31","2026-03-31"]);
 } finally { await db.close(); }
});

test("member summary separates overdue debt from actual future allocations and reversals",()=>{
 const {memberSettlementSummary,allocateSettlement,settlementPeriods}=require("../../src/features/life/finance/settlement.ts");
 const plan=financeRow(owner,"subscription",{...common,account:"bank",currency:"JPY",category:"",amount:"60",type:"income",participants:["甲"],next:"2026-01-01",cycle:"month",anchorDay:1,interval:1,state:"active",trial:"",icon:"",url:""},"advance-plan");
 const receipt=transaction("advance-receipt","income","bank","90");
 receipt.payload.date="2026-02-01";receipt.payload.source="advance-plan|settlement|r";receipt.payload.settlement={person:"甲",allocations:[{date:"2026-01-01",amount:"60"},{date:"2026-03-01",amount:"30"}]};
 let summary=memberSettlementSummary(plan,[receipt],"2026-02-28","甲");
 assert.equal(summary.outstanding,60n);assert.equal(summary.prepaid,30n);
 summary=memberSettlementSummary(plan,[receipt],"2026-03-01","甲");
 assert.equal(summary.outstanding,90n);assert.equal(summary.prepaid,0n);
 assert.equal(memberSettlementSummary(plan,[],"2026-03-01","甲").outstanding,180n);
 const periods=settlementPeriods(plan,[receipt],"2026-04-01","甲");
 assert.deepEqual(allocateSettlement(periods,periods.map(p=>p.date),100n),[{date:"2026-02-01",amount:"60"},{date:"2026-03-01",amount:"30"},{date:"2026-04-01",amount:"10"}]);
 assert.throws(()=>allocateSettlement(periods,periods.map(p=>p.date),151n));
});

test("shared period expense, payment direction, reversals and both conversions keep distinct totals and one plan",async()=>{
 const db=new IndexedDBAdapter();await db.init();db.setWorkspaceOwner("finance-conversion-test");
 const id="conversion";const owner="finance-conversion-test";
 const bank={...account("conversion-bank","bank","TWD","10000"),workspace_owner_id:owner};
 const personal={...common,title:"影音",amount:"300",currency:"TWD",account:bank.id,category:"訂閱",type:"expense",
   scenario:"subscription",cycle:"month",interval:1,anchorDay:31,next:"2025-01-31",state:"active",trial:"",url:""};
 const settings={mode:"manual",payTotal:true,debitAccount:bank.id,total:"300",selfShare:"75",
   members:[{id:"other",name:"甲",amount:"225"}]};
 const repo=db.getLifeRepository();
 const rows=()=>repo.readFinance();
 const plan=async()=>financeRows(await rows(),"subscription").find(row=>row.id===id);
 const events=async()=>financeRows(await rows(),"shared_event").sort((a,b)=>a.payload.sequence-b.payload.sequence);
 const {decodeSharedEvent,sharedBalances}=require("../../src/features/life/finance/sharedBalance.ts");
 const balances=async()=>sharedBalances((await events()).map(row=>decodeSharedEvent(row.payload.event)));
 try{
  await repo.saveFinance(bank);
  await repo.saveFinance(financeRow(owner,"subscription",personal,id));
  await repo.confirmSubscription(await plan(),"2025-01-31");
  await repo.saveSharedPlan(await plan(),{...(await plan()).payload,scenario:"shared",sharedBalance:settings,sharedSequence:0});
  const cash={...account("conversion-cash","cash","TWD","10000"),workspace_owner_id:owner};
  await repo.saveFinance(cash);
  await repo.confirmSubscription(await plan(),"2025-02-28",{account:cash.id,amount:"320",category:"訂閱"});
  assert.equal((await plan()).payload.sharedBalance.debitAccount,bank.id);
  assert.equal((await plan()).payload.sharedBalance.total,"300");
  assert.equal(financeRows(await rows(),"transaction").find(t=>t.payload.source.includes("|shared|")).payload.account,cash.id);
  await repo.receiveSharedBalance(await plan(),"other",50n,bank.id,"2025-03-01");
  assert.equal((await balances()).outstanding,175n);
  let totals=financeTotals(await rows(),"2025-02-01","2025-03-01");
  assert.deepEqual([totals.expense,totals.income,totals.cashOut,totals.cashIn],[320n,50n,320n,50n]);
  await repo.saveSharedPlan(await plan(),{...personal,next:"2025-03-31"});
  await repo.receiveSharedBalance(await plan(),"other",175n,bank.id,"2025-03-02");
  assert.equal((await balances()).outstanding,0n);
  await repo.confirmSubscription(await plan(),"2025-03-31");
  const out={...settings,payTotal:false,debitAccount:"",payer:"other"};
  await repo.saveSharedPlan(await plan(),{...(await plan()).payload,scenario:"shared",sharedBalance:out});
  await repo.receiveSharedBalance(await plan(),"other",30n,bank.id,"2025-04-01","預付",true);
  await repo.chargeSharedBalance(await plan(),"2025-04-30");
  assert.equal((await balances()).payable,45n);
  assert.equal(financeTotals(await rows(),"2025-04-30","2025-04-30").expense,0n);
  await repo.adjustSharedBalance(await plan(),"other",5n,"2025-05-01",true);
  assert.equal((await balances()).payable,40n);
  await repo.receiveSharedBalance(await plan(),"other",40n,bank.id,"2025-05-01","尾款",true);
  assert.equal((await balances()).payable,0n);
  const payment=(await events()).at(-1);
  await repo.reverseSharedBalance(await plan(),payment.id,"2025-05-02");
  assert.equal((await balances()).payable,40n);
  totals=financeTotals(await rows(),"2025-04-01","2025-05-02");
  assert.deepEqual([totals.expense,totals.income,totals.cashOut,totals.cashIn],[30n,0n,30n,0n]);
  assert.ok(financeRows(await rows(),"transaction").some(t=>t.payload.source.endsWith(payment.id)));
  const posted=financeRows(await rows(),"transaction").find(t=>t.payload.source.includes("|shared|")&&t.payload.account===cash.id);
  const planBefore=await plan(), eventsBefore=await events();
  await repo.saveFinance({...posted,payload:{...posted.payload,title:"修正扣款",amount:"350"}});
  const edited=financeRows(await rows(),"transaction").find(t=>t.id===posted.id);
  assert.equal(edited.payload.amount,"350");
  assert.equal(accountBalances(await rows()).get(cash.id),9650n);
  await repo.saveFinance(edited,true);
  assert.equal(accountBalances(await rows()).get(cash.id),10000n);
  assert.deepEqual(await plan(),planBefore);
  assert.deepEqual(await events(),eventsBefore);
  assert.equal(financeRows(await rows(),"transaction").some(t=>t.id===posted.id),false);

  assert.deepEqual(financeRows(await rows(),"subscription").map(row=>row.id),[id]);
  assert.equal(financeRows(await rows(),"transaction").filter(t=>t.payload.source===id+"|2025-01-31").length,1);
 }finally{await db.close();}
});

test("automatic billing catches up individual and shared months without duplicate periods or manual confirmation",async()=>{
 const db=new IndexedDBAdapter();await db.init();const owner="finance-automatic-test";db.setWorkspaceOwner(owner);
 const repo=db.getLifeRepository();
 const bank={...account("automatic-bank","bank","TWD","10000"),workspace_owner_id:owner};
 const personal={...common,amount:"300",currency:"TWD",account:bank.id,category:"訂閱",type:"expense",scenario:"subscription",
   billingMode:"automatic",cycle:"month",interval:1,anchorDay:31,next:"2025-01-31",state:"active",trial:"",url:"",skipped:["2025-02-28"]};
 try{
  await repo.saveFinance(bank);
  await repo.saveFinance(financeRow(owner,"subscription",personal,"auto-personal"));
  await repo.saveFinance(financeRow(owner,"subscription",{...personal,scenario:"shared",sharedSequence:0,sharedBalance:{
    mode:"automatic",payTotal:false,payer:"me",debitAccount:"",total:"300",selfShare:"100",members:[{id:"me",name:"代墊者",amount:"200"}]
  }},"auto-shared"));
  const find=async(id)=>financeRows(await repo.readFinance(),"subscription").find(row=>row.id===id);
  await assert.rejects(repo.confirmSubscription(await find("auto-personal"),"2025-01-31"),/計費方式/);
  await Promise.all([repo.catchUpSharedBalance("2025-04-30"),repo.catchUpSharedBalance("2025-04-30")]);
  await repo.catchUpSharedBalance("2025-04-30");
  const rows=await repo.readFinance();
  assert.deepEqual(financeRows(rows,"transaction").map(t=>t.payload.date).sort(),["2025-01-31","2025-03-31","2025-04-30"]);
  assert.deepEqual(financeRows(rows,"shared_event").map(t=>t.payload.event.occurrence).sort(),["2025-01-31","2025-03-31","2025-04-30"]);
  for(const row of financeRows(rows,"subscription"))assert.equal(row.payload.next,"2025-05-31");
 }finally{await db.close();}
});

test("target balance creates a signed adjustment and rejects stale concurrent edits",async()=>{
 const db=new IndexedDBAdapter();await db.init();db.setWorkspaceOwner("balance-test");
 try{
  const repo=db.getLifeRepository();
  await repo.saveFinance({...account("adjust-bank","bank","TWD","354800"),workspace_owner_id:"balance-test"});
  const row=financeRows(await repo.readFinance(),"account")[0];
  const adjust=(from,to)=>repo.adjustAccountBalance(row,BigInt(from),BigInt(to));
  await adjust(354800,490000);
  await assert.rejects(adjust(354800,300000),/餘額已變更/);
  await adjust(490000,0);
  await adjust(0,0);
  const records=await repo.readFinance();
  const totals=financeTotals(records,"2000-01-01","2099-12-31");
  assert.equal(totals.balances.get(row.id),0n);
  assert.equal(totals.income,0n);assert.equal(totals.expense,0n);
  assert.deepEqual(financeRows(records,"transaction").map(r=>r.payload.amount).sort(),["-490000","135200"]);
  assert.ok(totals.prefs.categories.includes("調整"));
 }finally{await db.close();}
});

test("wallet deletion ignores deleted plan terms and shared snapshots but protects actual cash",async()=>{
 const db=new IndexedDBAdapter();await db.init();const owner="wallet-reference-regression";db.setWorkspaceOwner(owner);
 const repo=db.getLifeRepository(), rows=()=>repo.readFinance();
 const {walletReferences}=require("../../src/features/life/finance/ledger.ts");
 const wallet={...account("wallet-reference","cash","TWD","10000"),workspace_owner_id:owner}, alternative={...account("wallet-alternative","bank","TWD","10000"),workspace_owner_id:owner};
 const plan=financeRow(owner,"subscription",{...common,scenario:"shared",type:"expense",amount:"0",account:"",currency:"TWD",category:"",
   cycle:"month",interval:1,anchorDay:1,next:"2025-01-01",state:"active",trial:"",url:"",
   sharedBalance:{mode:"manual",payTotal:true,debitAccount:wallet.id,total:"300",selfShare:"100",members:[{id:"m",name:"甲",amount:"200"}]},sharedSequence:0},"wallet-plan");
 try{
   await repo.saveFinance(wallet);await repo.saveFinance(alternative);await repo.saveFinance(plan);
   const get=async(id)=>(await rows()).find(r=>r.id===id);
   assert.deepEqual(walletReferences(await rows(),wallet).blocking.map(r=>r.id),[plan.id]);
   await repo.chargeSharedBalance(await get(plan.id),"2025-01-01");
   const posting=financeRows(await rows(),"transaction")[0], event=financeRows(await rows(),"shared_event")[0];
   await repo.deleteRecurringPlan(await get(plan.id));
   const deleted=await get(plan.id);
   assert.equal(deleted.payload.deleted,true);
   assert.deepEqual(walletReferences(await rows(),wallet).blocking.map(r=>r.id),[posting.id]);
   await assert.rejects(repo.saveFinance(await get(wallet.id),true));
   await assert.rejects(repo.saveFinance({...deleted,payload:{...deleted.payload,deleted:false,state:"active"}}),/已刪除/);
   await repo.saveFinance({...posting,payload:{...posting.payload,account:alternative.id}});
   assert.deepEqual(walletReferences(await rows(),wallet).blocking,[]);
   assert.deepEqual(new Set(walletReferences(await rows(),wallet).history.map(r=>r.id)),new Set([plan.id,event.id]));
   await repo.saveFinance(await get(wallet.id),true);
   assert.equal(await get(wallet.id),undefined);
   assert.deepEqual(await get(plan.id),deleted);
   assert.deepEqual(await get(event.id),event);
   assert.equal((await get(posting.id)).payload.account,alternative.id);
 }finally{await db.close();}
});

test("ordinary expense saves beside a legacy invalid shared debit; affected edits remain protected",async()=>{
 const db=new IndexedDBAdapter();await db.init();const owner="stale-shared-debit-regression";db.setWorkspaceOwner(owner);
 const repo=db.getLifeRepository(), rows=()=>repo.readFinance();
 const {validateFinanceRelations}=require("../../src/features/life/finance/ledger.ts");
 const wallet={...account("stale-valid-wallet","bank","TWD","100000"),workspace_owner_id:owner};
 const plan=financeRow(owner,"subscription",{...common,title:"共同訂閱",scenario:"shared",type:"expense",amount:"0",account:"",currency:"TWD",category:"",
   cycle:"month",interval:1,anchorDay:1,next:"2025-01-01",state:"active",trial:"",url:"",
   sharedBalance:{mode:"manual",payTotal:true,debitAccount:"stale-missing-wallet",total:"300",selfShare:"100",members:[{id:"m",name:"甲",amount:"200"}]},sharedSequence:0},"stale-plan");
 const expense={...transaction("ordinary-expense","expense",wallet.id,"17000"),workspace_owner_id:owner};
 try {
   await repo.saveFinance(wallet);
   // Seed the invalid legacy/cache state without bypassing the actual save under test.
   await db.db.put("life_finance_records",plan);
   assert.throws(()=>validateFinanceRelations([wallet,plan]),/共同分攤扣款帳戶無效：共同訂閱/);
   await repo.saveFinance(expense);
   assert.equal((await rows()).find(r=>r.id===expense.id).payload.amount,"17000");
   const stale=(await rows()).find(r=>r.id===plan.id);
   assert.deepEqual(stale.payload,plan.payload);
   await assert.rejects(repo.saveFinance({...stale,payload:{...stale.payload,title:"仍無效"}}),/共同分攤扣款帳戶無效/);
   await assert.rejects(repo.saveFinance({...account("stale-missing-wallet","bank","USD","0"),workspace_owner_id:owner}),/共同分攤扣款帳戶無效/);
   await assert.rejects(repo.saveFinance({...transaction("bad-expense","expense","stale-missing-wallet","17000"),workspace_owner_id:owner}),/交易引用不存在的帳戶/);
   await repo.saveFinance({...stale,payload:{...stale.payload,sharedBalance:{...stale.payload.sharedBalance,debitAccount:wallet.id}}});
   await assert.rejects(repo.saveFinance((await rows()).find(r=>r.id===wallet.id),true));
   validateFinanceRelations(await rows());
 } finally {await db.close();}
});
