#!/usr/bin/env node
// Run test files not invoked explicitly by the consolidated full CI.
// Every inventory test is either in the baseline or selected here.
import {readFileSync} from 'node:fs';
import {runTests} from './run-tests.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
import {discoverTests,testMode} from './test-groups.mjs';
const inv=discoverTests();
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
export function coverage(){
 const all=Object.values(inv.groups).flat();
 const matrix=baseline.match(/group:\s*\[([^\]]+)\]/)?.[1].split(',').map(v=>v.trim())??[];
 if(matrix.length!==Object.keys(inv.groups).length||new Set(matrix).size!==matrix.length||matrix.some(g=>!Object.hasOwn(inv.groups,g)))throw Error('Invalid full regression matrix');
 if(!baseline.includes('node tests/tools/run-tests.mjs --group "$GROUP" --mode "$MODE"')||!baseline.includes('MODE: all'))throw Error('Missing discovery-driven release runner');
 const explicit=workflowTestPaths(workflowNodeCommands(baseline));
 const stale=[...explicit].filter(p=>!all.includes(p)&&!inv.tooling.includes(p));
 if(stale.length)throw Error('Stale test references: '+stale.join(', '));
 if(inv.tooling.some(p=>!explicit.has(p)))throw Error('Uncovered tooling tests');
 const deferred=all.filter(p=>testMode(p)==='performance');
 return {all,explicit:[],extra:all.filter(p=>!deferred.includes(p)),deferred};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length!==3||process.argv[2]!=='--audit')throw Error('Expected --audit');
 const c=coverage();console.log(JSON.stringify({total:c.all.length,selected:c.extra.length,deferred:c.deferred},null,2));
}
