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
  buildImportSession,
} = require("../../src/features/dictionary/importReview.ts");
const {
  persistentPreview,
  importSafety,
  stagePersistentSession,
  partialImportPlan,
  applyPersistentRecords,
} = require("../../src/features/dictionary/persistentImport.ts");
const {
  previewExport,
  createExportJob,
  continueExport,
} = require("../../src/features/dictionary/exchangeExport.ts");
test('proposal identity ignores unordered child rows and omitted empty Word-only sections, but retains segment order',()=>{
  const {proposalKey}=require('../../src/features/dictionary/persistentImport.ts');
  const d=draft(810);
  d.senses.push({id:id(813),part_of_speech:'noun',gloss_zh_tw:'第二義'});
  const item={draft:d};
  const equivalent=structuredClone(d);
  equivalent.senses.reverse();
  equivalent.derivations=[];
  equivalent.public_notes=[];
  assert.equal(proposalKey(item),proposalKey({draft:equivalent}));
  const changed=structuredClone(equivalent);
  changed.senses[0].gloss_zh_tw='不同義項';
  assert.notEqual(proposalKey(item),proposalKey({draft:changed}));
  const withSegments={...equivalent,word_segments:[{id:id(817),text:'a',hint:'',relation_id:null},{id:id(818),text:'b',hint:'',relation_id:null}]};
  const reversedSegments={...withSegments,word_segments:[...withSegments.word_segments].reverse()};
  assert.notEqual(proposalKey({draft:withSegments}),proposalKey({draft:reversedSegments}));
});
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
const preview = async (c, d) =>
  persistentPreview(
    await buildImportSession(c, owner, "json", [d], [], crypto.randomUUID(), {
      exchange: true,
    }),
  );
async function staged(c, d) {
  const session = await preview(c, d);
  return (await stagePersistentSession(c, session, "transfer-test.json"))[0];
}
const exportPage = (c, pending = false, kinds = ["word", "prefix", "root"]) =>
  c
    .rpc("export_dictionary_exchange_page", {
      kind_filters: kinds,
      status_filters: [],
      query_text: "",
      after_id: null,
      expected_scope: null,
      pending_only: pending,
      preview_only: false,
    })
    .then((r) => {
      assert.ifError(r.error);
      return r.data;
    });
test("safe additions, actual modification, identity/version conflicts and mixed entries retain distinct classifications", async () => {
  const pg = await database(),
    c = client(pg);
  try {
    const d = draft(500);
    await save(pg, d);
    const changed = structuredClone(d);
    changed.senses[0].gloss_zh_tw = "修改既有";
    assert.equal(importSafety((await preview(c, changed)).items[0]), "review");
    const added = structuredClone(d);
    added.senses.push({
      id: id(503),
      part_of_speech: "noun",
      gloss_zh_tw: "獨立名詞",
    });
    assert.equal(importSafety((await preview(c, added)).items[0]), "safe");
    added.senses[0].gloss_zh_tw = "有爭議";
    assert.equal(importSafety((await preview(c, added)).items[0]), "review");
    const illegal = structuredClone(d);
    illegal.entry_id = id(550);
    assert.equal(importSafety((await preview(c, illegal)).items[0]), "invalid");
  } finally {
    await pg.close();
  }
});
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
    const {dictionaryJobDatabase}=require("../../src/features/dictionary/importSessionStore.ts");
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

test("migration DDL failure rolls back and grants remain least privilege", async () => {
  const fs = require("node:fs"),
    base = require("../fixtures/retirementDatabase.cjs"),
    pg = await base.database();
  try {
    for (const name of ["official", "ipa", "page"])
      await base.migrate(pg, name);
    const count = await sql(
      pg,
      "select count(*)::integer v from dictionary_entries",
    );
    const migration = fs.readFileSync(
      "supabase/migrations/20261106032651_dictionary_exchange_safe_replacement.sql",
      "utf8",
    );
    await pg.exec("reset role");
    await assert.rejects(
      pg.exec(
        migration.replace(
          /commit;\s*$/,
          "select public.forced_transfer_migration_failure();commit;",
        ),
      ),
    );
    await pg.exec("rollback");
    assert.equal(
      await sql(
        pg,
        "select to_regprocedure('public.dictionary_exchange_transfer_capabilities()')::text v",
      ),
      null,
    );
    await pg.exec(migration);
    assert.equal(
      await sql(pg, "select count(*)::integer v from dictionary_entries"),
      count,
    );
    for (const signature of [
      "dictionary_transfer_reviews(text)",
      "dictionary_assert_safe_transfer(jsonb,jsonb)",
      "dictionary_transfer_covers(jsonb,jsonb,jsonb)",
    ]) {
      assert.equal(
        await sql(
          pg,
          "select has_function_privilege('authenticated',$1,'EXECUTE') v",
          [signature],
        ),
        false,
      );
      assert.equal(
        await sql(
          pg,
          "select has_function_privilege('service_role',$1,'EXECUTE') v",
          [signature],
        ),
        false,
      );
    }
    assert.equal(
      await sql(
        pg,
        "select has_function_privilege('anon','public.apply_dictionary_safe_import_reviews(jsonb)','EXECUTE') v",
      ),
      false,
    );
  } finally {
    await pg.close();
  }
});
