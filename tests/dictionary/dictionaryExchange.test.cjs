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
test(
  "bounded batch delegates per-item validation: invalid FK/POS rolls back every bad item and audit; valid item has one receipt",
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
