import test from 'node:test';
import assert from 'node:assert/strict';
import {selectFastTests} from './select-fast-tests.mjs';
test('dictionary edit stays within dictionary and tests atomic example writes',()=>{
 const plan=selectFastTests(['src/features/dictionary/DictionarySenseEditor.tsx']);
 assert.deepEqual(plan.groups,['dictionary']);
 assert.ok(plan.node.includes('tests/dictionary/dictionaryExamplesAtomicDraft.test.cjs'));
});
test('speech edits include browser and unit regression',()=>{
 const plan=selectFastTests(['src/features/study/StudySpeechPlayer.tsx']);
 assert.ok(plan.browser.includes('tests/study/studySpeech.browser.test.cjs'));
 assert.ok(plan.node.includes('tests/study/studySpeech.test.cjs'));
});
test('shared infrastructure and unknown paths expand conservatively',()=>{
 for(const file of ['src/infrastructure/storage/IndexedDBAdapter.ts','supabase/migrations/new.sql','src/lib/i18n.ts','unknown/feature.ts']){
  const plan=selectFastTests([file]);
  assert.equal(plan.expanded,true,file);
  assert.equal(plan.groups.length,7,file);
 }
});
test('explicit test changes are included once',()=>{
 const plan=selectFastTests(['tests/study/studyIntervals.test.cjs','tests/study/studyIntervals.test.cjs','docs/SPEC.md']);
 assert.equal(plan.node.filter(x=>x==='tests/study/studyIntervals.test.cjs').length,1);
 assert.deepEqual(plan.groups,['study']);
});
test('documentation-only changes select no test groups',()=>{
 const plan=selectFastTests(['docs/SPEC.md']);
 assert.deepEqual(plan.groups,[]);
});
test('empty changed-file input is an error',()=>{
 assert.throws(()=>selectFastTests([]),/No changed/);
 assert.throws(()=>selectFastTests(['']),/Invalid path/);
});

test('Life calendar, migration, batch and task tests stay in Life and execute when changed',()=>{
 const files=[
  'tests/life/calendarRefinement.test.cjs',
  'tests/life/lifeUpgrade.test.cjs',
  'tests/life/listBatchFields.test.cjs',
  'tests/life/taskPlan.test.cjs'
 ];
 for(const file of files){
  const plan=selectFastTests([file,file]);
  assert.deepEqual(plan.groups,['life'],file);
  assert.equal(plan.expanded,false,file);
  assert.equal(plan.node.filter(p=>p===file).length,1,file);
 }
});

test('known CI routing files rely on unconditional tooling checks, not product smoke groups',()=>{
 const plan=selectFastTests(['.github/workflows/ci-fast.yml','.github/workflows/ci-full.yml','tests/tools/select-fast-tests.mjs','tests/tools/select-fast-tests.test.mjs']);
 assert.deepEqual(plan.groups,[]);assert.equal(plan.expanded,false);assert.deepEqual(plan.browser,[]);
});
test('deployment settings select workspace checks and mixed changes keep safety expansion',()=>{
 assert.deepEqual(selectFastTests(['vercel.json']).groups,['workspace']);
 const plan=selectFastTests(['.github/workflows/ci-fast.yml','supabase/migrations/new.sql']);
 assert.equal(plan.expanded,true);assert.equal(plan.groups.length,7);
});

test('score edits and moved score tests select only the score group',()=>{
 for(const file of ['src/features/score/score.ts','tests/score/score.test.cjs']){
  const plan=selectFastTests([file]);
  assert.deepEqual(plan.groups,['score']);
  assert.deepEqual(plan.node,['tests/score/score.test.cjs']);
  assert.deepEqual(plan.browser,[]);
 }
});
