const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');const {build}=require('esbuild'),{chromium,webkit}=require('playwright');
const installReading=()=>{
   if(new URLSearchParams(location.search).get('case')==='long-word')document.addEventListener('DOMContentLoaded',()=>document.documentElement.classList.add('dark'));
   window.speechCalls=[];window.voiceMode=new URLSearchParams(location.search).get('case')?.includes('voices')?'missing':'ready';window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   const engine=new EventTarget();Object.assign(engine,{getVoices:()=>['missing','unavailable'].includes(window.voiceMode)?[]:[{name:'English',lang:'en-US',localService:true},{name:'Chinese',lang:'zh-TW',localService:true}],cancel:()=>window.speechCalls.push({kind:'cancel'}),resume:()=>{},speak:u=>{window.speechCalls.push({kind:'speak',text:u.text,rate:u.rate});window.lastUtterance=u;if(window.voiceMode==='blocked')u.onerror?.({error:'not-allowed'});else if(window.voiceMode==='unavailable')u.onerror?.({error:'language-unavailable'});else if(!['silent','speaking-no-event'].includes(window.voiceMode))u.onstart?.();}});Object.defineProperty(window,'speechSynthesis',{value:engine,configurable:true});
   window.readingCalls=0;window.readingFailure=new URLSearchParams(location.search).get('case')==='failed';window.readingDelay=new URLSearchParams(location.search).get('case')==='slow'?3500:new URLSearchParams(location.search).get('case')==='delayed'?700:0;window.readingEmpty=new URLSearchParams(location.search).get('case')==='empty';window.readingClient={auth:{getUser:async()=>({data:{user:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},rpc:async name=>{if(name!=='get_published_dictionary_entry')return{data:false};window.readingCalls++;if(new URLSearchParams(location.search).get('case')==='front-examples')await new Promise(resolve=>{window.releaseExamples=resolve;});await new Promise(r=>setTimeout(r,window.readingDelay));if(window.readingFailure)return{error:{message:'fixture unavailable'}};return{data:{entry:{id:'00000000-0000-4000-8000-000000000001',kind:'word',status:'published',headword:'preview',word_segments:window.readingEmpty?null:[{id:'00000000-0000-4000-8000-000000000101',text:'pre',hint:'預先',relation_id:null},{id:'00000000-0000-4000-8000-000000000102',text:'view',hint:'觀看',relation_id:null}]},etymologies:[],public_notes:[],derivations:window.readingEmpty?[]:[{id:'derivation',entry_id:'00000000-0000-4000-8000-000000000001',sense_id:'sense',gloss_zh_tw:'延伸預覽',sort_order:0}],examples:window.readingEmpty?[]:[{id:'example',entry_id:'00000000-0000-4000-8000-000000000001',sense_id:'sense',body:'Preview the page.',translation_zh_tw:'預覽頁面。',derivation_id:'derivation',sort_order:0}],senses:window.readingEmpty?[]:[{id:'sense',part_of_speech:'noun',gloss_zh_tw:'預覽'}],relations:window.readingEmpty?[]:[{sense_id:null,target_entry_id:'prefix',target_sense_id:'ps'},{sense_id:'sense',target_entry_id:'root',target_sense_id:'rs'}],related:[{id:'prefix',sense_id:'ps',headword:'pre-',gloss_zh_tw:'預先'},{id:'root',sense_id:'rs',headword:'view',gloss_zh_tw:'觀看'}],learning_notes:window.readingEmpty?[]:[{kind:'core_concept',sense_id:null,body:'預先觀看。'}]}};}};
  };
test('2A: real Session, speech lifecycle, non-blocking front-prefetched back content, saved preferences and safe degradation on desktop/tablet/phone',{timeout:120000},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-reading-')),root=path.resolve(__dirname,'../..');
 await build({entryPoints:['tests/fixtures/studyReading.jsx'],outfile:path.join(tmp,'fixture.js'),bundle:true,format:'esm',jsx:'automatic',define:{'process.env':JSON.stringify({NODE_ENV:'development'})},plugins:[{name:'client',setup(b){b.onLoad({filter:/infrastructure[\\/]supabase[\\/]client\.ts$/},()=>({contents:'export const getSupabase=()=>window.readingClient;export const isSupabaseConfigured=()=>true;',loader:'js'}));}}]});
 const css=(await require('postcss')([require('@tailwindcss/postcss')({base:root})]).process(fs.readFileSync('src/app/globals.css','utf8'),{from:path.join(root,'src/app/globals.css')})).css;
 const server=http.createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('content-type','application/javascript');res.end(fs.readFileSync(path.join(tmp,'fixture.js')));}else if(req.url==='/fixture.css')res.end(css);else res.end('<html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>');});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const engine=process.env.STUDY_BROWSER==='webkit'?webkit:chromium;const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_EXECUTABLE:process.env.BROWSER_EXECUTABLE,args:engine===chromium?['--no-sandbox']:[]}),errors=[];
 try{for(const width of [1280,820,320]){
  const context=await browser.newContext({viewport:{width,height:1000},hasTouch:width<900,isMobile:width===320});await context.addInitScript(installReading);const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);
  const assertLayout=async()=>{const layout=await page.evaluate(()=>{const card=document.querySelector('[data-study-card]'),r=el=>{const b=el.getBoundingClientRect();return{x:b.x,y:b.y,w:b.width,h:b.height,bottom:b.bottom};};return{notice:r(card.querySelector('[role=status]')),word:r(card.querySelector('p[lang=en]')),answer:r(card.querySelector('p[lang=zh]')),buttons:[...document.querySelectorAll('button')].filter(b=>/^(忘記|記得)/.test(b.textContent)).map(r),overflow:document.documentElement.scrollWidth>innerWidth};});assert.equal(layout.buttons.length,2);for(const b of layout.buttons){assert.ok(Math.abs(b.y-layout.buttons[0].y)<1);assert.ok(Math.abs(b.w-layout.buttons[0].w)<1);assert.ok(b.h>=44);}assert.ok(layout.notice.bottom<=layout.word.y+1);assert.ok(layout.word.bottom<=layout.answer.y);assert.equal(layout.overflow,false);};
  const speaks=()=>page.evaluate(()=>window.speechCalls.filter(c=>c.kind==='speak'));const show=()=>page.getByRole('button',{name:'翻至答案',exact:true});const replay=()=>page.getByRole('button',{name:'重新播放發音',exact:true});
  await show().waitFor();await page.waitForFunction(()=>window.speechCalls.some(c=>c.kind==='speak'));assert.deepEqual(await speaks(),[{kind:'speak',text:'preview',rate:.9}]);assert.equal(await page.getByText('預覽',{exact:true}).count(),0);await page.waitForFunction(()=>window.readingCalls===1);
  const frontGeometry=await page.evaluate(()=>{
    const card=document.querySelector('[data-study-card]').getBoundingClientRect(),space=document.querySelector('[data-study-card-space]').getBoundingClientRect();
    const word=document.querySelector('[data-study-card] p[lang=en]').getBoundingClientRect(),audio=document.querySelector('[data-card-audio] button').getBoundingClientRect();
    return {wordCenter:Math.abs(word.x+word.width/2-card.x-card.width/2),center:Math.abs(card.y+card.height/2-space.y-space.height/2),align:Math.abs(word.y+word.height/2-audio.y-audio.height/2)};
  });assert.ok(frontGeometry.center<2,JSON.stringify(frontGeometry));assert.ok(frontGeometry.align<2,JSON.stringify(frontGeometry));assert.ok(frontGeometry.wordCenter<1,JSON.stringify(frontGeometry));
  // Tablet verifies the layout and basic reveal interaction; full speech,
  // offline and persistence journeys run on desktop and narrow phone widths.
  if(width===820){
   await show().click();
   await page.getByRole('region',{name:'衍生與例句'}).waitFor();
   assert.equal(await page.getByRole('button',{name:/^模糊/}).count(),0);for(const rating of ['忘記','記得'])assert.equal(await page.getByRole('button',{name:new RegExp('^'+rating)}).count(),1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.setViewportSize({width:1024,height:600});
   await page.waitForTimeout(100);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   const centered=await page.evaluate(()=>{const card=document.querySelector('[data-study-card]').getBoundingClientRect(),space=document.querySelector('[data-study-card-space]').getBoundingClientRect();return Math.abs(card.y+card.height/2-space.y-space.height/2);});
   assert.ok(centered<2);
   await context.close();
   continue;
  }
  if(width===1280){await page.evaluate(()=>{window.voiceMode='speaking-no-event';window.speechSynthesis.speaking=true;});await replay().click();await page.waitForTimeout(8200);assert.equal(await page.getByText('語音播放失敗或未啟動，請按「重新播放發音」重試。',{exact:true}).count(),0);await page.evaluate(()=>{window.voiceMode='ready';window.speechSynthesis.speaking=false;window.speechCalls.splice(window.speechCalls.findLastIndex(call=>call.kind==='speak'),1);});}
  const before=await page.evaluate(()=>window.readingRepo.exportData());await page.getByRole('button',{name:'Rerender 0',exact:true}).click();await show().click();await page.getByRole('region',{name:'衍生與例句'}).waitFor({timeout:5000}).catch(async e=>{console.error(await page.evaluate(()=>({body:document.body.innerText,calls:window.readingCalls})),errors);throw e;});const aligned=await page.evaluate(()=>{
    const spelling=document.querySelector('[data-segment-spelling]').getBoundingClientRect();
    const audio=document.querySelector('[data-card-audio] button').getBoundingClientRect();
    const card=document.querySelector('[data-study-card]').getBoundingClientRect();
    const space=document.querySelector('[data-study-card-space]').getBoundingClientRect();
    return {delta:Math.abs(spelling.y+spelling.height/2-audio.y-audio.height/2),center:Math.abs(card.y+card.height/2-space.y-space.height/2)};
  });assert.ok(aligned.delta<5,JSON.stringify(aligned));assert.ok(aligned.center<2,JSON.stringify(aligned));
  const annotated=page.locator('[data-word-annotation]');await annotated.waitFor();assert.match(await annotated.innerText(),/pre/);assert.match(await annotated.innerText(),/view/);assert.match(await annotated.innerText(),/預先/);assert.match(await annotated.innerText(),/觀看/);assert.equal((await speaks()).length,1);await page.getByRole('button',{name:'Rerender 1',exact:true}).click();assert.equal(await page.evaluate(()=>window.readingCalls),1);await replay().click();assert.equal((await speaks()).length,2);const after=await page.evaluate(()=>window.readingRepo.exportData());for(const key of ['cards','states','events','sessions'])assert.deepEqual(after[key],before[key],key);
  await page.getByRole('button',{name:'翻回題目',exact:true}).focus();await page.keyboard.press('Space');await show().waitFor();assert.equal(await page.getByRole('button',{name:/^記得/}).count(),0);await page.keyboard.press('Enter');await page.getByRole('button',{name:'翻回題目',exact:true}).waitFor();assert.equal((await speaks()).length,2);
  await page.getByRole('button',{name:/^記得/}).click();await show().waitFor();await page.waitForFunction(()=>window.speechCalls.some(c=>c.text==='review'));assert.equal(await page.getByRole('region',{name:'衍生與例句'}).count(),0);const calls=await page.evaluate(()=>window.speechCalls);const next=calls.findIndex(c=>c.text==='review');assert.equal(calls[next-1].kind,'cancel');
  await page.getByRole('button',{name:'Manage',exact:true}).click();assert.equal((await page.evaluate(()=>window.speechCalls)).at(-1).kind,'cancel');await page.getByLabel('自動發音',{exact:true}).click();await page.waitForFunction(async()=> (await window.readingRepo.styleForDeck(window.readingDeck)).style.auto_speech===false);await page.getByLabel('語速',{exact:true}).fill('1.2');await page.getByLabel('語速',{exact:true}).blur();await page.waitForFunction(async()=> (await window.readingRepo.styleForDeck(window.readingDeck)).style.speech_rate===1.2);
  const count=(await speaks()).length;await page.getByRole('button',{name:'Session',exact:true}).click();await show().waitFor();await page.waitForTimeout(100);assert.equal((await speaks()).length,count);await replay().click();assert.equal((await speaks()).at(-1).rate,1.2);
  await page.getByRole('button',{name:'Close',exact:true}).click();assert.equal((await page.evaluate(()=>window.speechCalls)).at(-1).kind,'cancel');await page.reload();await show().waitFor();await page.waitForTimeout(100);assert.equal((await speaks()).length,0);await context.setOffline(true);await replay().click();assert.equal((await speaks()).at(-1).rate,1.2);await context.setOffline(false);
  await page.evaluate(()=>window.voiceMode='blocked');await replay().click();await page.getByText('瀏覽器限制了語音播放，請手動按「重新播放發音」啟動。',{exact:true}).waitFor();assert.equal(await show().isEnabled(),true);await page.evaluate(()=>window.voiceMode='silent');await replay().click();await page.getByText('語音播放失敗或未啟動，請按「重新播放發音」重試。',{exact:true}).waitFor();await page.waitForTimeout(100);assert.equal(await show().isEnabled(),true);
  await page.evaluate(()=>window.voiceMode='unavailable');await replay().click();await page.getByText('語音引擎無法提供英文，請啟用或安裝英文語音後重試。',{exact:true}).waitFor();await show().click();await assertLayout();await page.getByRole('button',{name:'翻回題目',exact:true}).click();await page.evaluate(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined,configurable:true}));await replay().click();await page.getByText('此瀏覽器不支援語音，仍可正常學習。',{exact:true}).waitFor();await show().click();assert.equal(await page.getByRole('region',{name:'衍生與例句'}).count(),0);assert.equal(await page.getByRole('button',{name:/^記得/}).isEnabled(),true);await assertLayout();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await context.close();
 }
 for(const scenario of ['failed','empty','delayed','slow','front-examples','fuzzy-examples','window','offline','chinese','unlinked','long-word','accomplishment','late-voices','poll-voices']){
  const context=await browser.newContext(['long-word','accomplishment','front-examples'].includes(scenario)?{viewport:{width:320,height:660},colorScheme:'dark',isMobile:true,hasTouch:true}:{});await context.addInitScript(installReading);const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'?case='+scenario);
  const show=page.getByRole('button',{name:'翻至答案',exact:true});await show.waitFor();
  if(scenario==='window'){
   await page.waitForFunction(()=>window.readingCalls===3);await page.waitForTimeout(200);
   assert.equal(await page.evaluate(()=>window.readingCalls),3,'only current and two successors are read');
   await show.click();await page.getByRole('region',{name:'衍生與例句'}).waitFor();
   assert.equal(await page.evaluate(()=>window.readingCalls),3,'reveal reuses the prefetched detail');
   await page.evaluate(()=>{
    window.backDisappeared=false;
    window.detailObserver=new MutationObserver(()=>{if(!document.querySelector('[data-study-dictionary-back]'))window.backDisappeared=true;});
    window.detailObserver.observe(document.querySelector('[data-study-card]'),{childList:true,subtree:true});
    window.dispatchEvent(new Event('nexus-dictionary-invalidated'));
   });
   await page.waitForFunction(()=>window.readingCalls===6);await page.waitForTimeout(100);
   assert.equal(await page.evaluate(()=>window.backDisappeared),false,'background refresh never clears the visible back');
   await page.evaluate(()=>window.detailObserver.disconnect());
   await context.close();continue;
  }
  if(scenario.includes('voices')){await page.getByText('正在準備語音引擎…',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.speechCalls.filter(c=>c.kind==='speak').length),0);await page.evaluate(scenario=>{window.voiceMode='ready';if(scenario==='late-voices')window.speechSynthesis.dispatchEvent(new Event('voiceschanged'));},scenario);await page.waitForFunction(()=>window.speechCalls.filter(c=>c.kind==='speak').length===1);await page.evaluate(()=>window.speechSynthesis.dispatchEvent(new Event('voiceschanged')));await page.getByRole('button',{name:'Rerender 0',exact:true}).click();assert.equal(await page.evaluate(()=>window.speechCalls.filter(c=>c.kind==='speak').length),1);await context.close();continue;}
  if(scenario==='chinese'){await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.speechCalls.filter(c=>c.kind==='speak').length),0);}

  const card=page.locator('[data-study-card]');
  if(scenario==='fuzzy-examples'){
   await page.waitForFunction(()=>window.readingCalls===1);
   assert.equal(await card.locator('[data-study-front-examples]').count(),0);
   await show.click();
   await card.getByText('預覽頁面。',{exact:true}).waitFor();
   await context.close();continue;
  }
  if(scenario==='front-examples'){
   await page.waitForFunction(()=>typeof window.releaseExamples==='function');
   const word=card.locator('p[lang=en]'),position=await word.boundingBox();
   const examples=card.locator('[data-study-front-examples]');
   assert.equal(await examples.count(),0);
   await page.evaluate(()=>window.releaseExamples());
   await examples.waitFor();
   assert.equal(await examples.innerText(),'Preview the page.');
   assert.equal(await card.getByText('預覽頁面。',{exact:true}).count(),0);
   assert.equal(await card.getByText('延伸預覽',{exact:true}).count(),0);
   assert.deepEqual(await word.boundingBox(),position);
   assert.ok((await examples.boundingBox()).y>=position.y+position.height);
   await show.click();
   assert.equal(await examples.count(),0);
   await card.getByText('預覽頁面。',{exact:true}).waitFor();
   await context.close();continue;
  }
  if(['long-word','accomplishment'].includes(scenario)){
   const checkSingleWord=async()=>{
    const geometry=await card.evaluate(async el=>{
     const read=()=>{
     const box=el.getBoundingClientRect(),word=el.querySelector('p[lang=en]'),audio=el.querySelector('[data-card-audio] button');
     const line=word.getBoundingClientRect();
     const range=document.createRange();range.selectNodeContents(word);
     const text=range.getBoundingClientRect();
     return {center:Math.abs(line.x+line.width/2-box.x-box.width/2), lines:range.getClientRects().length,
       fits:text.width<=line.width+0.5, separated:text.right<=audio.getBoundingClientRect().left,
       audioFits:audio.getBoundingClientRect().right<=box.right};
    };
     let g=read();
     const deadline=performance.now()+2500;
     while(!(g.center<1&&g.lines===1&&g.fits&&g.separated&&g.audioFits)&&performance.now()<deadline){
      await new Promise(requestAnimationFrame);
      g=read();
     }
     return g;
    });
    assert.ok(geometry.center<1&&geometry.lines===1&&geometry.fits&&geometry.separated&&geometry.audioFits,JSON.stringify(geometry));
   };
   await checkSingleWord();
   await page.setViewportSize({width:390,height:740});
   await checkSingleWord();
   await page.setViewportSize({width:320,height:660});
   await checkSingleWord();
  }
  if(scenario==='slow'||scenario==='delayed'){
   const geometry=await card.boundingBox();
   const result=await card.evaluate(el=>{
    const button=el.querySelector('button');
    button.click();
    return new Promise(resolve=>requestAnimationFrame(()=>resolve({same:el.isConnected&&button===el.querySelector('button'),side:el.dataset.side,calls:window.readingCalls})));
   });
   assert.equal(result.same,true);
   assert.equal(result.side,'back','answer is available on the next frame');
   assert.equal(await page.getByRole('region',{name:'衍生與例句'}).count(),0);
   assert.deepEqual(await card.boundingBox(),geometry,'flipping preserves the card bounds');
   const answer=await card.locator('p[lang=zh]').boundingBox();
   await page.getByRole('region',{name:'衍生與例句'}).waitFor();
   assert.deepEqual(await card.locator('p[lang=zh]').boundingBox(),answer,'late public detail preserves the answer position');
   assert.deepEqual(await card.boundingBox(),geometry);
   for(let i=0;i<4;i++){
    await card.locator('button[aria-pressed]').evaluate(button=>button.click());
    await page.waitForFunction(side=>document.querySelector('[data-study-card]').dataset.side===side,i%2===0?'front':'back');
   }
   assert.equal(await page.evaluate(()=>window.readingCalls),result.calls);
   await page.getByRole('button',{name:/^記得/}).evaluate(button=>{button.click();button.click();});
   await show.waitFor();
   assert.equal(await page.evaluate(async()=> (await window.readingRepo.exportData()).events.filter(event=>event.kind==='review').length),1);
   assert.equal(await page.getByRole('region',{name:'衍生與例句'}).count(),0);
   await context.close();continue;
  }
  await show.click();
  if(scenario==='offline'){
   await page.getByRole('region',{name:'衍生與例句'}).waitFor();const count=await page.evaluate(()=>window.readingCalls);await page.getByRole('button',{name:'Manage',exact:true}).click();await context.setOffline(true);await page.getByRole('button',{name:'Session',exact:true}).click();await show.click();await page.getByRole('region',{name:'衍生與例句'}).waitFor();assert.equal(await page.evaluate(()=>window.readingCalls),count);
  }else{
   await page.waitForTimeout(150);assert.equal(await page.getByRole('region',{name:'衍生與例句'}).count(),0);assert.equal(await page.getByRole('button',{name:/^記得/}).isEnabled(),true);if(scenario==='unlinked')assert.equal(await page.evaluate(()=>window.readingCalls),0);
  }
  await context.close();
 }
 assert.deepEqual(errors,[]);}finally{await browser.close();await new Promise(r=>server.close(r));fs.rmSync(tmp,{recursive:true,force:true});}
});
