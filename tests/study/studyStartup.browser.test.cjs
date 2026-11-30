const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {build}=require('esbuild'),{chromium,webkit}=require('playwright');
test('actual start button: local/cloud phases, bounded first-card data, resume, offline/reconnect, pending and remote changes',{timeout:300000},async()=>{
 const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-startup-'));
 await build({entryPoints:['tests/fixtures/studyStartup.jsx'],outfile:path.join(tmp,'app.js'),bundle:true,format:'esm',jsx:'automatic',define:{'process.env':JSON.stringify({NODE_ENV:'development'})},plugins:[{name:'isolation',setup(b){
 b.onLoad({filter:/infrastructure\/supabase\/client.ts$/},()=>({contents:'export const getSupabase=()=>window.dictionaryClient;',loader:'js'}));
 if(process.env.BASELINE)b.onLoad({filter:/(StudyRepository\.ts|StudySetView\.tsx|ScheduledStudySession\.tsx)$/},args=>({contents:fs.readFileSync(path.join(process.env.BASELINE_DIR,path.basename(args.path)),'utf8'),loader:args.path.endsWith('tsx')?'tsx':'ts'}));
 }}]});
 const css=(await require('postcss')([require('@tailwindcss/postcss')({base:root})]).process(fs.readFileSync('src/app/globals.css','utf8'),{from:path.join(root,'src/app/globals.css')})).css;
 const server=http.createServer((req,res)=>{if(req.url==='/app.js'){res.setHeader('content-type','text/javascript');res.end(fs.readFileSync(path.join(tmp,'app.js')));}else if(req.url==='/app.css')res.end(css);else res.end('<html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script></html>');});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const engine=process.env.STUDY_BROWSER==='webkit'?webkit:chromium,browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_EXECUTABLE:process.env.BROWSER_EXECUTABLE||'/usr/bin/chromium',args:engine===chromium?['--no-sandbox']:[]}),results=[],errors=[];
 // Chromium exercises every startup lifecycle; WebKit smoke coverage keeps
 // browser-specific opening, persisted resume, offline/reconnect, remote updates
 // and both large-deck opening and resume. The other large-deck operations remain
 // checked by Chromium and repository/database regression tests.
 const profile=process.env.STUDY_STARTUP_PROFILE??'full';
 if(!['full','webkit-smoke','large-benchmark'].includes(profile))throw Error('Unknown study startup profile: '+profile);
 if(profile==='webkit-smoke'&&engine!==webkit)throw Error('WebKit startup smoke profile requires STUDY_BROWSER=webkit');
 const smallScenarios=profile==='webkit-smoke'
  ? ['new','resume','offline','reconnect','remote']
  : ['new','resume','offline','reconnect','pending','remote','endless','official','cancel','preferences'];
 const largeScenarios=profile==='webkit-smoke'
  ? ['new','resume']
  : ['new','resume','reconnect','remote'];
 const scenarioMatrix=profile==='large-benchmark'?Array.from({length:3},()=>['new','resume']).flat().map(scenario=>({count:6300,scenario})):[
  ...smallScenarios.map(scenario=>({count:20,scenario})),
  ...largeScenarios.map(scenario=>({count:6300,scenario}))
 ];
 console.log('STUDY_STARTUP_PROFILE '+JSON.stringify({browser:engine===webkit?'webkit':'chromium',profile,scenarios:scenarioMatrix}));
 try{for(const {count,scenario} of scenarioMatrix){
  const context=await browser.newContext({viewport:{width:390,height:844}});if(scenario==='preferences')await context.addInitScript(()=>{window.speechCalls=[];window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};const engine=new EventTarget();Object.assign(engine,{getVoices:()=>[{name:'English',lang:'en-US',localService:true}],cancel(){},resume(){},speak:u=>{if(u.text.trim())window.speechCalls.push({text:u.text,rate:u.rate});u.onstart?.();}});Object.defineProperty(window,'speechSynthesis',{value:engine,configurable:true});});const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+server.address().port+'/?count='+count+(scenario==='new'?'':'&'+scenario)+(scenario==='reconnect'?'&offline&resume':scenario==='offline'?'&resume':''));
  const start=p.getByRole('button',{name:'開始學習',exact:true});await start.waitFor().catch(async e=>{console.error({count,scenario,errors,body:await p.locator('body').innerText()});throw e;});await p.waitForTimeout(100);
  if(scenario==='reconnect')await p.evaluate(()=>{Object.defineProperty(navigator,'onLine',{get:()=>true,configurable:true});window.dispatchEvent(new Event('online'));});
  await p.evaluate(()=>window.measureStart());await start.evaluate(b=>{b.click();b.click();});if(scenario==='cancel'){await p.locator('[data-scheduled-study]').waitFor();await p.getByRole('button',{name:'Close fixture'}).click();await p.waitForTimeout(300);const exported=await p.evaluate(()=>window.startupRepo.exportData());assert.equal(exported.events.length,0);await context.close();continue;}await p.getByRole('button',{name:'翻至答案',exact:true}).waitFor();await p.waitForFunction(()=>window.metrics.first>0);
  if(scenario==='official'){await p.locator('[data-study-card] p[lang=en]').filter({hasText:'published word'}).waitFor();await p.evaluate(()=>window.metrics.officialReady=performance.now()-window.metrics.begin);}
  const m=await p.evaluate(()=>window.metrics);results.push({count,scenario,...m});
  const state=await p.evaluate(()=>window.startupRepo.exportData());assert.equal(state.sessions.filter(s=>s.completed_at==null).length,1);if(scenario==='resume'||scenario==='offline'||scenario==='reconnect')assert.equal(state.sessions[0].id,await p.evaluate(()=>window.startupExisting));
  if(scenario==='remote')assert.ok(state.cards.some(c=>c.front==='remote published-safe text'));
  assert.equal(state.events.filter(e=>e.kind==='introduce').length,scenario==='pending'?2:1);
  const passes=scenario==='offline'?0:process.env.BASELINE?2:1;
  assert.equal(m.calls.filter(c=>c.name==='get_study_clear_times').length,passes);
  assert.equal(m.calls.filter(c=>c.name==='pull_study_changes').length,passes);
  if(!process.env.BASELINE){
   const resumed=['resume','offline','reconnect','pending'].includes(scenario);
   const reads=resumed&&!process.env.PHASE2_BEFORE?1:2;
   if(scenario!=='remote'){assert.equal(m.reads,reads);assert.equal(m.records,count*reads);}
   assert.equal(m.methods.snapshotIn?.calls??0,reads===1?0:1);
   assert.equal(m.methods.openScheduledSession.calls,1);
  }
  if(count===6300&&['new','resume'].includes(scenario)&&!process.env.BASELINE){
   await p.getByRole('button',{name:'翻至答案',exact:true}).click();
   await p.getByRole('button',{name:/^記得/}).evaluate(button=>{
    const before=window.metrics.records,started=performance.now();
    window.swapMeasurement=new Promise(resolve=>{
     const observer=new MutationObserver(()=>{
      if(document.querySelector('[data-study-card][data-side="front"]')){
       observer.disconnect();
       resolve({ms:performance.now()-started,records:window.metrics.records-before});
      }
     });
     observer.observe(document.querySelector('[data-scheduled-study]'),{subtree:true,attributes:true,childList:true});
    });
    button.click();
   });
   const swap=await p.evaluate(()=>window.swapMeasurement);
   assert.equal(swap.records,count*(process.env.PHASE2_BEFORE?2:1));
   results.at(-1).swap=swap;
  }
  if(scenario==='new'&&count===20&&!process.env.BASELINE){
   await p.evaluate(()=>{
    const repo=window.startupRepo,rate=repo.rateSession.bind(repo);
    window.ratingAttempts=[];
    repo.rateSession=async(input,...options)=>{
     window.ratingAttempts.push(input.actionId);
     const result=await rate(input,...options);
     if(window.ratingAttempts.length===1)throw new DOMException('Simulated lost result','AbortError');
     return result;
    };
   });
   await p.getByRole('button',{name:'翻至答案',exact:true}).click();
   await p.getByRole('button',{name:/^記得/}).click();
   await p.getByRole('button',{name:'翻至答案',exact:true}).waitFor();
   const attempts=await p.evaluate(()=>window.ratingAttempts);
   assert.equal(attempts.length,2);
   assert.equal(attempts[0],attempts[1]);
   const saved=await p.evaluate(()=>window.startupRepo.exportData());
   assert.equal(saved.events.filter(e=>e.kind==='review').length,1);
   assert.equal(saved.sessions[0].answers,1);
  }
  if(scenario==='preferences'){await p.evaluate(async()=>{const deck=(await window.startupRepo.exportData()).cards[0].deck_id;await window.startupRepo.saveDeckStyle(deck,{speech_rate:1.2});});let updated=false;for(let retry=0;retry<20;retry++){await p.getByRole('button',{name:'重新播放發音',exact:true}).click();updated=await p.evaluate(()=>window.speechCalls.at(-1)?.rate===1.2);if(updated)break;await p.waitForTimeout(50);}assert.equal(updated,true,'live reading preferences must refresh without changing the frozen Session');const changed=await p.evaluate(()=>window.startupRepo.exportData());for(const key of ['cards','states','events','sessions'])assert.deepEqual(changed[key],state[key],key);}
  await context.close();
 }
 assert.deepEqual(errors,[]);console.log('BROWSER_STARTUP '+JSON.stringify(results));fs.writeFileSync(path.join('/tmp',process.env.BASELINE||process.env.PHASE2_BEFORE?'nexus-browser-before.json':'nexus-browser-after.json'),JSON.stringify(results,null,2));
 }finally{await browser.close();await new Promise(r=>server.close(r));fs.rmSync(tmp,{recursive:true,force:true});}
});
