#!/usr/bin/env node
// Run test files not invoked explicitly by the consolidated full CI.
// Every inventory test is either in the baseline or selected here.
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const inv=JSON.parse(readFileSync(path.join(root,'tests/config/test-groups.json'),'utf8'));
const baseline=['ci-full.yml']
 .map(n=>readFileSync(path.join(root,'.github/workflows',n),'utf8')).join('\n');
// Recognize the plain run syntax used by our workflows, including list entries
// and literal script blocks. Do not count comments, step names or echo commands.
export function workflowNodeCommands(workflow) {
 const commands=[];
 let blockIndent=null;
 for(const line of workflow.split(/\r?\n/)){
  const indent=line.match(/^ */)[0].length;
  if(blockIndent!==null&&line.trim()&&indent<=blockIndent)blockIndent=null;
  const step=line.match(/^(\s*)(-\s+)?run:\s*(.*)$/);
  let command;
  if(step){
   const value=step[3].trim();
   if(/^[|>][+-]?$/.test(value)){
    blockIndent=step[1].length+(step[2]?.length??0);
    continue;
   }
   command=value;
  }else if(blockIndent!==null&&indent>blockIndent)command=line.trim();
  else continue;
  if(/^(?:[A-Z_][A-Z0-9_]*=\S+\s+)*node\s+/.test(command)){
   commands.push(command.replace(/\s+#.*$/,''));
  }
 }
 return commands;
}
export function workflowTestPaths(commands) {
 return new Set(commands.flatMap(line=>[...line.matchAll(/(?:^|\s)(tests\/[\w./-]+\.test\.(?:cjs|mjs|js|ts|tsx|mts|cts))(?=\s|$)/g)].map(m=>m[1])));
}
const commands=workflowNodeCommands(baseline);
const explicit=workflowTestPaths(commands);
// Heavy, independently runnable performance / large-dataset suites are not PR gates.
const deferred=new Set([
 'tests/dictionary/dictionaryExchangeScale.test.cjs',
 'tests/dictionary/dictionaryPersistentScale.test.cjs',
 'tests/study/studyStartup.performance.test.cjs'
]);
export function coverage(){
 const all=Object.values(inv.groups).flat();
 const extra=all.filter(p=>!explicit.has(p)&&!deferred.has(p));
 const matrix=baseline.match(/group:\s*\[([^\]]+)\]/)?.[1].split(',').map(v=>v.trim())??[];
 const assigned=new Set(matrix.flatMap(g=>inv.groups[g]??[]));
 const missing=all.filter(p=>!explicit.has(p)&&!deferred.has(p)&&!assigned.has(p));
 const tooling=inv.tooling;
 const stale=[...explicit,...deferred].filter(p=>!all.includes(p)&&!tooling.includes(p));
 const missingTools=tooling.filter(p=>!explicit.has(p));
 if(missingTools.length)throw Error('Uncovered tooling tests: '+missingTools.join(', '));
 if(matrix.some(g=>!Object.hasOwn(inv.groups,g))||new Set(matrix).size!==matrix.length)throw Error('Invalid full regression matrix');
 for(const mode of ['node','browser']){
  if(!commands.some(line=>line.includes('tests/tools/run-full-extras.mjs')&&line.includes("--group '${{ matrix.group }}'")&&line.includes('--mode '+mode)))throw Error('Missing full regression matrix command: '+mode);
 }
 if(stale.length)throw Error('Stale test references: '+stale.join(', '));
 if(missing.length)throw Error('Uncovered tests: '+missing.join(', '));
 return {all,explicit:[...explicit].filter(p=>all.includes(p)),extra,deferred:[...deferred]};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
const args=process.argv.slice(2),c=coverage();
if(args.length===1&&args[0]==='--audit'){
 console.log(JSON.stringify({total:c.all.length,legacy:c.explicit.length,additional:c.extra.length,deferred:c.deferred},null,2));
}else if(args.length===5&&args[0]==='--group'&&args[2]==='--mode'&&args[4]==='--has-tests'){
 const group=args[1],mode=args[3];
 if(!Object.hasOwn(inv.groups,group)||!['node','browser'].includes(mode))throw Error('Invalid group/mode');
 const count=c.extra.filter(p=>inv.groups[group].includes(p)&&(mode==='browser'?p.includes('.browser.'):!p.includes('.browser.'))).length;
 console.log('Additional tests for',group,mode,count);
 process.exitCode=count?0:1;
}else if(args.length===4&&args[0]==='--group'&&args[2]==='--mode'){
 const group=args[1],mode=args[3];
 if(!Object.hasOwn(inv.groups,group)||!['node','browser'].includes(mode))throw Error('Invalid group/mode');
 const selected=c.extra.filter(p=>inv.groups[group].includes(p)&&
  (mode==='browser'?p.includes('.browser.'):!p.includes('.browser.')));
 for(const p of selected){
  console.log('FULL EXTRA TEST:',p);
  const result=spawnSync(process.execPath,mode==='node'?['--test',p]:[p],{cwd:root,env:process.env,stdio:'inherit',timeout:660000});
  if(result.status!==0){console.error('FAILED:',p,result.error?.message||result.signal||result.status);process.exitCode=1;}
 }
 console.log('Completed additional',group,mode,selected.length);
}else throw Error('Usage: node tests/tools/run-full-extras.mjs --audit | --group <name> --mode node|browser');
}
