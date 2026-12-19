const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {build}=require('esbuild'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
test('settings-first management and 6134-card searchable paginated list preserve settings, sessions and return position',{timeout:120000},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-unified-study-'));
 await build({entryPoints:[path.join(root,'tests/fixtures/unifiedStudy.jsx')],outfile:path.join(tmp,'fixture.js'),format:'esm',define:{'process.env':JSON.stringify({NODE_ENV:'development'})},bundle:true,jsx:'automatic',platform:'browser',plugins:[{name:'no-production-services',setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`import React from ${JSON.stringify(path.join(root,'node_modules/react/index.js'))};export default function Link({children,...props}){return React.createElement('a',props,children);}`,loader:'js',resolveDir:root}));b.onLoad({filter:/infrastructure[\\/]supabase[\\/]client\.ts$/},()=>({contents:'export const getSupabase=()=>null; export const isSupabaseConfigured=()=>false;',loader:'js'}));}}]});
 const css=(await require('postcss')([require('@tailwindcss/postcss')({base:root})]).process(fs.readFileSync(path.join(root,'src/app/globals.css'),'utf8'),{from:path.join(root,'src/app/globals.css')})).css;
 const server=http.createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(path.join(tmp,'fixture.js')));}else if(req.url==='/fixture.css')res.end(css);else res.end('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>');});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});const errors=[];
 try{for(const width of [1280]){
 const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<900,isMobile:width===320}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'?large');
 await page.getByLabel('一般卡（新卡／複習卡） · 忘記',{exact:true}).waitFor();assert.equal(await page.locator('[data-study-card]').count(),0);await page.getByRole('button',{name:'查看字卡 · 6134 張卡片',exact:true}).waitFor();
 const baseline=await page.evaluate(()=>window.studyRepo.exportData());const start=performance.now();await page.getByRole('button',{name:/^查看字卡/}).click();await page.getByRole('table',{name:'單字列表'}).waitFor();assert.equal(await page.locator('[data-study-card]').count(),50);const listMs=performance.now()-start;
 const pagination=page.getByRole('navigation',{name:'字卡列表分頁'});await pagination.getByRole('button',{name:'下一頁',exact:true}).click();await page.getByRole('row',{name:'編輯單字 word00050',exact:true}).waitFor();assert.equal(await page.locator('[data-study-card]').count(),50);
 await page.getByRole('button',{name:'返回學習組設定',exact:true}).click();await page.getByLabel('一般卡（新卡／複習卡） · 忘記',{exact:true}).waitFor();assert.equal(await page.locator('[data-study-card]').count(),0);assert.deepEqual(await page.evaluate(()=>window.studyRepo.exportData()),baseline);
 await page.getByRole('button',{name:/^查看字卡/}).click();const search=page.getByLabel('搜尋英文或中文',{exact:true});const searchStart=performance.now();await search.fill('6133');await page.getByRole('row',{name:'編輯單字 word06133',exact:true}).waitFor();const searchMs=performance.now()-searchStart;assert.equal(await page.locator('[data-study-card]').count(),1);
 await search.fill('中文字612');assert.equal(await page.locator('[data-study-card]').count(),11);await page.getByLabel('字卡排序',{exact:true}).selectOption('za');await page.getByRole('row',{name:'編輯單字 word06129',exact:true}).waitFor();assert.match(await page.locator('[data-study-card]').first().innerText(),/word06129/);
 await page.getByRole('row',{name:'編輯單字 word06129',exact:true}).click();const editor=page.getByRole('dialog',{name:'編輯字卡',exact:true});await editor.getByLabel('中文',{exact:true}).fill('中文字6129 私人補充');await editor.getByRole('button',{name:'儲存',exact:true}).click();await editor.waitFor({state:'detached'});assert.equal(await search.inputValue(),'中文字612');assert.equal(await page.getByLabel('字卡排序',{exact:true}).inputValue(),'za');assert.equal(await page.locator('[data-study-card]').count(),11);await page.getByRole('row',{name:'編輯單字 word06129',exact:true}).waitFor();
 const after=await page.evaluate(()=>window.studyRepo.exportData());for(const key of ['states','sessions','events'])assert.deepEqual(after[key],baseline[key],key);await page.getByLabel('篩選',{exact:true}).selectOption('linked');assert.equal(await page.locator('[data-study-card]').count(),0);await page.getByLabel('篩選',{exact:true}).selectOption('all');await search.fill('');assert.equal(await page.locator('[data-study-card]').count(),50);
 await page.getByRole('button',{name:'返回學習組設定',exact:true}).click();await page.getByLabel('語速',{exact:true}).fill('1.2');await page.getByRole('button',{name:/^查看字卡/}).click();await page.getByRole('table',{name:'單字列表'}).waitFor();await page.getByRole('button',{name:'返回學習組設定',exact:true}).click();assert.equal(await page.getByLabel('語速',{exact:true}).inputValue(),'1.2');await page.reload();assert.equal(await page.getByLabel('語速',{exact:true}).inputValue(),'1.2');assert.equal(await page.locator('[data-study-card]').count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);console.log('LARGE_DECK',JSON.stringify({width,total:6134,rendered:50,listMs:Math.round(listMs),searchMs:Math.round(searchMs)}));assert.ok(listMs<5000&&searchMs<5000);await context.setOffline(true);await page.getByRole('button',{name:/^查看字卡/}).click();await page.getByRole('table',{name:'單字列表'}).waitFor();assert.equal(await page.locator('[data-study-card]').count(),50);await context.close();
 }
 // Mobile smoke retains the real 6,134-card dataset and 50-row pagination
 // while avoiding a second complete edit/filter/reload/offline transaction.
 const mobileContext=await browser.newContext({viewport:{width:320,height:900},hasTouch:true,isMobile:true});
 const mobile=await mobileContext.newPage();
 mobile.on('pageerror',e=>errors.push(e.message));
 await mobile.goto('http://127.0.0.1:'+server.address().port+'?large');
 await mobile.getByRole('button',{name:'查看字卡 · 6134 張卡片',exact:true}).waitFor();
 await mobile.getByRole('button',{name:/^查看字卡/}).click();
 await mobile.getByRole('table',{name:'單字列表'}).waitFor();
 assert.equal(await mobile.locator('[data-study-card]').count(),50);
 assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const header=mobile.locator('[data-page-header]');
 assert.equal(await header.locator(".workspace-brand").innerText(),"Nexus");
 assert.match(await header.locator("[data-workspace-feature]").innerText(),/字卡/);
 assert.ok((await header.locator("[data-workspace-item]").innerText()).trim());
 assert.equal(await header.evaluate(el=>el.getBoundingClientRect().height),56);
 const filter=mobile.getByLabel('篩選',{exact:true});
 await mobile.getByRole('button',{name:/^隱藏字卡 /}).first().click();
 await mobile.getByRole('button',{name:/^恢復字卡 /}).first().waitFor();
 await filter.selectOption('hidden');
 assert.equal(await mobile.locator('[data-study-card]').count(),1);
 await filter.selectOption('visible');
 assert.equal(await mobile.getByRole('button',{name:/^恢復字卡 /}).count(),0);
 assert.equal(await mobile.locator('[data-study-card]').count(),50);
 await mobile.getByRole('button',{name:'返回學習組設定',exact:true}).click();
 await mobile.getByLabel('一般卡（新卡／複習卡） · 忘記',{exact:true}).waitFor();
 await mobileContext.close();
 assert.deepEqual(errors,[]);}finally{await browser.close();await new Promise(r=>server.close(r));fs.rmSync(tmp,{recursive:true,force:true});}
});
