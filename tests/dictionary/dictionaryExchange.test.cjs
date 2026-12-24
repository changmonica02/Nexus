require("../loadStudy.cjs");
require("fake-indexeddb/auto");
const test = require("node:test"),
  assert = require("node:assert/strict");
const { exchangeCategory } = require("../helpers/dictionaryExchangeCategory.cjs");
const {
  database,
  id,
  owner,
  sql,
  client,
  draft,
} = require("../fixtures/morphemeRetirementDatabase.cjs");
const {
  mapDictionaryDraft,
} = require("../../src/features/dictionary/draftPipeline.ts");
const {
  previewExchange,
  draftFromExchange,
} = require("../../src/features/dictionary/dictionaryExchange.ts");
const { applyLegacyImport } = require("../fixtures/legacyDictionaryImport.cjs");
const {
  createExportJob,
  continueExport,
} = require("../../src/features/dictionary/exchangeExport.ts");
const {
  loadImportSession,
  persistImportSession,
} = require("../../src/features/dictionary/importSessionStore.ts");
const { openDB, deleteDB } = require("idb");
// Historical SQL fixture only: retain V2 review provenance for compatibility tests.
// The production exportDocument remains strictly V3.
async function exportLegacyDocument(c, scope = { kinds: [], statuses: [], query: "" }) {
  const job = await continueExport(c, await createExportJob(owner, scope), () => {});
  const { dictionaryJobDatabase } = require("../../src/features/dictionary/importSessionStore.ts");
  const db = await dictionaryJobDatabase();
  let records;
  try {
    records = (await db.getAllFromIndex("export_pages", "job", JSON.stringify([job.owner_id, job.id])))
      .sort((a,b) => a.page-b.page).flatMap(p => p.records);
  } finally { db.close(); }
  assert.equal(job.complete, true);
  assert.equal(records.length, job.total);
  assert.equal(new Set(records.map(r => r.entry_id ?? r.snapshot.detail.entry.id)).size, records.length);
  const {cleanIpaRecord} = require("../../src/features/dictionary/retiredPronunciation.ts");
  const {currentMorphemeFields,scrubMorphemeSources} = require("../../src/features/dictionary/retiredMorphemeFields.ts");
  records = records.map(raw => {
    const record = scrubMorphemeSources(raw);
    const detail = record.snapshot.detail;
    const {inflections, ...current} = detail;
    assert.ok(!inflections?.length, "legacy fixture must not export retired inflections");
    const complete = detail.entry.kind === "word" ? {...current, derivations:current.derivations??[], public_notes:current.public_notes??[]} : current;
    return cleanIpaRecord(currentMorphemeFields({...record,snapshot:{...record.snapshot,detail:complete}}));
  });
  return {format:"nexus-dictionary-exchange",schema_version:2,exported_at:job.exported_at,scope,records};
}
const exportAll = exportLegacyDocument;
const save = (pg, d) =>
  sql(pg, "select apply_dictionary_drafts($1,false,true) v", [
    JSON.stringify([mapDictionaryDraft(d)]),
  ]);
