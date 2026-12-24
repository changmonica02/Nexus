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
  loadImportSession,
  persistImportSession,
} = require("../../src/features/dictionary/importSessionStore.ts");
const { openDB, deleteDB } = require("idb");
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
