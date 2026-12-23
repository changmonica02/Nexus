/** Known retired exchange fields are ignored at the JSON boundary, never converted. */
const retired=new Set(['grouping','group_data','sense_groups','primary_category','variant_group']);
export function currentMorphemeFields<T>(value:T):T {
 if(Array.isArray(value))return value.map(currentMorphemeFields) as T;
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!retired.has(key)&&!(key==='category'&&'gloss_zh_tw'in value)).map(([key,row])=>[key,currentMorphemeFields(row)])) as T;
 return value;
}

/** Scrub legacy source values in full exchange envelopes, including reviews.
 * A nested Word entry resets the inherited morpheme scope. */
export function scrubMorphemeSources<T>(value:T,inherited=false):T {
 if(Array.isArray(value))return value.map(row=>scrubMorphemeSources(row,inherited)) as T;
 if(!value||typeof value!=='object')return value;
 const row=value as Record<string,unknown>;
 const entry=(row.detail as {entry?:{kind?:string}}|undefined)?.entry
  ??(row.bundle as {dictionary_entries?:{kind?:string}[]}|undefined)?.dictionary_entries?.[0]
  ??(row.draft as {kind?:string}|undefined)
  ??(row.snapshot as {detail?:{entry?:{kind?:string}}}|undefined)?.detail?.entry
  ??(row.import_candidate as {kind?:string}|undefined);
 const kind=entry?.kind??row.kind;
 const morph=kind==='word'?false:kind==='prefix'||kind==='root'||kind==='suffix'?true:inherited;
 return Object.fromEntries(Object.entries(row).map(([key,child])=>[key,morph&&key==='data_source'?'':morph&&((row.target as {field?:string}|undefined)?.field??row.field)==='data_source'&&['existing','incoming'].includes(key)?null:scrubMorphemeSources(child,morph)])) as T;
}
