require("../loadStudy.cjs");
require("fake-indexeddb/auto");
const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  database: historicalDatabase,
  client,
  owner,
  id,
  sql,
  draft,
} = require("../fixtures/dictionaryTransferDatabase.cjs");
const {
  mapDictionaryDraft,
} = require("../../src/features/dictionary/draftPipeline.ts");
const {
  previewExport,
  createExportJob,
  continueExport,
} = require("../../src/features/dictionary/exchangeExport.ts");
// This suite verifies the current transfer contract, not the historical DDL.
async function database(){
 const pg=await historicalDatabase();
 try{
  await pg.exec("reset role");
  await pg.exec(require("node:fs").readFileSync("supabase/migrations/20261125160000_dictionary_relation_hints_retired.sql","utf8"));
  await pg.exec("set role authenticated");
  return pg;
 }catch(error){await pg.close();throw error;}
}
const save = (pg, d) =>
  sql(pg, "select apply_dictionary_drafts($1,false,true) v", [
    JSON.stringify([mapDictionaryDraft(d)]),
  ]);
test("101 entries: bounded pages, type combinations, empty pending, interruption/resume and owner-separated cached downloads", async () => {
  const pg = await database(),
    c = client(pg);
  try {
    await pg.exec(
      "insert into dictionary_entries(id,kind,headword) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,case when n%3=0 then 'prefix' when n%3=1 then 'root' else 'word' end,'bulk-'||n from generate_series(2000,2100)n;",
    );
    const scope = {
        kinds: ["word", "prefix", "root"],
        statuses: [],
        query: "",
        pending_only: false,
      },
      previewed = await previewExport(c, scope);
    assert.equal(previewed.total, 101);
    const abort = new AbortController();
    let pages = 0;
    const stopped = await continueExport(
      c,
      await createExportJob(owner, scope, previewed),
      () => {
        pages++;
        abort.abort();
      },
      abort.signal,
    );
    assert.equal(stopped.processed, 100);
    assert.equal(stopped.complete, false);
    const finished = await continueExport(c, stopped, () => pages++);
    assert.equal(pages, 2);
    assert.equal(finished.processed, 101);
    assert.equal(finished.complete, true);
    const {dictionaryJobDatabase}=require("../../src/features/dictionary/dictionaryJobStore.ts");
    const db=await dictionaryJobDatabase();
    try { const records=(await db.getAllFromIndex("export_pages","job",JSON.stringify([owner,finished.id]))).flatMap(p=>p.records); assert.equal(records.length,101); assert.equal(new Set(records.map(r=>r.entry_id??r.snapshot.detail.entry.id)).size,101); } finally { db.close(); }
    assert.equal(
      (await previewExport(c, { ...scope, kinds: ["root", "prefix"] })).total,
      67,
    );
    assert.equal(
      (await previewExport(c, { ...scope, pending_only: true })).total,
      0,
    );
    await assert.rejects(previewExport(c, { ...scope, kinds: [] }), /Select/);
    const other = await createExportJob(id(900001), scope);
    assert.equal(other.processed, 0);
    assert.notEqual(other.id, finished.id);
  } finally {
    await pg.close();
  }
});

