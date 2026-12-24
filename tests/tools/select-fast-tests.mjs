#!/usr/bin/env node
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
import {discoverTests,testMode} from './test-groups.mjs';
const inventory=discoverTests();
const groups=inventory.groups;
const owners=new Map(Object.entries(groups).flatMap(([g,files])=>files.map(f=>[f,g])));
const smoke={
 dictionary:['tests/dictionary/dictionaryExamplesAtomicDraft.test.cjs','tests/dictionary/dictionarySenseEditor.test.cjs'],
 study:['tests/study/studyIntervals.test.cjs','tests/study/studySync.test.cjs','tests/study/studySpeech.test.cjs'],
 note:['tests/note/lessonDocument.test.cjs'],
 life:['tests/life/lifeViews.test.cjs','tests/life/todoCalendar.test.cjs'],
 workspace:['tests/workspace/workspaceSync.test.cjs','tests/workspace/workspaceDeployment.test.cjs','tests/workspace/retiredEditors.test.cjs'],
 shared:['tests/shared/confirmDialog.test.cjs','tests/shared/uiInteractions.test.cjs']
};
export function selectFastTests(paths){
 if(!Array.isArray(paths)||!paths.length)throw Error('No changed paths: cannot safely skip tests');
 const affected=new Set(),selected=new Set(),reasons=[];
 let expanded=false,nativeV3=false;
 for(const raw of paths){
  if(typeof raw!=='string'||!raw||raw.includes('\0'))throw Error('Invalid path');
  const p=raw.replaceAll('\\','/'),add=(...g)=>g.forEach(x=>affected.add(x));
  if(p.startsWith('docs/')||/^(?:README|HISTORY|SPEC|HANDOFF|ARCHITECTURE)\.md$/.test(p))continue;
  // These exact CI files have their routing/inventory checks run unconditionally.
  if(['.github/workflows/ci-fast.yml','.github/workflows/ci-full.yml','.github/workflows/ci-targeted.yml','.github/workflows/performance-manual.yml','.github/workflows/ci-finance.yml','.github/workflows/ci-manual-full.yml','.github/workflows/ci-manual-dictionary.yml','.github/workflows/dictionary-v3-transaction.yml','tests/tools/select-fast-tests.mjs','tests/tools/select-fast-tests.test.mjs','tests/config/test-groups.json'].includes(p)){reasons.push('CI routing checks: '+p);continue;}
  if(p.startsWith('supabase/migrations/')||/exchangeV3|DictionaryV3|v3ErrorText|morphemeDatabase/i.test(p)){nativeV3=true;add('dictionary');}
  if(p.startsWith('src/features/life/finance/')||['tests/life/lifeFinance.browser.test.cjs','tests/fixtures/lifeLists.jsx','tests/life/navigation.cjs'].includes(p)){add('life');for(const file of ['lifeFinance.test.cjs','sharedBalance.test.cjs','recurringOverview.test.cjs','lifeFinance.browser.test.cjs'])selected.add('tests/life/'+file);}
  if(p==='vercel.json'){add('workspace');continue;}
  if(p.startsWith('src/features/credentials/')||p.startsWith('src/app/api/credentials/')||p.startsWith('supabase/vault/')||p==='src/components/PrivateTools.tsx'){add('workspace');selected.add('tests/workspace/credentialVaultIsolation.test.cjs');selected.add('tests/workspace/credentialCrypto.test.cjs');continue;}
  if(p.startsWith('src/features/draw/')||p==='src/components/DrawWorkspace.tsx'||p==='src/components/ToolsOverview.tsx'){add('workspace');selected.add('tests/workspace/drawEngine.test.cjs');continue;}
  if(owners.has(p)){add(owners.get(p));selected.add(p);}
  else if(p.startsWith('tests/')){expanded=true;reasons.push(p);}
  else if(p.startsWith('src/features/dictionary/'))add('dictionary');
  else if(p.startsWith('src/features/study/'))add('study');
  else if(p.startsWith('src/features/score/'))add('workspace');
  else if(p.startsWith('src/features/life/'))add('life');
  else if(p.startsWith('src/features/note/'))add('note');
  else if(p.startsWith('src/components/')){
   if(/Dictionary|Morpheme|WordSegment/i.test(p))add('dictionary');
   else if(/Study|Learning|Speech|Flashcard/i.test(p))add('study');
   else if(/Note|Document|EditorPane/i.test(p))add('note');
   else if(/Score/i.test(p))add('workspace');
   else if(/Life|Todo|Calendar/i.test(p))add('life');
   else {expanded=true;reasons.push('Shared component: '+p);}
  }
  else if(p.startsWith('src/')||p.startsWith('supabase/')||p.startsWith('scripts/')||p.startsWith('config/')||p.startsWith('.github/')||p.startsWith('package')||/^(?:next|eslint|tsconfig)/.test(p)){expanded=true;reasons.push('Shared or build path: '+p);}
  else {expanded=true;reasons.push('Unknown path: '+p);}
  if(/(?:dictionary.*(?:example|sense|derivat)|supabase\/migrations\/.*(?:dictionary|sense|example))/i.test(p))selected.add('tests/dictionary/dictionaryExamplesAtomicDraft.test.cjs');
  if(/(?:speech|tts)/i.test(p)){add('study');selected.add('tests/study/studySpeech.test.cjs');selected.add('tests/study/studySpeech.browser.test.cjs');}
  if(/(?:sync|storage|IndexedDB)/i.test(p)){add('workspace','study');selected.add('tests/workspace/workspaceSync.test.cjs');}
  if(/noteExport|noteTablePagination/i.test(p))add('note');
 }
 if(expanded)Object.keys(groups).forEach(g=>affected.add(g));
 for(const g of affected)for(const file of smoke[g]||[])selected.add(file);
 for(const file of selected)if(!owners.has(file))throw Error('Test missing from inventory: '+file);
 const files=[...selected].sort();
 return {groups:[...affected].sort(),node:files.filter(f=>testMode(f)==='node'&&!(nativeV3&&f==='tests/dictionary/exchangeV3Atomic.test.cjs')),browser:files.filter(f=>testMode(f)==='browser'&&!f.includes('.production.browser.')),nativeV3,expanded,reasons};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const i=process.argv.indexOf('--changed-file');
 if(i<0||!process.argv[i+1])throw Error('Expected --changed-file <path>');
 const changed=readFileSync(process.argv[i+1],'utf8').split('\0').filter(Boolean);
 const plan=selectFastTests(changed);
 writeFileSync(path.join(root,'.fast-plan.json'),JSON.stringify(plan,null,2)+'\n');
 console.log(JSON.stringify(plan,null,2));
}
