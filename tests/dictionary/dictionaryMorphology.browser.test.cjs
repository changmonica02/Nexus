const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');const {buildFixture,fixtureCss,listenFixture,closeFixture,launchBrowser}=require('../fixtures/browserEnvironment.cjs');
test('shared published morphology: compact tiles, exact linked-sense overview, concept, underline and continuous glyph widths at 320/tablet/desktop',{timeout:90000},async()=>{
 const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-morphology-'));
 await buildFixture('tests/fixtures/dictionaryMorphology.jsx',{outfile:path.join(tmp,'app.js'),bundle:true,format:'esm',jsx:'automatic',define:{'process.env':JSON.stringify({NODE_ENV:'development'})},plugins:[{name:'client',setup(b){b.onLoad({filter:/infrastructure\/supabase\/client.ts$/},()=>({contents:'export const getSupabase=()=>window.dictionaryClient;',loader:'js'}));}}]});
 const css=await fixtureCss();
 const server=http.createServer((req,res)=>{if(req.url==='/app.js'){res.setHeader('content-type','text/javascript');res.end(fs.readFileSync(path.join(tmp,'app.js')));}else if(req.url==='/app.css')res.end(css);else res.end('<html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script></html>');});await listenFixture(server);
 const browser=await launchBrowser(process.env.STUDY_BROWSER==='webkit'?'webkit':'chromium'),errors=[];
 try{for(const [width,scenario] of [[1280,'normal'],[320,'long'],[320,'empty'],[320,'english']]){
  const context=await browser.newContext({viewport:{width,height:1000}}),p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:'+server.address().port+'/?'+(scenario==='english'?'lang=en':scenario));
  await p.locator('[data-composition-tile]').first().waitFor();assert.equal(await p.locator('[data-composition-tile]').count(),2);
  if(scenario!=='empty'){
   assert.deepEqual(await p.locator('[data-composition-overview]').allTextContents(),['向','說話']);assert.equal(await p.getByText('ad- 已發布的歷史詞源',{exact:true}).count(),0);assert.equal(await p.getByText('不可洩漏的草稿詞源').count(),0);assert.equal(await p.getByText('不屬於連結義項的概述',{exact:true}).count(),0);assert.equal(await p.getByText('其他義項的隱藏詞源').count(),0);
   assert.equal(await p.locator('[data-composition-tile]').filter({hasText:'完整單字的歷史詞源'}).count(),0);await p.locator('[data-word-concept]').waitFor();
   assert.equal(await p.getByRole('heading',{name:scenario==='english'?'Mnemonic':'記憶法',exact:true}).count(),1);
   await p.getByRole('button',{name:'Toggle embedded'}).click();await p.locator('[data-composition-tile] a').first().click();assert.match(await p.locator('output').innerText(),/dictionary.*sense/);
  }else{assert.equal(await p.locator('[data-composition-overview]').count(),0);assert.equal(await p.locator('[data-word-concept]').count(),0);assert.equal(await p.locator('[data-composition-tile] a').count(),0);}
  await p.locator('[data-segment-spelling]').first().waitFor();
  const layout=await p.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,spelling:[...document.querySelectorAll('[data-segment-spelling]')].map(e=>e.textContent).join(''),word:document.querySelector('article h1').textContent,}));
  assert.equal(layout.overflow,false);assert.equal(layout.spelling,layout.word);
  assert.deepEqual(await p.evaluate(()=>[...new Set(window.morphologyCalls)]),['00000000-0000-4000-8000-000000000001'],'target overviews use published related projection without extra target requests');
  await context.close();
 }assert.deepEqual(errors,[]);}finally{await browser.close();await closeFixture(server);fs.rmSync(tmp,{recursive:true,force:true});}
});
