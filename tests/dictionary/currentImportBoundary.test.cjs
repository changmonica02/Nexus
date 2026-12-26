require('../loadStudy.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

test('import source card validates without a database and counts only accepted format records',()=>{
 const {inspectImportSource}=require('../../src/features/dictionary/importSource.ts');
 const doc={format:'nexus-dictionary-exchange',schema_version:3,exported_at:'2026-12-24T00:00:00Z',scope:{kinds:[],query:''},records:[{operation:'delete',entry_id:id(10),version:'a'.repeat(32),review:{marked:false,issue_types:[],note:'',revision:null}}]};
 const v3=inspectImportSource(JSON.stringify(doc));assert.equal(v3.state,'valid');assert.equal(v3.count,1);assert.deepEqual(v3.document,doc);
 assert.equal(inspectImportSource(JSON.stringify({...doc,schema_version:2})).state,'invalid');
 assert.equal(inspectImportSource('{').state,'invalid');
 assert.equal(inspectImportSource('  ').state,'empty');
 assert.equal(inspectImportSource('{}').state,'invalid');
});
