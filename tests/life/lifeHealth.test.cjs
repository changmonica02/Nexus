require("../loadStudy.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeHealth, toItem, shared, validateHealth } = require("../../src/features/life/health/model.ts");
const { bmi, totals, healthEvents } = require("../../src/features/life/health/summary.ts");

const day = "2026-11-26";
const record = (kind, data) => makeHealth(null, kind, { date: day, time: "08:00", ...data });

test("food conversion preserves meal snapshots and treats absent nutrients distinctly", () => {
  const food = record("food", { title: "豆漿", unit: "ml", ml: 250, kcal: 42, sugar: 0 });
  validateHealth(food);
  const item = toItem(food, 2, "份");
  const meal = record("meal", {title:"早點", items:[item]});
  validateHealth(meal);
  food.data.kcal = 55;
  const { nutrients } = totals([meal], day, "2026-11-27");
  assert.deepEqual(nutrients.kcal, {amount:210, missing:0});
  assert.deepEqual(nutrients.sugar, {amount:0, missing:0});
  assert.deepEqual(nutrients.protein, {amount:null, missing:1});
  assert.throws(() => toItem(food, 200, "g"), /換算/);
});

test("health projections opt in and plans never count as completed workouts", () => {
  const size = record("body", {weight:65,height:170});
  const plan = record("plan", {title:"散步",minutes:30,weekdays:"4"});
  const exercise = record("exercise", {title:"散步",minutes:20});
  const rows = [size, plan, exercise];
  const days = [new Date(2026, 10, 26)];
  assert.equal(bmi(rows, day).toFixed(2), "22.49");
  assert.deepEqual(shared(rows,{}),[]);
  assert.deepEqual(shared(rows,{share_body:true}),[size]);
  assert.deepEqual(healthEvents(rows,days,{calendar:true,off_exercise:true}),[]);
  assert.equal(healthEvents(rows,days,{calendar:true}).length,2);
  assert.equal(totals(rows,day,"2026-11-27").minutes,20);
});

test("cycle estimates need three distinct starts and respect completed durations", () => {
  const {cycleSummary}=require("../../src/features/life/health/sensitive.ts");
  const first=record("cycle",{date:"2026-09-01",until:"2026-09-05"});
  const second=record("cycle",{date:"2026-09-29",until:"2026-10-02"});
  assert.equal(cycleSummary([first,second]).next,null);
  const complete=cycleSummary([first,second,record("cycle",{date:"2026-10-27"})]);
  assert.equal(complete.next,"2026-11-24");
  assert.equal(complete.duration,4.5);
});

test("medication stock tracks actual doses, and sensitive calendar events require their own permission", () => {
  const {medicationDue,medicationStock}=require("../../src/features/life/health/sensitive.ts");
  const item=record("medication",{title:"私人名稱",quantity:1,unit:"份",frequency:"interval",interval:2,stock:12});
  const taken=record("dose",{medication:item.id,title:"私人名稱",status:"taken",actual:day+"T08:30",planned:"08:00",quantity:2});
  const skipped=record("dose",{medication:item.id,title:"私人名稱",status:"skipped",quantity:2});
  validateHealth(item);
  validateHealth(taken);
  assert.equal(medicationStock(item,[taken,skipped]),10);
  assert.equal(medicationStock(item,[skipped]),12);
  assert.equal(medicationDue(item,"2026-11-27"),false);
  const days=[new Date(2026,10,26)];
  assert.deepEqual(healthEvents([item,taken],days,{calendar:true}),[]);
  assert.equal(healthEvents([item,taken],days,{calendarMedication:true})[0].title,"服用提醒");
  assert.deepEqual(healthEvents([item,taken],days,{calendarMedication:true,off_medication:true}),[]);
});

test("multiple medication times render distinct privacy-gated occurrences and deduplicate each slot", () => {
  const {medicationStock,doseIsDuplicate}=require("../../src/features/life/health/sensitive.ts");
  const medication=record("medication",{title:"個人項目",quantity:1,unit:"份",frequency:"daily",times:"08:00, 20:00, 08:00",stock:10});
  validateHealth(medication);
  const dose=(id,planned,quantity,updated_at)=>({...record("dose",{medication:medication.id,planned,status:"taken",quantity}),id,updated_at});
  const morning=dose("a","08:00",1,1), morningNew=dose("b","08:00",2,2), evening=dose("c","20:00",1,3);
  const rows=[medication,morning,morningNew,evening];
  assert.equal(medicationStock(medication,rows),7);
  assert.equal(doseIsDuplicate(morning,rows),true);
  assert.equal(doseIsDuplicate(evening,rows),false);
  assert.deepEqual(healthEvents(rows,[new Date(2026,10,26)],{calendarMedication:true}).map(event=>event.occurrence),["08:00","20:00"]);
});

test("reminders have stable per-date identities, priority and reversible visibility",()=>{
  const {ruleOccurrence,previewRule,visibleReminders}=require("../../src/features/life/reminderModel.ts");
  const rule={id:"rule-a",title:"檢查庫存",start:"2026-11-20",interval:3,enabled:true};
  const reminder=ruleOccurrence(rule,day);
  assert.ok(reminder);
  assert.equal(previewRule(rule,"2026-11-27"),"2026-11-29");
  assert.equal(ruleOccurrence(rule,"2026-11-27"),null);
  const urgent={id:"late",day:"2026-11-25",title:"逾期",priority:2,source:"待辦"};
  assert.deepEqual(visibleReminders([reminder,urgent,reminder],{},day,0,"").map(row=>row.id),["late",reminder.id]);
  assert.deepEqual(visibleReminders([reminder],{[reminder.id]:{hiddenUntil:"2026-11-27"}},day,0,""),[]);
});

test("reminder rules honor completion and retain stable identity after editing the task",()=>{
  const {ruleOccurrence,isReminderPreferences,visibleReminders}=require("../../src/features/life/reminderModel.ts");
  const rule={id:"a",title:"整理資料",start:"2026-11-26",interval:1,enabled:true,trigger:"task-completed",task:"t"};
  const date="2026-11-26";
  assert.equal(ruleOccurrence(rule,date,[{id:"t",completed:false,day:date}]),null);
  const row=ruleOccurrence(rule,date,[{id:"t",completed:true,day:date}]);
  const edited=ruleOccurrence(rule,date,[{id:"t",completed:true,day:"2026-11-27"}]);
  assert.equal(row.id,edited.id);
  assert.equal(visibleReminders([row],{[row.id]:{priority:3}},date,0,"")[0].priority,3);
  assert.equal(isReminderPreferences({lead:1,rules:[rule],status:{[row.id]:{priority:3,handled:true}}}),true);
  assert.equal(isReminderPreferences({lead:1,rules:[{...rule,start:"2026-02-30"}],status:{}}),false);
});

test("overdue thresholds and opted-in list date reminders respect source state",()=>{
  const {ruleOccurrence,listDateReminders}=require("../../src/features/life/reminderModel.ts");
  const day="2026-11-27";
  const rule={id:"threshold",title:"補看待辦",start:day,interval:1,enabled:true,trigger:"overdue-count",threshold:1};
  assert.equal(ruleOccurrence(rule,day,[{id:"a",completed:true,due:"2026-11-26",day}]),null);
  assert.equal(ruleOccurrence(rule,day,[{id:"a",due:"2026-11-26",day}]).title,"補看待辦");
  const list={id:"l",deleted_at:null,fields:[{id:"expiry",name:"效期",type:"date",reminder:true},{id:"private",name:"私人日期",type:"date"}]};
  const item={id:"i",list_id:"l",deleted_at:null,title:"食材",values:{expiry:day,private:day}};
  const rows=listDateReminders({life_lists:[list],life_items:[item],life_categories:[]},day,day);
  assert.deepEqual(rows.map(row=>row.title),["食材 · 效期"]);
  assert.deepEqual(listDateReminders({life_lists:[{...list,deleted_at:1}],life_items:[item],life_categories:[]},day,day),[]);
});

test("record and budget rules use stable revision and month receipts",()=>{
 const {ruleOccurrences}=require("../../src/features/life/reminderModel.ts");
 const day="2026-11-27", rule={id:"r",title:"提醒",start:day,interval:1,enabled:true};
 const list={...rule,trigger:"list-updated",listId:"l"};
 const entry={id:"i",listId:"l",revision:1,day};
 assert.notEqual(ruleOccurrences(list,day,[],[entry])[0].id,ruleOccurrences(list,day,[],[{...entry,revision:2}])[0].id);
 assert.deepEqual(ruleOccurrences(list,day,[],[{...entry,listId:"elsewhere"}]),[]);
 const budget={...rule,trigger:"budget-percent",budgetId:"b",threshold:80};
 assert.deepEqual(ruleOccurrences(budget,day,[],[],[{id:"b",percent:79}]),[]);
 assert.equal(ruleOccurrences(budget,day,[],[],[{id:"b",percent:80}])[0].id,
   ruleOccurrences(budget,"2026-11-30",[],[],[{id:"b",percent:95}])[0].id);
});

test("habit automation uses the selected habit and deduplicates a weekly goal from Monday", () => {
  const { ruleOccurrences } = require("../../src/features/life/reminderModel.ts");
  const rule = { id: "rule", trigger: "habit-completed", habitId: "habit", title: "習慣達標",
    start: "2026-11-23", enabled: true, interval: 1 };
  const habit = { id: "habit", cadence: "weekly", started_on: "2026-11-23", goal: 3,
    quantities: { "2026-11-23": 1, "2026-11-24": 2, "2026-11-30": 3 } };
  const occurrences = (day, habits = [habit]) => ruleOccurrences(rule, day, [], [], [], habits);
  assert.deepEqual(occurrences("2026-11-23"), []);
  assert.equal(occurrences("2026-11-24").length, 1);
  assert.equal(occurrences("2026-11-24")[0].id, occurrences("2026-11-29")[0].id);
  assert.notEqual(occurrences("2026-11-29")[0].id, occurrences("2026-11-30")[0].id);
  assert.deepEqual(occurrences("2026-11-24", []), []);
});

test("exercise automation deduplicates edited completions and respects rule dates", () => {
  const { ruleOccurrences } = require("../../src/features/life/reminderModel.ts");
  const rule = { id: "rule", trigger: "exercise-completed", title: "運動已完成",
    start: "2026-11-23", enabled: true, interval: 1 };
  const occurrences = (...rows) => ruleOccurrences(rule, "2026-11-27", [], [], [], [], rows);
  assert.deepEqual(occurrences({ id: "old", day: "2026-11-22" }, { id: "future", day: "2026-11-28" }), []);
  assert.equal(occurrences({ id: "done", day: "2026-11-23" })[0].id,
    occurrences({ id: "done", day: "2026-11-26" })[0].id);
  assert.deepEqual(occurrences(), []);
});

test("numeric list rules use finite numeric values, a scoped field, and a stable revision identity", () => {
  const { ruleOccurrences } = require("../../src/features/life/reminderModel.ts");
  const day = "2026-11-27";
  const rule = { id:"n", title:"門檻", enabled:true, interval:1, start:day, trigger:"list-number", listId:"l", fieldId:"f", numericThreshold:-0.5 };
  const item = { id:"i", listId:"l", revision:1, day, values:{f:-0.5} };
  const run = row => ruleOccurrences(rule,day,[],[row]);
  assert.equal(run(item).length,1);
  assert.notEqual(run(item)[0].id,run({...item,revision:2})[0].id);
  for (const value of [-0.6,"2",null,NaN,Infinity]) assert.deepEqual(run({...item,values:{f:value}}),[]);
  assert.deepEqual(run({...item,listId:"another"}),[]);
});

test("target-day rules preserve leap-day intent across annual anniversaries", () => {
  const { ruleOccurrences } = require("../../src/features/life/reminderModel.ts");
  const rule = { id:"m", title:"倒數", enabled:true, interval:1, start:"2026-01-01", trigger:"target-days",targetId:"target",daysBefore:2 };
  const target = { id:"target", starts_at:Date.parse("2024-02-29"), milestone:{yearly:true,mode:"elapsed"} };
  const run = (day, targets=[target]) => ruleOccurrences(rule,day,[],[],[],[],[],targets);
  assert.equal(run("2026-02-26").length,1);
  assert.equal(run("2028-02-27").length,1);
  assert.notEqual(run("2026-02-26")[0].id,run("2028-02-27")[0].id);
  assert.deepEqual(run("2026-02-27"),[]);
  assert.deepEqual(run("2026-02-26",[]),[]);
});

test("linked health records recalculate task windows without replacing manual executions", () => {
  const { taskHealthProgress } = require("../../src/features/life/health/taskProgress.ts");
  const slot = { day, through: "2026-11-29", status: "pending", amount: 0,
    settings: { goal: { kind: "quantity", unit: "ml", target: 500 } } };
  const first = record("water", { amount: 300, task: "drink" });
  const second = record("water", { date: "2026-11-27", amount: 250, task: "drink" });
  const other = record("water", { amount: 1000, task: "other" });
  const project = (rows, settings = {}, item = slot, today = "2026-11-27") =>
    taskHealthProgress(rows, settings, "drink", item, today);
  assert.equal(project([first, second, other]).status, "complete");
  assert.equal(project([first, second], {}, slot, day).amount, 300);
  assert.equal(project([first, { ...second, data: { ...second.data, amount: 50 } }]).status, "partial");
  assert.equal(project([first]).amount, 300);
  assert.equal(project([first], { off_diet: true }).amount, 0);
  const manual = { ...slot, record: { status: "skipped" }, status: "skipped" };
  assert.equal(project([first, second], {}, manual), manual);
});

test("monthly care uses month-end anchors and preserves past slots across pause and resume", () => {
 const { medicationDue } = require("../../src/features/life/health/sensitive.ts");
 const plan = record("medication",{ date:"2026-01-31",frequency:"monthly",interval:1,
  lifecycle:["2026-03-15:paused","2026-05-01:active","2026-06-01:ended"] });
 assert.equal(medicationDue(plan,"2026-02-28"),true);
 assert.equal(medicationDue(plan,"2026-03-31"),false);
 assert.equal(medicationDue(plan,"2026-05-31"),true);
 assert.equal(medicationDue(plan,"2026-06-30"),false);
});

test("configured monthly goals use actual recorded days for averages and retain unknown measurements", () => {
 const { progress } = require("../../src/features/life/health/summary.ts");
 const goal=record("goal",{date:"2026-11-01",until:"2026-11-30",metric:"water",period:"month",aggregation:"average",
  mode:"increase",baseline:0,target:1000});
 const drinks=[record("water",{date:"2026-11-02",amount:1000}),record("water",{date:"2026-11-03",amount:500})];
 assert.deepEqual(progress(drinks,goal,day),{current:750,ratio:75});
 assert.deepEqual(progress([],goal,day),{current:null,ratio:null});
});

test("linked records project cumulative progress, reversal and separate occurrence identity",()=>{
 const {projectTaskLink}=require("../../src/features/life/taskLink.ts");
 const date="2026-11-28";
 const slot={day:date,through:date,key:"period",status:"pending",amount:0,settings:{
  action:{kind:"water",mode:"form"},goal:{kind:"quantity",target:650,unit:"mL"},
 }};
 const drink=(amount,taskOccurrence="period")=>record("water",{date,amount,task:"drink",taskOccurrence});
 const project=health=>projectTaskLink({health,finance:[]},"drink",slot,date);
 assert.equal(project([drink(350),drink(500,"other")]).status,"partial");
 assert.equal(project([drink(350),drink(300)]).status,"complete");
 assert.equal(project([]).status,"pending");
});

test("same-day measurements sort by measured time and keep custom units on each record", () => {
 const {latestMeasurement,progress}=require("../../src/features/life/health/summary.ts");
 const metric="metric_"+crypto.randomUUID();
 const earlier=record("body",{time:"08:00",[metric]:-2,["unit_"+metric]:"cm"});
 const later=record("body",{time:"20:00",[metric]:50,["unit_"+metric]:"mm"});
 validateHealth(earlier);
 validateHealth(later);
 assert.equal(latestMeasurement([later,earlier],metric,day).id,later.id);
 assert.throws(()=>validateHealth({...later,data:{...later.data,["unit_"+metric]:""}}),/身體數據/);
 const goal=record("goal",{title:"自訂指標",metric,metricUnit:"cm",mode:"maximum",target:0,baseline:0,until:day});
 validateHealth(goal);
 assert.deepEqual(progress([later,earlier],goal,day),{current:-2,ratio:100});
});

test("physiology ranges can overlap and only period records contribute to cycle estimates", () => {
 const {cycleSummary}=require("../../src/features/life/health/sensitive.ts");
 const {physiologyEnd}=require("../../src/features/life/health/catalog.ts");
 const legacy=record("cycle",{until:day});
 const ongoing=record("cycle",{physiologyId:"mania",recordMode:"ongoing"});
 const custom=record("cycle",{physiologyId:"custom",recordMode:"range",until:"2026-11-28"});
 for(const row of [legacy,ongoing,custom])validateHealth(row);
 assert.equal(physiologyEnd(ongoing,"2026-11-27"),"2026-11-27");
 assert.deepEqual(cycleSummary([legacy,ongoing,custom]).records,[legacy]);
 assert.deepEqual(shared([legacy,ongoing,custom],{share_cycle:true}),[legacy]);
 assert.deepEqual(healthEvents([ongoing,custom],[new Date(2026,10,26)],{calendarCycle:true}),[]);
 assert.throws(()=>validateHealth({...custom,data:{...custom.data,until:"2026-11-01"}}),/生理/);
});

test("manual activity, workout sets and overnight sleep aggregate independently", () => {
 const activity=record("activity",{steps:0,distance:4,kcal:250});
 const exercise=record("exercise",{title:"重量訓練",minutes:20,distance:2,training:[{movement:"深蹲",weight:20,reps:5}]});
 const sleep=record("sleep",{start:"2026-11-25T23:00",end:"2026-11-26T07:00",startAt:Date.parse("2026-11-25T23:00+08:00"),endAt:Date.parse("2026-11-26T07:00+09:00"),awakeMinutes:30});
 for(const row of [activity,exercise,sleep])validateHealth(row);
 const result=totals([activity,exercise,sleep],day,"2026-11-27");
 assert.deepEqual([result.steps,result.activityDistance,result.distance,result.minutes,result.trainingVolume,result.sleep,result.sleepQuality],[0,4,2,20,100,6.5,null]);
 assert.throws(()=>validateHealth({...exercise,data:{...exercise.data,minutes:undefined}}),/時長/);
});

test("food basis and meal snapshot identity survive later food edits", () => {
 const food=record("food",{title:"優格",brand:"品牌",basis:150,unit:"g",kcal:120});
 validateHealth(food);
 const item=toItem(food,75,"g");
 assert.equal(item.foodId,food.id);
 assert.equal(item.brand,"品牌");
 assert.equal(item.values.kcal,60);
 food.data.kcal=90;
 assert.equal(item.values.kcal,60);
});
