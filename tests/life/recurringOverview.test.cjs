require("../loadStudy.cjs");
const test=require("node:test"),assert=require("node:assert/strict");
const {recurringOverviewGroup}=require("../../src/features/life/finance/recurringWorkspace.ts");
test("recurring overview assigns a single section, keeping shared and paused plans together",()=>{
 const today="2026-12-15",p={state:"active",next:today,scenario:"expense"};
 assert.equal(recurringOverviewGroup({...p,next:"2026-12-14"},today),"已逾期");
 assert.equal(recurringOverviewGroup(p,today),"今日到期");
 assert.equal(recurringOverviewGroup({...p,next:"2026-12-22"},today),"即將到期");
 assert.equal(recurringOverviewGroup({...p,next:"2026-12-23"},today),"尚未到期");
 assert.equal(recurringOverviewGroup({...p,scenario:"shared",next:"2026-12-14"},today),"共同分攤");
 assert.equal(recurringOverviewGroup({...p,scenario:"shared",state:"paused"},today),"已暫停");
 assert.equal(recurringOverviewGroup({...p,state:"cancelled"},today),"已結束");
});
