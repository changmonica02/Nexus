#!/usr/bin/env node
// Discover tests by feature directory; fixtures are not test suites.
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export const groupNames=['dictionary','study','note','life','workspace','shared','score'];
const pattern=/\.test\.(?:cjs|mjs|js|ts|tsx|mts|cts)$/;
export function walk(directory,base=root){
 const found=[];
 for(const entry of readdirSync(path.join(base,directory),{withFileTypes:true})){
  const current=directory+'/'+entry.name;
  if(entry.isDirectory())found.push(...walk(current,base));
  else if(entry.isFile()&&pattern.test(entry.name))found.push(current);
 }
 return found.sort();
}
export function discoverTests(base=root){
 const groups=Object.fromEntries(groupNames.map(name=>[name,walk('tests/'+name,base)]));
 const tooling=walk('tests/tools',base);
 const assigned=new Set([...Object.values(groups).flat(),...tooling]);
 const unknown=walk('tests',base).filter(file=>!assigned.has(file));
 if(unknown.length)throw Error('Unclassified tests: '+unknown.join(', '));
 return {groups,tooling};
}
export function testMode(file){
 return /(?:\.performance\.|(?:Exchange|Persistent)Scale\.test\.)/.test(file)?'performance':file.includes('.browser.')?'browser':'node';
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {groups,tooling}=discoverTests(),args=process.argv.slice(2);
 if(args.length===1&&args[0]==='--check')console.log('Test groups valid: '+(Object.values(groups).flat().length+tooling.length)+' tests');
 else if(args.length===1&&args[0]==='--list')for(const [name,files] of Object.entries(groups))console.log(name+': '+files.length);
 else if(args.length===2&&args[0]==='--group'&&Object.hasOwn(groups,args[1]))console.log(groups[args[1]].join('\n'));
 else if(args.length===1&&args[0]==='--json')console.log(JSON.stringify({groups,tooling},null,2));
 else {console.error('Usage: test-groups.mjs --check | --list | --json | --group <name>');process.exitCode=2;}
}
