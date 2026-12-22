const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http');
const { build } = require('esbuild'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..');
test('learning home: actual IDB and study session, responsive layout, preview quota, account deck preferences and offline use on the unified home', { timeout: 120000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-learning-home-'));
  await build({ entryPoints: ['tests/fixtures/learningHome.jsx'], outfile: path.join(tmp, 'fixture.js'), format: 'esm', bundle: true, jsx: 'automatic', define: { 'process.env': JSON.stringify({ NODE_ENV: 'development' }) }, plugins: [{ name: 'isolated', setup(b) {
    b.onLoad({ filter: /infrastructure[\\/]supabase[\\/]client\.ts$/ }, () => ({ contents: 'export const getSupabase=()=>null;export const isSupabaseConfigured=()=>false;', loader: 'js' }));
    b.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `import React from ${JSON.stringify(path.join(root, 'node_modules/react/index.js'))};export default function Link(p){return React.createElement('a',p)}`, loader: 'js', resolveDir: root }));
  } }] });
  const css = (await require('postcss')([require('@tailwindcss/postcss')({ base: root })]).process(fs.readFileSync('src/app/globals.css', 'utf8'), { from: path.join(root, 'src/app/globals.css') })).css;
  const server = http.createServer((req, res) => { if (req.url === '/fixture.js') { res.setHeader('content-type', 'application/javascript'); res.end(fs.readFileSync(path.join(tmp, 'fixture.js'))); } else if (req.url === '/fixture.css') res.end(css); else res.end('<html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, args: ['--no-sandbox'] }), errors = [];
  try {
    for (const width of [1280,820,320]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, isMobile: width < 500, hasTouch: width < 900 }), page = await context.newPage();
      page.on('pageerror', e => errors.push(e.message)); await page.goto('http://127.0.0.1:' + server.address().port);
      const home=page.locator('[data-learning-home]');
      await home.waitFor();
      assert.equal(await page.getByLabel('切換首頁', { exact: true }).count(),0);
      const choose=async title=>{await page.getByRole('button',{name:'切換學習組',exact:true}).click();await page.getByRole('dialog').getByRole('radio',{name:title,exact:true}).check();await page.getByRole('dialog').getByRole('button',{name:'關閉',exact:true}).click();};
      await choose('English words');await page.getByText('新卡 2｜學習中 0｜待複習 0',{exact:true}).waitFor();
      assert.equal(await page.evaluate(async()=>{const pages=await window.homeStorage.listPages();return(await window.homeStorage.getStudyRepository().readDeck(pages.find(p=>p.title==='English words').id,true)).events.length;}),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const safeArea=await context.newCDPSession(page);let inset=0;
      try{await safeArea.send('Emulation.setSafeAreaInsets',{insets:{bottom:24}});inset=24;}catch{console.log('SAFE_AREA: browser override unavailable; real-device check remains required');}
      for(const height of [1000,480,320]){
        await page.setViewportSize({width,height});
        const geometry=await page.evaluate(()=>{const section=document.querySelector('[data-learning-home]'),main=section.closest('main'),row=section.querySelector('div.flex'),buttons=Array.from(row.children).map(e=>e.getBoundingClientRect()),box=main.getBoundingClientRect(),style=getComputedStyle(main);return{gap:box.bottom-buttons[1].bottom,padding:parseFloat(style.paddingBottom),y:buttons.map(b=>b.y+b.height/2),overflow:document.documentElement.scrollWidth>innerWidth,scroll:main.scrollHeight>main.clientHeight};});
        assert.ok(Math.abs(geometry.gap-geometry.padding)<2,JSON.stringify(geometry));assert.ok(geometry.padding>=(width>=640?32:24)+inset);assert.ok(Math.max(...geometry.y)-Math.min(...geometry.y)<2);assert.equal(geometry.overflow,false);assert.equal(geometry.scroll,false);
      }
      if(inset)await safeArea.send('Emulation.setSafeAreaInsets',{insets:{bottom:0}});await safeArea.detach();
      await page.setViewportSize({width,height:1000});
      const deckTrigger=page.getByRole('button',{name:'切換學習組',exact:true}),calendarTrigger=page.getByRole('button',{name:'日曆與待辦',exact:true});
      await deckTrigger.click();let panel=page.getByRole('dialog');await panel.getByRole('radio',{name:'English words',exact:true}).waitFor();await page.mouse.click(3,3);await panel.waitFor({state:'detached'});assert.equal(await deckTrigger.evaluate(el=>document.activeElement===el),true);
      await calendarTrigger.click();panel=page.getByRole('dialog');await panel.getByRole('button',{name:'Task 3',exact:true}).waitFor();assert.equal(await panel.getByRole('button',{name:'關閉',exact:true}).count(),1);assert.equal(await panel.getByRole('button',{name:'關閉',exact:true}).innerText(),'');await panel.getByRole('button',{name:'生活',exact:true}).waitFor();
      const selected=await panel.locator('div[aria-label="日曆與待辦"] button').last().getAttribute('aria-label');await panel.getByRole('button',{name:selected,exact:true}).click();const chosen=await panel.locator('h3').innerText();await page.mouse.click(3,3);await panel.waitFor({state:'detached'});assert.equal(await calendarTrigger.evaluate(el=>document.activeElement===el),true);await calendarTrigger.click();panel=page.getByRole('dialog');assert.equal(await panel.locator('h3').innerText(),chosen);await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});assert.equal(await calendarTrigger.evaluate(el=>document.activeElement===el),true);

      await calendarTrigger.click();await page.getByRole('dialog').getByRole('button',{name:'生活',exact:true}).click();await page.getByRole('heading',{name:'行事曆',exact:true}).waitFor();assert.equal(await page.getByRole('tab',{name:'行事曆',exact:true,includeHidden:true}).getAttribute('aria-selected'),'true');assert.match(await page.locator('.life-month-cell[data-selected=true] [data-calendar-day]').getAttribute('aria-label'),new RegExp('^'+chosen+' · '));assert.equal(await page.evaluate(()=>new Date(window.openedHomeLifeDate).toLocaleDateString('zh-TW')),chosen);await page.getByRole('button',{name:'Nexus Home',exact:true}).click();
      await page.reload();await home.waitFor();await page.getByText('新卡 2｜學習中 0｜待複習 0',{exact:true}).waitFor();
      await context.setOffline(true);await page.getByRole('button',{name:'開始學習',exact:true}).click();await page.getByRole('button',{name:'翻至答案',exact:true}).waitFor();
      const session=await page.evaluate(async()=>{const pages=await window.homeStorage.listPages();return window.homeStorage.getStudyRepository().readDeck(pages.find(p=>p.title==='English words').id,true);});
      assert.equal(session.sessions.length,1);assert.equal(session.events.filter(e=>e.kind==='introduce').length,1);
      await page.getByRole('button',{name:'Nexus Home',exact:true}).click();
      await page.getByText('新卡 1｜學習中 1｜待複習 0',{exact:true}).waitFor();
      await choose('Other words');
      await page.getByText('新卡 1｜學習中 0｜待複習 0',{exact:true}).waitFor();
      await page.getByRole('button',{name:'切換學習組',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'管理 Other words',exact:true}).click();await page.getByLabel('一般卡（新卡／複習卡） · 忘記',{exact:true}).waitFor();assert.equal(await page.getByRole('table',{name:'單字列表',exact:true}).count(),0);await page.getByRole('button',{name:/^查看字卡/}).click();await page.getByRole('table',{name:'單字列表',exact:true}).waitFor();
      await page.getByRole('button',{name:'Nexus Home',exact:true}).click();await choose('English words');await page.getByRole('button',{name:'開始學習',exact:true}).click();await page.getByRole('button',{name:'翻至答案',exact:true}).waitFor();
      const resumed=await page.evaluate(async()=>{const pages=await window.homeStorage.listPages();return window.homeStorage.getStudyRepository().readDeck(pages.find(p=>p.title==='English words').id,true);});
      assert.equal(resumed.sessions[0].id,session.sessions[0].id);assert.equal(resumed.events.filter(e=>e.kind==='introduce').length,1);
      await page.getByRole('button',{name:'Nexus Home',exact:true}).click();
      await choose('Other words');
      const verifyDeck=async title=>{await deckTrigger.click();const picker=page.getByRole('dialog');const option=picker.getByRole('radio',{name:title,exact:true});await option.waitFor();assert.equal(await option.isChecked(),true);await picker.getByRole('button',{name:'關閉',exact:true}).click();};
      await context.setOffline(false);await page.reload();await verifyDeck('Other words');
      await page.evaluate(()=>window.switchOwner('home-account-b'));await choose('B English words');await verifyDeck('B English words');
      assert.notEqual(await page.evaluate(()=>localStorage.getItem('nexus-home:home-account-a')),await page.evaluate(()=>localStorage.getItem('nexus-home:home-account-b')));
      await page.evaluate(()=>window.switchOwner('home-account-a'));await verifyDeck('Other words');
      if(width===320){
        await choose('Empty set');await page.getByText('學習組尚無字卡，請進入管理字卡新增。',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'開始學習',exact:true}).isDisabled(),true);
        await page.evaluate(()=>window.failHomeRead());await page.getByRole('alert').waitFor();await page.evaluate(()=>window.restoreHomeRead());await page.getByRole('button',{name:'重試',exact:true}).click();await page.getByRole('alert').waitFor({state:'hidden'});
        await page.evaluate(()=>window.switchOwner('home-account-c'));await page.waitForFunction(()=>window.homeStorage.getWorkspaceOwner()==='home-account-c');
        await page.getByRole('button',{name:'切換學習組',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'新增學習組'}).click();assert.equal(await page.evaluate(()=>window.studySetsOpened),true);await page.keyboard.press('Escape');
        await page.evaluate(()=>window.switchOwner('home-account-a'));await verifyDeck('Empty set');await page.evaluate(()=>{const write=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key.startsWith('nexus-home:'))throw Error('blocked');return write.call(this,key,value);};});await choose('Other words');await page.getByRole('status').waitFor();
      }
      await context.setOffline(false); await context.close();
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); fs.rmSync(tmp, { recursive: true, force: true }); }
});
