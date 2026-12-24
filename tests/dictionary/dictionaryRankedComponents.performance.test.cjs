require('../loadStudy.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {database,sql,id}=require('../fixtures/dictionaryExchangeDatabase.cjs');
const migration=fs.readFileSync('supabase/migrations/20261017020000_dictionary_ranked_components.sql','utf8');
const search=(pg,q,p=0)=>sql(pg,'select search_dictionary_relation_targets($1,$2) v',[q,p]);
test('6301 full candidates ranked and paginated without truncated alphabetic results',async()=>{
 const pg=await database();try{
 await pg.exec('reset role');await pg.exec(migration);
 await pg.query("insert into dictionary_entries(id,kind,headword) select md5('scale-entry-'||n)::uuid,'word',case when n=6301 then 'zzorg' else 'aaa'||lpad(n::text,5,'0') end from generate_series(1,6301) n");
 await pg.query("insert into dictionary_senses(id,entry_id,part_of_speech,gloss_zh_tw) select md5('scale-sense-'||id::text)::uuid,id,'noun','zzorg details' from dictionary_entries");
 await pg.exec('set role authenticated');
 await pg.exec("do $$ declare r record;begin for r in select id from dictionary_entries loop perform publish_dictionary_entry(r.id,true);end loop;end $$;");
 const start=performance.now(),result=await search(pg,'zzorg');const elapsed=performance.now()-start;
 assert.equal(result.total,6301);assert.equal(result.items[0].headword,'zzorg');assert.equal(result.items.length,20);assert.equal((await search(pg,'zzorg',315)).items.length,1);
 console.log('6301 candidates / page20 full ranked search: '+elapsed.toFixed(1)+' ms ('+(process.env.NEXUS_TEST_POSTGRES_CONTAINER?'isolated PostgreSQL15':'PGlite PostgreSQL')+')');
 }finally{await pg.close();}
});