test(
  "v1 IndexedDB upgrade preserves all pending operations; item checkpoints retain owner boundaries and stop/reopen",
  { timeout: 30000 },
  async () => {
    await deleteDB("nexus-dictionary-import-review");
    const old = await openDB("nexus-dictionary-import-review", 1, {
      upgrade(db) {
        db.createObjectStore("sessions", { keyPath: "owner_id" });
      },
    });
    const items = Array.from({ length: 60 }, (_, i) => ({
      id: id(100 + i),
      draft: draft(1000 + i * 10),
      bucket: "safe",
      safeAction: "new",
      issues: [],
      status: "pending",
      operation: { operation_id: id(300 + i) },
    }));
    const s = {
      owner_id: owner,
      id: id(400),
      source_type: "json",
      preview_at: new Date().toISOString(),
      items,
    };
    await old.put("sessions", s);
    old.close();
    const saved = await loadImportSession(owner);
    assert.equal(saved.items.length, 60);
    saved.items[0].status = "applied";
    await persistImportSession(saved, [saved.items[0]]);
    assert.equal((await loadImportSession(owner)).items.length, 60);
    assert.equal(
      (await loadImportSession(owner)).items[59].operation.operation_id,
      items[59].operation.operation_id,
    );
    assert.equal(await loadImportSession(id(900001)), null);
  },
);
test(
  "bounded batch delegates per-item validation: invalid FK/POS rolls back every bad item and audit; valid item has one receipt; stale recheck preserves Review guard",
  { timeout: 60000 },
  async () => {
    const pg = await database();
    try {
      const c = client(pg),
        drafts = [draft(100), draft(200)];
      const inspected = await c.rpc("inspect_dictionary_exchange", {
        drafts: drafts.map(mapDictionaryDraft),
      });
      assert.equal(inspected.error, null);
      const ops = drafts.map((d, i) => {
        const { exchange, ...context } = inspected.data[i];
        return {
          owner_id: owner,
          session_id: id(8000),
          operation_id: id(8001 + i),
          source_type: "json",
          preview_at: new Date().toISOString(),
          observed: mapDictionaryDraft(d),
          candidate: mapDictionaryDraft(d),
          expected_context: context,
          effect: "write",
          exchange_version: exchange.version,
        };
      });
      ops[1].candidate.inflections = [
        {
          id: id(202),
          entry_id: id(200),
          sense_id: id(9999),
          form_kind: "past",
          form: "bad",
          sort_order: 0,
        },
      ];
      const r = await c.rpc("apply_dictionary_import_batch", {
        operations: ops,
      });
      assert.deepEqual(
        r.data.map((x) => x.status),
        ["applied", "failed"],
      );
      assert.equal(
        await sql(pg, "select count(*)::int v from dictionary_entries"),
        1,
      );
      assert.equal(
        await sql(pg, "select count(*)::int v from dictionary_senses"),
        1,
      );
      assert.equal(
        await sql(pg, "select count(*)::int v from dictionary_inflections"),
        0,
      );
      assert.equal(
        await sql(
          pg,
          "select count(*)::int v from dictionary_import_operations",
        ),
        1,
      );
      await c.rpc("apply_dictionary_import_batch", { operations: ops });
      assert.equal(
        await sql(
          pg,
          "select count(*)::int v from dictionary_import_operations",
        ),
        1,
      );
      const doc = await exportAll(c);
      doc.records[0].snapshot.detail.entry.headword = "proposed";
      let s = await previewExchange(c, owner, doc);
      for(const item of s.items)for(const issue of item.issues)issue.selectedAction=issue.allowedActions.includes("review")?"review":issue.allowedActions.includes("incoming")?"incoming":issue.allowedActions.includes("keep")?"keep":null;
      assert.equal(s.items.length, 1);
      assert.ok(s.items[0].context, JSON.stringify(s.items[0].issues));
      const { resolveImportItem } = require("../../src/features/dictionary/importReview.ts");
      const resolved = resolveImportItem(s.items[0]);
      assert.ok(resolved, JSON.stringify(s.items[0].issues));
      assert.equal(resolved.effect, "write");
      await pg.query(
        "update dictionary_senses set gloss_zh_tw='newer' where entry_id=$1",
        [id(100)],
      );
      s = await applyLegacyImport(c, s, true, async () => {}, {
        batched: true,
      });
      assert.equal(s.items[0].status, "stale");
      const {
        recheckExchangeItem,
      } = require("../../src/features/dictionary/dictionaryExchange.ts");
      const rechecked = await recheckExchangeItem(c, s.items[0]);
      assert.ok(
        rechecked.issues.some(
          (i) => i.type === "rebase_confirmation" && i.selectedAction === null,
        ),
      );
      assert.equal(
        rechecked.exchange_version,
        (
          await c.rpc("inspect_dictionary_exchange", {
            drafts: [mapDictionaryDraft(drafts[0])],
          })
        ).data[0].exchange.version,
      );
    } finally {
      await pg.close();
    }
  },
);


test("V3 parser validates explicit deletion and rejects retired formats", () => {
  const {parseVersionedExchange, parseExchangeV3} = require("../../src/features/dictionary/dictionaryExchange.ts");
  const base = {format:"nexus-dictionary-exchange", schema_version:3,
    exported_at:"2026-12-23T00:00:00Z",scope:{kinds:["root"],query:""},records:[]};
  const deletion = {operation:"delete",entry_id:id(10),version:"a".repeat(32)};
  const raw = records => JSON.stringify({...base,records});
  assert.deepEqual(parseVersionedExchange(raw([deletion])).records,[deletion]);
  assert.throws(()=>parseExchangeV3(raw([deletion,deletion])),/duplicate/);
  assert.throws(()=>parseExchangeV3(raw([{...deletion,version:null}])),/version/);
  assert.throws(()=>parseExchangeV3(raw([{...deletion,snapshot:{}}])),/unsupported field/);
  assert.throws(()=>parseExchangeV3(raw([{...deletion,operation:"merge"}])),/operation/);
  const v2 = {...base,schema_version:2,scope:{...base.scope,statuses:[]}};
  assert.throws(()=>parseVersionedExchange(JSON.stringify({...v2,schema_version:1})),/schema version/);
  assert.throws(()=>parseVersionedExchange(JSON.stringify(v2)),/schema version/);
  assert.throws(()=>parseExchangeV3(JSON.stringify({...base,scope:{...base.scope,statuses:[]}})),/unsupported field statuses/);
});
