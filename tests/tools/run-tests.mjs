#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {discoverTests,testMode} from './test-groups.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export function selectTests({group='all',mode='all',exclude=[]}={}){
 const {groups}=discoverTests();
 if(group!=='all'&&!Object.hasOwn(groups,group))throw Error('Unknown group: '+group);
 if(!['all','node','browser','performance'].includes(mode))throw Error('Unknown mode: '+mode);
 return (group==='all'?Object.values(groups).flat():groups[group]).filter(f=>!exclude.includes(f)&&(mode==='all'?testMode(f)!=='performance':testMode(f)===mode));
}
export function runTests(files,{timeout=660000,failFast=false,env=process.env}={}){
 let failed=0;
 for(const file of files){
  console.log('Running',file);
  const result=spawnSync(process.execPath,testMode(file)==='browser'?[file]:['--test',file],{cwd:root,env,stdio:'inherit',timeout});
  if(result.status!==0){failed++;console.error('FAILED:',file,result.error?.message||result.signal||result.status);if(failFast)break;}
 }
 console.log('Selected:',files.length,'Failed:',failed);
 return failed?1:0;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),options={};
 let list=false;
 for(let i=0;i<args.length;i++){
  if(args[i]==='--list')list=true;
  else if(args[i]==='--group'||args[i]==='--mode'){const key=args[i].slice(2);if(!args[i+1]||args[i+1].startsWith('--'))throw Error('Missing '+key);options[key]=args[++i];}
  else throw Error('Unknown argument: '+args[i]);
 }
 const files=selectTests(options);
 if(list)console.log(files.join('\n'));
 else process.exitCode=runTests(files);
}
