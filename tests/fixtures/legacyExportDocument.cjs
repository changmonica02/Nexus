const assert = require("node:assert/strict");
async function legacyExportDocument(job) {
  const scope = job.scope;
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
    const detail = record.snapshot?.detail;
    if (!detail) return cleanIpaRecord(currentMorphemeFields(record));
    const {inflections, ...current} = detail;
    assert.ok(!inflections?.length, "legacy fixture must not export retired inflections");
    const complete = detail.entry.kind === "word" ? {...current, derivations:current.derivations??[], public_notes:current.public_notes??[]} : current;
    return cleanIpaRecord(currentMorphemeFields({...record,snapshot:{...record.snapshot,detail:complete}}));
  });
  return {format:"nexus-dictionary-exchange",schema_version:2,exported_at:job.exported_at,scope,records};
}

module.exports={legacyExportDocument};
