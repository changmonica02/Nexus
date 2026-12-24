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
  assert.equal(plan.groups.length,6,file);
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
 assert.equal(plan.expanded,true);assert.equal(plan.groups.length,6);
});

test('retired editor changes select workspace cleanup coverage',()=>{
 for(const file of ['src/features/score/score.ts','tests/workspace/retiredEditors.test.cjs']){
  const plan=selectFastTests([file]);
  assert.deepEqual(plan.groups,['workspace']);
  assert.ok(plan.node.includes('tests/workspace/retiredEditors.test.cjs'));
 }
});

import {workflowNodeCommands,workflowTestPaths,coverage} from './run-full-extras.mjs';
test('full coverage recognizes YAML list run, named run and literal script commands',()=>{
 const workflow=[
  '      - run: node --test tests/tools/one.test.mjs',
  '      - name: node tests/tools/ignored-name.test.mjs',
  '        run: node tests/study/two.test.cjs',
  '      - run: |',
  '          ENGINE=webkit node tests/study/three.browser.test.cjs',
  '          node --test tests/study/four.test.cjs # tests/ignored.test.cjs',
  '          # node tests/ignored-comment.test.cjs',
  '          echo node tests/ignored-echo.test.cjs',
  '      - name: next step',
  '        env:',
  '          VALUE: node tests/ignored-env.test.cjs',
  '        run: npm run build'
 ].join('\n');
 assert.deepEqual([...workflowTestPaths(workflowNodeCommands(workflow))],[
  'tests/tools/one.test.mjs','tests/study/two.test.cjs',
  'tests/study/three.browser.test.cjs','tests/study/four.test.cjs'
 ]);
});
test('actual full workflow covers every inventory test or explicit performance deferral',()=>{
 const c=coverage();
 assert.equal(c.explicit.length+c.extra.length+c.deferred.length,c.all.length);
 assert.ok(c.explicit.includes('tests/note/lessonDocument.test.cjs'));
 assert.ok(c.extra.includes('tests/life/lifeUpgrade.test.cjs'));
 assert.ok(c.extra.includes('tests/workspace/dashboard.browser.test.cjs'));
});

 test('credential source and vault SQL changes always run the isolation test',()=>{
 for(const file of ['src/features/credentials/crypto.ts','src/app/api/credentials/route.ts','supabase/vault/001_credential_vault.sql','src/components/PrivateTools.tsx']){
  const plan=selectFastTests([file]);
  assert.deepEqual(plan.groups,['workspace']);
  assert.ok(plan.node.includes('tests/workspace/credentialVaultIsolation.test.cjs'),file);
 }
});

test('inventory changes alone do not expand product groups',()=>{
 const plan=selectFastTests(['tests/config/test-groups.json']);
 assert.deepEqual(plan.groups,[]);assert.deepEqual(plan.node,[]);assert.equal(plan.expanded,false);
});
test('inventory plus explicit security test retains required workspace coverage',()=>{
 const plan=selectFastTests(['tests/config/test-groups.json','tests/workspace/credentialVaultIsolation.test.cjs']);
 assert.deepEqual(plan.groups,['workspace']);assert.equal(plan.expanded,false);
 assert.ok(plan.node.includes('tests/workspace/credentialVaultIsolation.test.cjs'));
});

import {discoverTests,testMode} from './test-groups.mjs';
test('automatic discovery classifies existing suites without a manual inventory',()=>{
 const {groups,tooling}=discoverTests();
 assert.ok(groups.dictionary.includes('tests/dictionary/exchangeV3Atomic.test.cjs'));
 assert.ok(tooling.includes('tests/tools/select-fast-tests.test.mjs'));
 assert.equal(testMode('tests/dictionary/dictionaryExchange.browser.test.cjs'),'browser');
 assert.equal(testMode('tests/study/studyStartup.performance.test.cjs'),'performance');
 assert.equal(testMode('tests/dictionary/dictionaryExchangeScale.test.cjs'),'performance');
 assert.equal(testMode('tests/dictionary/exchangeV3Atomic.test.cjs'),'node');
});

import {selectTests} from './run-tests.mjs';
test('unified runner discovers each ordinary suite exactly once and separates performance',()=>{
 const {groups}=discoverTests();
 const all=Object.values(groups).flat();
 const ordinary=selectTests();
 const performance=selectTests({mode:'performance'});
 assert.equal(new Set([...ordinary,...performance]).size,all.length);
 assert.equal(ordinary.length+performance.length,all.length);
 assert.deepEqual(selectTests({group:'dictionary',mode:'browser'}),groups.dictionary.filter(f=>testMode(f)==='browser'));
 assert.ok(!selectTests({group:'dictionary',exclude:['tests/dictionary/exchangeV3Atomic.test.cjs']}).includes('tests/dictionary/exchangeV3Atomic.test.cjs'));
 assert.throws(()=>selectTests({group:'unknown'}),/Unknown group/);
 assert.throws(()=>selectTests({mode:'unknown'}),/Unknown mode/);
});

test('fast routing preserves native V3 and finance safety while deferring production and performance',()=>{
 assert.equal(selectFastTests(['supabase/migrations/new.sql']).nativeV3,true);
 assert.equal(selectFastTests(['src/features/dictionary/DictionaryV3Transaction.tsx']).nativeV3,true);
 const finance=selectFastTests(['src/features/life/finance/index.ts']);
 assert.ok(finance.browser.includes('tests/life/lifeFinance.browser.test.cjs'));
 assert.ok(finance.node.includes('tests/life/lifeFinance.test.cjs'));
 assert.ok(!selectFastTests(['tests/workspace/pwa.production.browser.test.cjs']).browser.length);
 assert.ok(!selectFastTests(['tests/dictionary/dictionaryExchangeScale.test.cjs']).node.includes('tests/dictionary/dictionaryExchangeScale.test.cjs'));
});
