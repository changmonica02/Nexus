const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {build}=require('esbuild'),{chromium}=require('playwright');
test('dictionary safe publication revalidates list, stats and exact pages; preserves filters and new drafts, cross-tab/focus refresh',{timeout:120000},async()=>{
 const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-refresh-'));
 await build({entryPoints:['tests/fixtures/persistentImport.jsx'],outfile:path.join(tmp,'fixture.js'),bundle:true,format:'esm',jsx:'automatic',define:{'process.env':JSON.stringify({NODE_ENV:'development'})},plugins:[{name:'isolated',setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`import React from '${root}/node_modules/react/index.js';export default function Link(props){return React.createElement('a',props)}`,loader:'js',resolveDir:root}));b.onLoad({filter:/infrastructure\/supabase\/client\.ts$/},()=>({contents:'export const getSupabase=()=>window.dictionaryClient;export const isSupabaseConfigured=()=>true;',loader:'js'}));}}]});
 const statusStyles=fs.readFileSync(path.join(root,'src/app/globals.css'),'utf8').split('\n').filter(line=>line.startsWith('.dictionary-status-dot')).join('\n');
 assert.ok(statusStyles.includes('width:8px')&&statusStyles.includes('[data-status="yellow"]'),'production status styles must be available');
 let completed=false,newDraft=false,batches=0,interrupted=false;const calls=[];
 const server=http.createServer(async(req,res)=>{if(req.url==='/fixture.js'){res.setHeader('content-type','application/javascript');res.end(fs.readFileSync(path.join(tmp,'fixture.js')));return;}if(req.url==='/rpc'){
 let body='';for await(const chunk of req)body+=chunk;const {name,args}=JSON.parse(body);calls.push({name,args});let result;
 if(name==='list_dictionary_admin_work'||name==='search_dictionary_catalog'){
 let rows=Array.from({length:103},(_,i)=>({id:'entry'+i,headword:'item'+String(i).padStart(3,'0'),kind:'word',status:completed?'published':'draft',work_status:!completed||i===102||(newDraft&&i===0)?'yellow':'green',pending_count:0}));
 if(name==='search_dictionary_catalog'){result=require('../fixtures/catalogFixture.cjs')(rows.map(x=>({...x,summary:'(v.) first meaning'})),args);}else {
 rows=rows.filter(x=>(!args.query_text||x.headword.includes(args.query_text))&&(!args.kind_filters.length||args.kind_filters.includes(x.kind)));
 const stats={red:0,yellow:0,green:0};for(const row of rows)stats[row.work_status]++;
 if(args.work_filter)rows=rows.filter(x=>x.work_status===args.work_filter);
 result={data:{total:rows.length,stats,items:rows.slice(args.page_number*100,(args.page_number+1)*100)}};}
 }else if(name==='dictionary_admin_first_senses'){result={data:args.entry_ids.map(entry_id=>({id:'sense-'+entry_id,entry_id,part_of_speech:'v.',gloss_zh_tw:'first meaning'}))};}else if(name==='publish_safe_dictionary_drafts'){
 if(!args.previous_token){
   const remaining=102-batches*51;
   result={data:{signature:'token',prepared:true,published:0,attempted:0,remaining,continuation:remaining>0}};
 }else{
   await new Promise(r=>setTimeout(r,350));
   if(batches===1&&!interrupted){interrupted=true;result={error:{message:'connection lost'}};}
   else{
     completed=++batches>=2;
     result={data:{signature:'token',published:51,attempted:51,remaining:completed?0:51,continuation:!completed}};
   }
 }
 }else result={error:{code:'42883',message:'fixture unavailable '+name}};
 res.setHeader('content-type','application/json');res.end(JSON.stringify(result));return;
 }res.end('<html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+statusStyles+'</style><div id="root"></div><script type="module" src="/fixture.js"></script></html>');});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});const errors=[];
 try{const context=await browser.newContext({viewport:{width:820,height:1180},hasTouch:true}),page=await context.newPage();page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});const url='http://127.0.0.1:'+server.address().port;
 await page.goto(url);await page.getByRole('link',{name:/item000/}).waitFor();
 const header=page.locator('[data-page-header]')
 const more=header.getByRole('button',{name:'更多操作',exact:true})
 await header.getByRole('button',{name:'新增',exact:true}).tap()
 const create=page.getByRole('dialog',{name:'新增詞條'})
 await create.getByRole('button',{name:'關閉'}).click()
 await more.click()
 await header.getByRole('button',{name:'匯出資料',exact:true}).waitFor()
 await page.keyboard.press('Escape')
 assert.equal(await more.getAttribute('aria-expanded'),'false')
 await more.tap()
 assert.equal(await header.getByRole('button',{name:'重新分析待審核',exact:true}).count(),0)
 await page.keyboard.press('Escape')
 assert.equal(await more.getAttribute('aria-expanded'),'false')
 await page.getByRole("button", { name: "更多操作", exact: true }).click();
 await page.getByRole('button',{name:'發布全部草稿',exact:true}).click()
 const prompt=page.getByRole('dialog',{name:'發布全部草稿'})
 assert.equal(await prompt.getByRole('button').count(),2)
 await prompt.getByText('此操作會發佈所有的安全草稿，不包含待審核詞條 你確定嗎？',{exact:true}).waitFor()
 await prompt.getByRole('button',{name:'取消'}).click()
 assert.equal(batches,0)
 await page.getByRole('textbox',{name:'搜尋單字或構詞'}).fill('item');await page.getByRole('tab',{name:'單字',exact:true}).click();await page.getByRole('checkbox',{name:'有草稿',exact:true}).check();
 await page.getByRole('button',{name:'下一頁',exact:true}).first().click();await page.getByRole('link',{name:/item102.*有草稿/}).waitFor();
 await page.getByRole("button", { name: "更多操作", exact: true }).click();
 await page.getByRole('button',{name:'發布全部草稿',exact:true}).click()
 await prompt.getByRole('button',{name:'確定'}).click()
 const progress=page.getByRole('progressbar',{name:'草稿發布進度'});
 await page.waitForFunction(()=>document.querySelector('progress')?.value===51);
 assert.equal(await progress.getAttribute('max'),'102');
 await page.getByText(/發布中斷，已確認發布 51 筆/).waitFor();
 assert.equal(batches,1);
 await more.click();
 await page.getByRole('button',{name:'發布全部草稿',exact:true}).click();
 await prompt.getByRole('button',{name:'確定'}).click();
 await page.getByText('已發布 51 筆草稿',{exact:true}).waitFor()
 assert.equal(batches,2)
 await page.waitForFunction(()=>document.querySelectorAll('[data-dictionary-list] li').length===1);
 assert.equal(await page.getByRole('textbox',{name:'搜尋單字或構詞'}).inputValue(),'item');assert.equal(await page.getByRole('tab',{name:'單字',exact:true}).getAttribute('aria-selected'),'true');assert.equal(await page.getByRole('checkbox',{name:'有草稿',exact:true}).isChecked(),true);
 assert.ok(calls.filter(c=>c.name==='search_dictionary_catalog').some(c=>c.args.page_number===0&&c.args.work_filters.includes('yellow')&&c.args.query_text==='item'));
 await page.getByRole('checkbox',{name:'有草稿',exact:true}).uncheck();await page.getByRole('link',{name:/item000.*新發布/}).waitFor();
 newDraft=true;const tab=await context.newPage();await tab.goto(url);await tab.evaluate(()=>localStorage.setItem('nexus-dictionary-invalidation',crypto.randomUUID()));await page.getByRole('link',{name:/item000.*有草稿/}).waitFor();
 const before=calls.length;await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('pageshow'));});await page.waitForTimeout(150);assert.equal(calls.filter(c=>c.name==='search_dictionary_catalog').length,calls.slice(0,before).filter(c=>c.name==='search_dictionary_catalog').length+1,'coalesce lifecycle signals');
 const card=page.locator('[data-dictionary-list] li').first().getByRole('link');assert.match(await card.innerText(),/item000/);assert.match(await card.innerText(),/first meaning/);
 const statusDot=page.locator('[data-dictionary-list] li').first().getByRole('img',{name:'🟡 有草稿',exact:true});await statusDot.waitFor({state:'visible'});assert.ok(await statusDot.isVisible());assert.equal(await statusDot.getAttribute('data-status'),'yellow');assert.equal(await statusDot.innerText(),'');
 assert.ok(!/待審核|有草稿|新發布/.test(await page.locator('[data-dictionary-list] li').first().innerText()));
 assert.deepEqual(errors,[]);await context.close();
 }finally{await browser.close();await new Promise(r=>server.close(r));fs.rmSync(tmp,{recursive:true,force:true});}
});
