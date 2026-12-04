const test=require("node:test");
const assert=require("node:assert/strict");
const {readdirSync,readFileSync}=require("node:fs");
const {PGlite}=require("@electric-sql/pglite");

test("icon migration can rerun and only strips verified defaults, including legacy writes", async()=>{
 const db=new PGlite();
 try {
  await db.exec(`
   create table life_finance_records (kind text, payload jsonb, revision int);
   create table life_schedule_events (
     all_day boolean, starts_at bigint, ends_at bigint, milestone jsonb, revision int,
     constraint life_schedule_events_check1 check (milestone is null or milestone ? 'icon')
   );
   insert into life_finance_records values
    ('account','{"icon":"","color":"green"}',7),
    ('preferences','{"categorySettings":[{"icon":"●","id":"one"},{"icon":"★","id":"two"}]}',2);
   insert into life_schedule_events values
    (true,0,0,'{"icon":"◆","mode":"remaining","yearly":false,"style":"green","image":null}',3);
  `);
  const dir="supabase/migrations";
  const file=readdirSync(dir).find(name=>name.endsWith("_life_retire_custom_icons.sql"));
  const migration=readFileSync(dir+"/"+file,"utf8");
  await db.exec(migration);
  await db.exec(migration);
  assert.deepEqual((await db.query("select payload,revision from life_finance_records order by kind")).rows,[
   {payload:{color:"green"},revision:7},
   {payload:{categorySettings:[{id:"one"},{id:"two",icon:"★"}]},revision:2},
  ]);
  assert.deepEqual((await db.query("select milestone,revision from life_schedule_events")).rows,[
   {milestone:{mode:"remaining",yearly:false,style:"green",image:null},revision:3},
  ]);
  await db.exec(`update life_schedule_events set milestone=milestone || '{"icon":"◆"}';`);
  assert.equal((await db.query("select milestone ? 'icon' as icon from life_schedule_events")).rows[0].icon,false);
 } finally {await db.close();}
});
