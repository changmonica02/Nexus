require('../loadStudy.cjs');const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {build}=require('esbuild'),{chromium,webkit}=require('playwright');
const {database,client,executeQuery,sql,id,draft}=require('../fixtures/morphemeDatabase.cjs');const {saveDictionaryDraft}=require('../../src/features/dictionary/draftPipeline.ts');
test('actual morpheme editor and SQL Reviews: stable senses/variants, autosave, reclassification, histories, links, bilingual responsive catalog',{timeout:180000},async()=>{
 const pg=await database(),c=client(pg),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-morpheme-editor-')),root=path.resolve(__dirname,'../..');let server,browser;const errors=[];
 try{
 await pg.exec('reset role');
 for(const name of fs.readdirSync('supabase/migrations').sort().filter(n=>/^202611(13|14|25113000|25160000).*dictionary|^202612181[2346]0000_dictionary/.test(n)))await pg.exec(fs.readFileSync('supabase/migrations/'+name,'utf8'));
 for(const name of ['20261218170000_dictionary_browse_page.sql','20261219023633_dictionary_publication_progress.sql','20261223040534_dictionary_morpheme_profile.sql'])await pg.exec(fs.readFileSync('supabase/migrations/'+name,'utf8'));
 await pg.exec('set role authenticated');
 // Seed historical duplicate notes by the old SQL contract, then exercise the migration.
 const legacy={...draft(6000),kind:'root',headword:'legacy-note-fixture',senses:[{id:id(6001),part_of_speech:null,gloss_zh_tw:'legacy'}]};
 await saveDictionaryDraft(c,[legacy],false,true);
 const oldNotes={dictionary_etymologies:[{id:id(6002),entry_id:id(6000),sense_id:id(6001),body:'first',data_source:'obsolete'},{id:id(6003),entry_id:id(6000),sense_id:id(6001),body:'second',data_source:'old source'}]};
 await sql(pg,'select apply_dictionary_bundle($1,false,true) v',[JSON.stringify(oldNotes)]);
 await sql(pg,'select publish_dictionary_entry($1,true) v',[id(6000)]);
 const word={...draft(6100),headword:'word-source-fixture',etymologies:[{id:id(6102),sense_id:null,body:'word history',data_source:'keep word source'}]};
 await saveDictionaryDraft(c,[word],false,true);
 await sql(pg,'select publish_dictionary_entry($1,true) v',[id(6100)]);
 await pg.exec('reset role');await pg.exec(fs.readFileSync('supabase/migrations/20261223054645_dictionary_morpheme_notes.sql','utf8'));await pg.exec('set role authenticated');
 const migrated=await sql(pg,'select get_published_dictionary_entry($1) v',[id(6000)]);
 assert.deepEqual(migrated.etymologies,[{id:id(6002),entry_id:id(6000),sense_id:id(6001),body:'first\nsecond'}]);
 assert.equal((await sql(pg,'select get_published_dictionary_entry($1) v',[id(6100)])).etymologies[0].data_source,'keep word source');
 assert.equal((await sql(pg,'select dictionary_related_word_senses($1,0,$2) v',[id(6000),id(6001)])).total,0);
 for(let i=0;i<4;i++){const n=3000+i*100,d={...draft(n),kind:'root',headword:'morph'+i,senses:[{id:id(n+1),part_of_speech:null,gloss_zh_tw:'原始概述',semantic_domain:'action',semantic_subdomain:'movement',variants:[{id:id(n+2),form:'legacy-'+i,condition:''}]}]};await saveDictionaryDraft(c,[d],false,true);await sql(pg,'select publish_dictionary_entry($1,true) v',[d.entry_id]);}
 await saveDictionaryDraft(c,[{...draft(4000),headword:'linkedword'}],false,true);await sql(pg,'select publish_dictionary_entry($1,true) v',[id(4000)]);
 await build({entryPoints:['tests/fixtures/morphemeEditor.jsx'],outfile:path.join(tmp,'app.js'),bundle:true,format:'esm',jsx:'automatic',define:{'process.env':JSON.stringify({NODE_ENV:'development'})},plugins:[{name:'isolated',setup(b){b.onLoad({filter:/infrastructure[\\/]supabase[\\/]client\.ts$/},()=>({contents:'export const getSupabase=()=>window.dictionaryClient; export const isSupabaseConfigured=()=>true;',loader:'js'}));b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`import React from '${root}/node_modules/react/index.js';export default function Link({children,...props}){return <a {...props}>{children}</a>}`,loader:'jsx',resolveDir:root}));b.onResolve({filter:/^next\/navigation$/},()=>({path:'nav',namespace:'nav'}));b.onLoad({filter:/.*/,namespace:'nav'},()=>({contents:`import {useSyncExternalStore,useMemo} from 'react';const sub=f=>{window.addEventListener('popstate',f);return()=>window.removeEventListener('popstate',f)};export const usePathname=()=>useSyncExternalStore(sub,()=>location.pathname);export const useSearchParams=()=>{const q=useSyncExternalStore(sub,()=>location.search);return useMemo(()=>new URLSearchParams(q),[q]);};export const useRouter=()=>({push:href=>{history.pushState(null,'',href);window.dispatchEvent(new Event('popstate'));}});`,loader:'js',resolveDir:root}));}}]});
 const css=(await require('postcss')([require('@tailwindcss/postcss')({base:root})]).process(fs.readFileSync('src/app/globals.css','utf8'),{from:path.join(root,'src/app/globals.css')})).css;
 server=http.createServer(async(req,res)=>{try{if(req.url==='/app.js'){res.setHeader('content-type','text/javascript');res.end(fs.readFileSync(path.join(tmp,'app.js')));return;}if(req.url==='/app.css'){res.end(css);return;}if(['/rpc','/query'].includes(req.url)){let body='';for await(const chunk of req)body+=chunk;const p=JSON.parse(body);const result=req.url==='/rpc'?await c.rpc(p.name,p.args):await executeQuery(pg,p);res.setHeader('content-type','application/json');res.end(JSON.stringify(result));return;}res.end('<html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script></html>');}catch(e){res.end(JSON.stringify({error:{message:e.message}}));}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 const engine=process.env.STUDY_BROWSER==='webkit'?webkit:chromium;browser=await engine.launch({executablePath:engine===chromium?process.env.BROWSER_EXECUTABLE:undefined,args:engine===chromium?['--no-sandbox']:[]});
 for(const [index,width]of [1280,820,390,320].entries()){
  const en=index===3,context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));const entry=id(3000+index*100);
  await page.goto(url+'/?entry='+entry+(en?'&lang=en':''));const row=page.locator('[data-morpheme-sense]').first();await row.waitFor();assert.equal(await page.getByText('待整理的舊資料',{exact:true}).count(),0);const label=(zh,enText)=>en?enText:zh;
  assert.equal(await page.getByLabel(label('構詞分類','Morpheme type'),{exact:true}).inputValue(),'root');
  await row.getByLabel(label('義項','Meaning'),{exact:true}).fill('UPDATED OVERVIEW '+index);
  const forms=row.getByLabel(label('字形','Form'),{exact:true});
  await forms.fill('alt-'+index+' / other-'+index);await forms.blur();
  await row.getByLabel(label('義項','Meaning'),{exact:true}).focus();
  await page.getByLabel(label('構詞義項','Root meaning'),{exact:true}).fill('UPDATED PROFILE '+index);
  await page.getByLabel(label('大分類','Semantic domain'),{exact:true}).selectOption('nature');
  await page.getByLabel(label('小分類','Subdomain'),{exact:true}).selectOption('geography');
  await row.getByLabel(label('筆記','Note'),{exact:true}).fill('ORIGINAL HISTORY '+index);
  assert.equal(await row.getByLabel(label('資料來源','Data source'),{exact:true}).count(),0);
  await forms.fill('other-'+index+' / alt-'+index);await forms.blur();
  await forms.fill('alt-'+index);await forms.blur();
  await page.getByLabel(label('構詞分類','Morpheme type'),{exact:true}).selectOption('suffix');await page.evaluate(()=>document.activeElement?.blur());await page.getByRole('button',{name:en?'Save / retry':'儲存／重試',exact:true}).evaluate(button=>{if(!button.disabled)button.click();});
  await page.waitForFunction(async entry=>{const r=await window.dictionaryClient.from('dictionary_review_drafts').select('*').eq('entry_id',entry).eq('state','active');return r.data?.length===1&&r.data[0].candidate.bundle.dictionary_entries[0].kind==='suffix'&&r.data[0].candidate.bundle.dictionary_senses[0].variants?.length===1;},entry);
  const saved=await sql(pg,"select candidate v from dictionary_review_drafts where entry_id=$1 and state='active'",[entry]);
  assert.equal(saved.bundle.dictionary_senses[0].variants[0].id,id(3002+index*100));
  assert.equal(saved.bundle.dictionary_etymologies.length,1);
  assert.equal(saved.bundle.dictionary_etymologies[0].data_source,'');
  assert.equal(saved.bundle.dictionary_entries[0].morpheme_profile.gloss_zh_tw,'UPDATED PROFILE '+index);
  const canonical=await sql(pg,'select get_published_dictionary_entry($1) v',[entry]);assert.equal(canonical.entry.kind,'root');assert.equal(canonical.senses[0].gloss_zh_tw,'原始概述');
  await page.reload();await row.waitFor();assert.equal(await page.getByText('待整理的舊資料',{exact:true}).count(),0);assert.equal(await row.getByLabel(label('義項','Meaning'),{exact:true}).inputValue(),'UPDATED OVERVIEW '+index);assert.equal(await row.getByLabel(label('筆記','Note'),{exact:true}).inputValue(),'ORIGINAL HISTORY '+index);assert.equal(await forms.inputValue(),'alt-'+index);
  if(index===1){
   await row.getByLabel(label('筆記','Note'),{exact:true}).fill('');
   await row.getByLabel(label('筆記','Note'),{exact:true}).blur();
   await page.getByRole('button',{name:'儲存／重試',exact:true}).evaluate(button=>{if(!button.disabled)button.click();});
   await page.waitForFunction(async entry=>{const r=await window.dictionaryClient.from('dictionary_review_drafts').select('*').eq('entry_id',entry).eq('state','active');return r.data?.[0]?.candidate.bundle.dictionary_etymologies.length===0;},entry);
   await page.reload();await row.waitFor();assert.equal(await row.getByLabel('筆記',{exact:true}).inputValue(),'');
  }
  if(index===0){
   const links=row.locator('[data-morpheme-links]');await links.locator('summary').click();await links.getByLabel('搜尋連結單字',{exact:true}).fill('linkedword');await links.getByLabel('搜尋連結單字',{exact:true}).press('Enter');await links.getByRole('button',{name:'連結',exact:true}).click();await links.locator('a').filter({hasText:'linkedword'}).waitFor();assert.equal((await sql(pg,'select get_published_dictionary_entry($1) v',[id(4000)])).relations.length,0);await links.getByRole('button',{name:'解除關聯',exact:true}).click();await page.waitForFunction(async()=>{const r=await window.dictionaryClient.from('dictionary_review_drafts').select('*').eq('entry_id','00000000-0000-4000-8000-000000004000');return r.data?.length===1&&r.data[0].candidate.bundle.dictionary_relations.length===0;});
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);fs.mkdirSync('test-results/morpheme-editor',{recursive:true});await page.screenshot({path:`test-results/morpheme-editor/${process.env.STUDY_BROWSER??'chromium'}-${width}.png`,fullPage:true});await context.close();
 }
 const catalogContext=await browser.newContext({viewport:{width:320,height:900}}),catalog=await catalogContext.newPage();catalog.on('pageerror',e=>errors.push(e.message));await catalog.goto(url+'/?list');await catalog.getByRole('tab',{name:'構詞',exact:true}).click();await catalog.getByRole('button',{name:'宇宙與自然',exact:true}).click();await catalog.getByRole('button',{name:'地理',exact:true}).click();await catalog.getByRole('textbox',{name:'搜尋構詞或變體',exact:true}).fill('alt-0');await catalog.getByRole('button',{name:'搜尋',exact:true}).click();await catalog.locator('[data-dictionary-list] li').filter({hasText:'alt-0'}).waitFor();assert.equal(await catalog.locator('[data-dictionary-list] li').count(),1);assert.equal(await catalog.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await catalog.screenshot({path:`test-results/morpheme-editor/${process.env.STUDY_BROWSER??'chromium'}-catalog-320.png`,fullPage:true});await catalogContext.close();
 const readerContext=await browser.newContext({viewport:{width:390,height:844}}),reader=await readerContext.newPage();reader.on('pageerror',e=>errors.push(e.message));
 await reader.goto(url+'/?reader&catalog=1&kind=morpheme&q=morph0');
 const published=reader.getByRole('link',{name:/morph0.*原始概述/});await published.waitFor();assert.equal(await reader.getByText(/UPDATED OVERVIEW/).count(),0);
 await reader.getByRole('textbox',{name:'搜尋構詞或變體',exact:true}).fill('alt-0');await reader.getByRole('button',{name:'搜尋',exact:true}).click();await reader.getByText('沒有符合的已發布詞條。',{exact:true}).waitFor();
 assert.equal(await reader.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await reader.screenshot({path:`test-results/morpheme-editor/${process.env.STUDY_BROWSER??'chromium'}-public-catalog-390.png`,fullPage:true});await readerContext.close();
 assert.deepEqual(errors,[]);
 }finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await pg.close();fs.rmSync(tmp,{recursive:true,force:true});}
});
