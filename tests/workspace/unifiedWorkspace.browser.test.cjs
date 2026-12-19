const { navigateLife } = require("../life/navigation.cjs");
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  http = require("node:http");
const { build } = require("esbuild"),
  { chromium, webkit } = require("playwright");
const root = path.resolve(__dirname, "../..").replaceAll('\\', '/');
async function until(page, predicate, arg) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (await page.evaluate(predicate, arg)) return;
    await page.waitForTimeout(25);
  }
  throw Error("Timed out waiting for persisted workspace state");
}

test(
  process.env.NEXUS_SAVE_ONLY ? "actual workspace: slow/failed saves, retry, newer edits and split-pane isolation" : process.env.NEXUS_SYNC_ONLY ? "actual workspace auth: token refresh and dictionary navigation reuse sync engine at four sizes" : "actual shared workspace: overlay/focus/footer at four sizes, settings, tools, Web navigation, collection menus and dictionary union/pagination",
  { timeout: 180000 },
  async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-ui-"));
    await build({
      entryPoints: ["tests/fixtures/unifiedWorkspace.jsx"],
      outfile: path.join(tmp, "fixture.js"),
      bundle: true,
      format: "esm",
      loader: { ".woff2": "dataurl", ".woff": "dataurl", ".ttf": "dataurl" },
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"test"' },
      plugins: [
        {
          name: "isolated-services",
          setup(b) {
            if(process.env.NEXUS_INTERFACE)b.onLoad({filter:/fixtures[\\/]unifiedWorkspace\.jsx$/},args=>{let text=fs.readFileSync(args.path,'utf8');text=text.replace('window.fixtureStorage = storage;',`const parent=(await storage.listPages()).find(p=>p.title==='Sample note');if(!(await storage.listPages()).some(p=>p.title==='Nested note')){await storage.savePage({...parent,folder:'Original folder'});await storage.createPage({kind:'note',title:'Nested note',parent_id:parent.id});}window.fixtureStorage = storage;`);return{contents:text,loader:'jsx'};});
            if(process.env.NEXUS_LIFE)b.onLoad({filter:/fixtures[\\/]unifiedWorkspace\.jsx$/},args=>{
              let text=fs.readFileSync(args.path,'utf8');
              text=text.replace('window.fixtureStorage = storage;',`const today=new Date();today.setHours(0,0,0,0);const tomorrow=new Date(today);tomorrow.setDate(tomorrow.getDate()+1);
              for(const [title,date,completed] of [['Life today',today.getTime(),false],['Life done',today.getTime()+3600000,true],['Life future',tomorrow.getTime(),false],['Life undated',null,false]])if(!(await storage.listPages()).some(p=>p.title===title))await storage.createPage({title,kind:'todo',due_date:date,completed});
              window.fixtureStorage = storage;`);
              return{contents:text,loader:'jsx'};
            });
            if(process.env.NEXUS_DECK_MANAGEMENT)b.onLoad({filter:/fixtures[\\/]unifiedWorkspace\.jsx$/},args=>{
              let text=fs.readFileSync(args.path,'utf8');
              text=text.replace('window.fixtureStorage = storage;',`const repo=storage.getStudyRepository();
              let other=(await storage.listPages()).find(p=>p.title==='Other study');
              if(!other){other=await storage.createPage({kind:'study_set',title:'Other study'});await repo.ensureDeck(other);await repo.addCards(other.id,[{front:'other',back:'其他'}]);}
              const primary=(await storage.listPages()).find(p=>p.title==='Sample study_set');
              if(!(await repo.listStyles()).some(s=>s.id==='study-style:shared-fixture')){const current=await repo.styleForDeck(primary.id);const shared={...current.style,id:'study-style:shared-fixture',name:'Legacy shared',new_limit:2,review_limit:2,study_mode:'endless'};await repo.saveStyle(shared);await repo.assignStyle(primary.id,shared.id);await repo.assignStyle(other.id,shared.id);}
              window.mainDeckId=primary.id;window.otherDeckId=other.id;
              window.switchFixtureAccount=next=>{storage.setWorkspaceOwner(next);session.user=next?{id:next,email:next+'@example.invalid'}:null;for(const cb of window.authListeners)cb(next?'SIGNED_IN':'SIGNED_OUT',next?session:null);};
              window.fixtureStorage = storage;`);
              return {contents:text,loader:'jsx'};
            });
            if (process.env.NEXUS_NAV_PERF) {
              b.onLoad({filter:/components[\\/]NexusApp\.tsx$/}, async args => {
                let text=process.env.NEXUS_PERF_BASELINE?require('node:child_process').execFileSync('git',['show','c776a1b:src/components/NexusApp.tsx'],{encoding:'utf8'}):fs.readFileSync(args.path,'utf8');
                text=text.replace('const flushSave = useCallback(async (pageToSave: Page) => {','const flushSave = useCallback(async (pageToSave: Page) => { const __start=performance.now();try {');
                text=text.replace('}, [storageRef]);\n  const commitCharacterData','} finally { window.navMetrics.flush.push(performance.now()-__start); } }, [storageRef]);\n  const commitCharacterData');
                return {contents:text,loader:'tsx'};
              });
              if(process.env.NEXUS_PERF_BASELINE)b.onLoad({filter:/[\\/]src[\\/].*\.(ts|tsx)$/},args=>{
                const file=path.relative(root,args.path).replaceAll('\\','/');
                if(!['src/components/HomeScreen.tsx','src/components/Sidebar.tsx','src/components/SettingsDialog.tsx','src/features/study/StudyRepository.ts','src/features/study/scheduledStudy.ts','src/features/study/components/StudySetView.tsx','src/features/study/components/StudyHomeOverview.tsx','src/features/study/components/StudyPreferences.tsx','src/lib/i18n.ts'].includes(file))return null;
                return {contents:require('node:child_process').execFileSync('git',['show','c776a1b:'+file],{encoding:'utf8'}),loader:file.endsWith('tsx')?'tsx':'ts'};
              });
              b.onLoad({filter:/fixtures[\\/]unifiedWorkspace\.jsx$/}, async args => {
                let text=fs.readFileSync(args.path,'utf8');
                text=text.replace('const originalSave = IndexedDBAdapter.prototype.savePage;',`window.navMetrics={flush:[],reads:[],renders:[]};
                const proto=Object.getPrototypeOf(storage.getStudyRepository());
                for(const name of ['ensureDeck','readDeck','readScheduledDeck']){const original=proto[name];proto[name]=async function(...args){const start=performance.now();try{return await original.apply(this,args);}finally{window.navMetrics.reads.push({name,ms:performance.now()-start});}};}
                const originalSave = IndexedDBAdapter.prototype.savePage;`);
                text=text.replace('<>\n    <WorkspaceRoot>','<React.Profiler id="workspace" onRender={(id,phase,duration)=>window.navMetrics.renders.push({phase,ms:duration})}>\n    <WorkspaceRoot>').replace('</>,','</React.Profiler>,');
                return {contents:text,loader:'jsx'};
              });
            }
            b.onLoad(
              { filter: /infrastructure[\\/]supabase[\\/]client\.ts$/ },
              () => ({
                contents:
                  "export const getSupabase=()=>window.dictionaryClient;export const isSupabaseConfigured=()=>true;",
                loader: "js",
              }),
            );
            b.onLoad(
              { filter: /infrastructure[\\/]sync[\\/]syncEngine\.ts$/ },
              () => ({
                contents:
                  "export class SyncEngine { constructor(){window.engineCount=(window.engineCount||0)+1;}subscribe(){}setOnRemoteChange(cb){window.remoteRefresh=cb;}async fullSync(){}startRealtime(){}destroy(){}pushPage(){}pushPages(){}flushPendingWorkspaceChanges(){} }",
                loader: "js",
              }),
            );
            b.onResolve({ filter: /^next\/link$/ }, () => ({
              path: "link",
              namespace: "mock",
            }));
            b.onLoad({ filter: /link/, namespace: "mock" }, () => ({
              contents: `import React from '${root}/node_modules/react/index.js';export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}`,
              loader: "jsx",
              resolveDir: root,
            }));
            b.onResolve({ filter: /^next\/navigation$/ }, () => ({
              path: "navigation",
              namespace: "mock",
            }));
            b.onLoad({ filter: /navigation/, namespace: "mock" }, () => ({
              contents: `import {useSyncExternalStore} from '${root}/node_modules/react/index.js';const subscribe=cb=>{window.addEventListener('fixture-nav',cb);return()=>window.removeEventListener('fixture-nav',cb)};const go=href=>{history.pushState(null,'',href);window.dispatchEvent(new Event('fixture-nav'));};export function usePathname(){return useSyncExternalStore(subscribe,()=>location.pathname)}export const useRouter=()=>({push:go,replace:go});export const useSearchParams=()=>new URLSearchParams(location.search);`,
              loader: "js",
              resolveDir: root,
            }));
          },
        },
      ],
    });
    const css = (
      await require("postcss")([
        require("@tailwindcss/postcss")({ base: root }),
      ]).process(fs.readFileSync("src/app/globals.css", "utf8"), {
        from: path.join(root, "src/app/globals.css"),
      })
    ).css;
    const server = http.createServer((req, res) => {
      if (req.url === "/fixture.js") {
        res.setHeader("content-type", "text/javascript");
        res.end(fs.readFileSync(path.join(tmp, "fixture.js")));
      } else if (req.url === "/fixture.css") res.end(css);
      else
        res.end(
          '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>',
        );
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const browser = await (process.env.STUDY_BROWSER==='webkit'?webkit:chromium).launch({
      headless: true,
      executablePath: process.env.STUDY_BROWSER==='webkit'?undefined:process.env.BROWSER_EXECUTABLE || "/usr/bin/chromium",
      args: process.env.STUDY_BROWSER==='webkit'?[]:["--no-sandbox"],
    });
    const errors = [];
    try {
      // Keep the full responsive matrix for the main integration run. Stage A
      // adds cross-browser coverage; avoid replaying every Chromium viewport
      // in WebKit when desktop and narrow mobile cover its independent risks.
      const mobileWidth = (process.env.NEXUS_INTERFACE || process.env.NEXUS_DECK_MANAGEMENT ||
        process.env.NEXUS_LIFE || process.env.NEXUS_STAGE_A) ? 320 : 390;
      const viewports = process.env.NEXUS_VIEWPORT_PROFILE === 'stage-a-webkit'
        ? [[1440, 900], [320, 844]]
        : process.env.NEXUS_VIEWPORT_PROFILE === 'stage-a'
          ? [[1440, 900], [820, 1180], [320, 844]]
          : [[1440, 900], [820, 1180], [1180, 820], [mobileWidth, 844]];
      if (process.env.NEXUS_VIEWPORT_PROFILE && !process.env.NEXUS_STAGE_A)
        throw Error('Reduced viewport matrix is permitted only for Stage A regression');
      for (const [width, height] of viewports) {
        const context = await browser.newContext({
            viewport: { width, height },
            hasTouch: width !== 1440,
            ...(process.env.NEXUS_LIFE?{timezoneId:width===820?'America/Los_Angeles':'Asia/Taipei'}:{}),
          }),
          page = await context.newPage();
        page.setDefaultTimeout(10000);
        page.on("pageerror", (e) => errors.push(e.message));
        if(process.env.NEXUS_LIFE)await page.clock.setFixedTime(new Date('2026-03-08T12:00:00Z'));
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        if(process.env.NEXUS_DRAWER){
          await page.locator('[data-learning-home]').waitFor();
          assert.equal(await page.getByLabel('切換首頁',{exact:true}).count(),0);
          const drawer=page.locator('[data-workspace-drawer]');
          const swipe=async(from,to)=>{
            const cdp=await context.newCDPSession(page);
            const touch=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y:315}]});
            await touch('touchStart',from);
            for(let step=1;step<=8;step++)await touch('touchMove',Math.round(from+(to-from)*step/8));
            await touch('touchEnd');
            await cdp.detach();
            await page.waitForTimeout(260);
          };
          if(width===1440)await page.getByRole('button',{name:'開啟導覽',exact:true}).first().click();
          else await swipe(16,275);
          await drawer.waitFor();
          assert.ok(await drawer.getByRole('button',{name:'字卡',exact:true}).isVisible());
          assert.equal(await drawer.getByText(/^(筆記|文檔|簡報|所有項目|字典|製譜|網頁|Sample .*)$/).count(),0);
          if(width===1440)await page.keyboard.press('Escape');
          else await swipe(257,22);
          await drawer.waitFor({state:'hidden'});
          await page.getByRole('button',{name:'開啟導覽',exact:true}).first().click();
          const rows=drawer.locator('nav button');
          assert.deepEqual((await rows.allTextContents()).sort(),['首頁','垃圾桶','生活','財務','字卡','隨手記','資料簿','截圖','工具'].sort());
          assert.equal(await rows.evaluateAll(nodes=>new Set(nodes.map(n=>n.getBoundingClientRect().left)).size),1);
          assert.equal(await drawer.locator('input[type=search]').count(),0);
          await drawer.getByRole('button',{name:'字卡',exact:true}).click();
          await drawer.waitFor({state:'hidden'});
          await page.getByText('Sample study_set',{exact:true}).first().waitFor({timeout:5000});
          const topbar=page.locator('.workspace-topbar:visible');
          assert.equal(await topbar.locator('.workspace-brand').innerText(),'Nexus');
          assert.match(await topbar.locator('[data-workspace-feature]').innerText(),/字卡/);
          assert.equal(await topbar.locator('[data-workspace-item]').count(),0);
          assert.equal(await topbar.evaluate(el=>el.getBoundingClientRect().height),56);
          assert.ok(await topbar.getByRole('button',{name:'返回',exact:true}).isVisible());
          assert.ok(!(await topbar.innerText()).includes('▾'));
          assert.equal(await page.getByRole('link',{name:'字典',exact:true}).getAttribute('href'),'/dictionary');
          await topbar.getByRole('button',{name:'建立學習集',exact:true}).click();
          const chooser=page.getByRole('dialog',{name:'建立學習集'});
          assert.ok(await chooser.getByRole('button',{name:'新建空白學習集',exact:true}).isVisible());
          assert.equal(await chooser.getByRole('link',{name:'選用官方單字集',exact:true}).getAttribute('href'),'/study/official');
          await page.keyboard.press('Escape');
          for(const kind of ['note','document','presentation','score','web']) {
            assert.equal(await page.evaluate(async kind=>{try{await window.fixtureStorage.createPage({kind});return false;}catch{return true;}},kind),true);
          }
          await topbar.locator('[data-workspace-feature] button').click();
          const menu=page.getByRole('dialog',{name:'功能總覽'});
          await menu.getByRole('button',{name:'字典',exact:true}).waitFor({timeout:5000});
          assert.equal(await menu.getByText(/^(製譜|網頁)$/).count(),0);
          await menu.getByRole('button',{name:'生活',exact:true}).click();
          await page.locator('[data-life-workspace]').waitFor();
          assert.equal(await topbar.evaluate(el=>el.getBoundingClientRect().height),56);
          await topbar.locator('[data-workspace-item] button').click();
          const lifeOptions=topbar.locator('.life-header-options');
          assert.equal(await lifeOptions.getByRole('tab',{name:'財務',exact:true}).count(),0);
          await page.keyboard.press('Escape');
          await topbar.locator('[data-workspace-feature] button').click();
          await menu.getByRole('button',{name:'財務',exact:true}).click();
          await topbar.locator('[data-workspace-feature]').getByText('財務',{exact:true}).waitFor();
          const financeNav=page.getByRole('navigation',{name:'財務功能'});
          await financeNav.waitFor();
          assert.deepEqual(await financeNav.evaluate(el=>[getComputedStyle(el).position,getComputedStyle(el).bottom]),['fixed','0px']);
          await financeNav.getByRole('button',{name:'收支',exact:true}).click();
          await page.getByRole('heading',{name:'收支紀錄',exact:true}).waitFor();
          await topbar.locator('[data-workspace-feature] button').click();
          await menu.getByRole('button',{name:'資料簿',exact:true}).click();
          await page.getByRole('button',{name:'測試資料'+'VeryLongTitle'.repeat(12),exact:true}).click();
          const title=topbar.locator('[data-workspace-item] > span');
          assert.equal(await title.evaluate(el=>getComputedStyle(el).textOverflow),'ellipsis');
          if(width<600)assert.ok(await title.evaluate(el=>el.scrollWidth>el.clientWidth));
          for(const button of [topbar.getByRole('button',{name:'更多操作',exact:true}),page.getByRole('button',{name:'示例欄位更多操作',exact:true})]){
            assert.ok(await button.evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
          }
          const compactHeight=await page.locator('.records-field').filter({hasText:'短欄位'}).evaluate(el=>el.getBoundingClientRect().height);
          assert.ok(compactHeight<68,'Short field height '+compactHeight+'px at '+width+'px');
          await page.keyboard.press('Control+k');
          const input=page.locator('input[placeholder]').filter({visible:true}).last();
          await input.fill('Sample note');
          assert.equal(await page.getByText('Sample note',{exact:true}).count(),0);
          await context.close();
          continue;
        }
        if(process.env.NEXUS_STAGE_A){
          await page.getByLabel('切換首頁',{exact:true}).waitFor();assert.equal(await page.locator('[data-assistant-panel]').count(),0,'home mounts no assistant panel');
          const records=await page.evaluate(async()=>{const rows=(await window.fixtureStorage.listPages()).filter(p=>p.title?.startsWith('Sample '));for(const row of rows)await window.fixtureStorage.savePage({...row,assistant_blocks:[{id:'legacy-'+row.id,title:'Retained notes',content:'Keep existing script',created_at:1,updated_at:1}]});return rows.map(r=>({id:r.id,title:r.title}));});await page.reload();await page.getByLabel('切換首頁',{exact:true}).waitFor();
          for(const [title,allowed,visibleTitle] of [['Sample note',true,'Sample note'],['Sample presentation',true,'Sample presentation'],['Sample study_set',false,'Sample study_set'],['Sample document',false,'Sample document'],['Sample web',false,'Sample web'],['Sample counter',false,'Sample counter'],['Sample draw',false,'Sample draw']]){
            await page.keyboard.press('Control+k');const input=page.locator('input[placeholder]').filter({visible:true}).last();const placeholder=await input.getAttribute('placeholder');await input.fill(title);await page.getByText(title,{exact:true}).last().click();await page.getByPlaceholder(placeholder,{exact:true}).waitFor({state:'hidden'});
            await page.waitForFunction(text=>[...document.querySelectorAll('input')].some(input=>input.value===text)||[...document.querySelectorAll('h1,h2,div.font-bold')].some(node=>node.getClientRects().length&&node.textContent.trim()===text),visibleTitle).catch(async error=>{console.log('ASSISTANT_PAGE',title,await page.locator('body').innerText());throw error;});
            await page.waitForFunction(allowed=>document.querySelectorAll('[data-assistant-panel]').length===(allowed?1:0),allowed);assert.equal(await page.locator('[data-assistant-panel]').count(),allowed?1:0,title);
            if(!allowed)assert.equal(await page.getByRole('button',{name:'開啟輔助頁',exact:true}).count(),0,title+' has no sidebar opener');
            assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
          }
          for(const row of records)assert.deepEqual(await page.evaluate(async id=>(await window.fixtureStorage.getPage(id)).assistant_blocks,row.id),[{id:'legacy-'+row.id,title:'Retained notes',content:'Keep existing script',created_at:1,updated_at:1}]);
          assert.deepEqual(errors,[]);await context.close();continue;
        }
        if(process.env.NEXUS_INTERFACE){
          await page.getByLabel('切換首頁',{exact:true}).waitFor();
          const navigation=page.locator('aside').filter({has:page.getByRole('button',{name:'首頁',exact:true})}).last();
          const openNavigation=async()=>{if(!await navigation.isVisible())await page.getByRole('button',{name:'開啟導覽',exact:true}).first().click();};
          const closeNavigation=async()=>{if(await navigation.isVisible())await page.keyboard.press('Escape');};
          const sortMenu=page.getByRole('menu',{name:'排序',exact:true});
          const openSort=async()=>{if(!await sortMenu.isVisible())await navigation.getByRole('button',{name:'排序',exact:true}).click();};
          const groupLabel={none:'不分類',folder:'依資料夾分類',feature:'以功能分類'};
          const setSidebarGrouping=async value=>{await openSort();await sortMenu.getByRole('menuitemradio',{name:groupLabel[value],exact:true}).click();};
          const checkSidebarGrouping=async value=>{await openSort();const groups=sortMenu.getByRole('group',{name:'分類方式',exact:true});assert.equal(await groups.getByRole('menuitemradio').count(),3);assert.equal(await groups.getByRole('menuitemradio',{checked:true}).count(),1);assert.equal(await groups.getByRole('menuitemradio',{name:groupLabel[value],exact:true}).getAttribute('aria-checked'),'true');assert.equal(await navigation.getByRole('combobox',{name:'分類方式',exact:true}).count(),0);assert.equal(await sortMenu.getByRole('checkbox').count(),0);const b=await sortMenu.boundingBox();assert.ok(b.x>=0&&b.x+b.width<=width&&b.y>=0&&b.y+b.height<=height);await page.keyboard.press('Escape');assert.equal(await navigation.isVisible(),true);assert.equal(await navigation.getByRole('button',{name:'排序',exact:true}).evaluate(b=>b===document.activeElement),true);};

          const original=await page.evaluate(()=>window.fixtureStorage.listPages()),parent=original.find(p=>p.title==='Sample note'),child=original.find(p=>p.title==='Nested note');
          await openNavigation();const row=navigation.locator(`[data-sidebar-item="${parent.id}"]`).first(),more=row.getByRole('button',{name:'更多操作 Sample note',exact:true});
          assert.equal(await row.locator(`[data-sidebar-item="${child.id}"]`).count(),0);
          if(width!==1440)assert.equal(await more.evaluate(b=>Number(getComputedStyle(b.parentElement).opacity)),1,'touch actions remain visible');await more.focus();assert.equal(await more.evaluate(b=>Number(getComputedStyle(b.parentElement).opacity)),1);
          await more.click();assert.equal(await page.locator('[data-workspace-pane]').count(),0,'opening more must not open the editor');await page.getByRole('menuitem',{name:'複製',exact:true}).click();await page.waitForFunction(async n=>(await window.fixtureStorage.listPages()).length===n+1,original.length);
          await page.locator('[data-workspace-pane]').waitFor();await page.getByRole('button',{name:'首頁',exact:true}).press('Enter');await page.getByLabel('切換首頁',{exact:true}).waitFor();await openNavigation();assert.equal(await row.locator(`[data-sidebar-item="${child.id}"]`).count(),0,'more must not expand children');
          await more.click();await page.getByRole('menuitem',{name:'移至資料夾',exact:true}).click();const folder=page.getByRole('dialog',{name:'資料夾名稱（留空移除分類）',exact:true});await folder.getByRole('textbox').fill('Moved folder');await folder.getByRole('button',{name:'儲存',exact:true}).click();
          await page.waitForFunction(async id=>(await window.fixtureStorage.getPage(id)).folder==='Moved folder',parent.id);
          await setSidebarGrouping('folder');await closeNavigation();assert.equal(await page.locator('main').getByLabel('分類方式',{exact:true}).inputValue(),'folder');
          await page.locator('main').getByLabel('分類方式',{exact:true}).selectOption('feature');await openNavigation();await checkSidebarGrouping('feature');
          await page.setViewportSize({width,height:360});await openSort();const shortBox=await sortMenu.boundingBox();assert.ok(shortBox.x>=0&&shortBox.x+shortBox.width<=width&&shortBox.y>=0&&shortBox.y+shortBox.height<=360);await page.keyboard.press('End');await page.keyboard.press('Escape');await page.setViewportSize({width,height});
          for(const key of ['study','presentations','web'])assert.equal(await navigation.locator(`[data-sidebar-group="${key}"]`).count(),1,key);
          await openSort();await sortMenu.getByRole('menuitemradio',{name:'自訂排序（拖曳）',exact:true}).click();await closeNavigation();
          assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('nexus-dashboard-view:sort')).sort),'custom');
          await page.reload();await page.getByLabel('切換首頁',{exact:true}).waitFor();await openNavigation();await checkSidebarGrouping('feature');
          await setSidebarGrouping('none');const parentRow=navigation.locator(`[data-sidebar-item="${parent.id}"]`).first();await parentRow.locator('button').first().click();await parentRow.locator(`[data-sidebar-item="${child.id}"]`).waitFor();await parentRow.locator(`[data-sidebar-item="${child.id}"]`).getByRole('button',{name:'更多操作 Nested note',exact:true}).click();await page.keyboard.press('Escape');assert.equal(await parentRow.locator(`[data-sidebar-item="${child.id}"]`).count(),1);await closeNavigation();
          await page.getByLabel('切換首頁',{exact:true}).selectOption('learning');await page.getByRole('button',{name:'切換學習組',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'管理 Sample study_set',exact:true}).click();const management=page.locator('[data-study-management]');
          await management.getByRole('heading',{name:'管理學習組。Sample study_set',exact:true}).waitFor();assert.equal(await page.locator('[data-workspace-header]').count(),0);assert.equal(await page.locator('[data-page-header]:visible').count(),1);assert.equal(await page.getByRole('button',{name:'開啟導覽',exact:true}).count(),1);
          assert.deepEqual(await management.locator('[data-study-actions] button').allTextContents(),['查看字卡 · 1 張卡片','開始學習','複習紀錄']);
          await management.getByRole('button',{name:/^查看字卡/}).click();await management.getByRole('table',{name:'單字列表',exact:true}).waitFor();await management.getByRole('button',{name:'返回學習組設定',exact:true}).click();await management.getByLabel('每日新卡上限',{exact:true}).waitFor();await management.getByRole('button',{name:'返回學習組選擇',exact:true}).click();await page.keyboard.press('Escape');
           await page.getByRole('button',{name:'功能總覽',exact:true}).click();
           for(const name of ['創作','小說'])assert.equal(await page.getByRole('button',{name,exact:true}).count(),0,name+' is retired');
           await page.keyboard.press('Escape');
          await openNavigation();await navigation.getByRole('button',{name:'首頁',exact:true}).click();await navigation.locator(`[data-sidebar-item="${parent.id}"]`).first().getByText('Sample note',{exact:true}).click();const title=page.locator('[data-workspace-pane] input[type=text]').first();await title.waitFor();await page.evaluate(()=>window.saveBehavior='fail');await title.fill('Kept before logout');
          await openNavigation();await navigation.getByRole('button',{name:'偏好設定',exact:true}).click();const prefs=page.getByRole('dialog',{name:'偏好設定',exact:true});const entries=(await prefs.getByRole('button').allTextContents()).map(text=>text.replace('›','').trim());assert.ok(entries.indexOf('登出')===entries.indexOf('備份')+1);await prefs.getByRole('button',{name:'登出',exact:true}).click();await page.getByRole('alert').filter({hasText:/Synthetic disk failure/}).first().waitFor();assert.equal(await page.evaluate(()=>window.signOutCalls||0),0);
          await page.evaluate(()=>window.saveBehavior='normal');await openNavigation();await navigation.getByRole('button',{name:'偏好設定',exact:true}).click();await page.getByRole('dialog',{name:'偏好設定',exact:true}).getByRole('button',{name:'登出',exact:true}).click();await page.waitForFunction(()=>window.signOutCalls===1);await page.waitForFunction(()=>!document.querySelector('main')?.innerText.includes('Kept before logout'));
          assert.equal((await page.evaluate(async id=>{window.fixtureStorage.setWorkspaceOwner('00000000-0000-4000-8000-000000000001');return window.fixtureStorage.getPage(id)},parent.id)).title,'Kept before logout');
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await context.close();continue;
        }
        if(process.env.NEXUS_LIFE){
          await page.waitForFunction(()=>!!window.fixtureStorage);await page.getByLabel('切換首頁',{exact:true}).waitFor();const life=page.locator('[data-life-workspace]');const baseline=await page.evaluate(()=>window.fixtureStorage.listPages());
          await page.getByRole('button',{name:'功能總覽',exact:true}).click();await page.getByRole('button',{name:'生活',exact:true}).click();await life.getByRole('heading',{name:'我的生活',exact:true}).waitFor();
          await navigateLife(page,'任務');const manager=life.getByRole('region',{name:'跨日期事項'});
          await life.getByLabel('新增任務標題',{exact:true}).fill('Unsaved title');await manager.getByText('Life today',{exact:true}).click();await page.getByRole('dialog',{name:'編輯任務'}).getByRole('button',{name:'取消',exact:true}).click();assert.equal(await life.getByLabel('新增任務標題',{exact:true}).inputValue(),'Unsaved title');await life.getByLabel('新增任務標題',{exact:true}).fill('');
          await life.getByLabel('搜尋任務',{exact:true}).fill('Life');await manager.getByText('Life undated',{exact:true}).waitFor();await manager.getByRole('button',{name:'今日',exact:true}).click();await manager.getByText('Life today',{exact:true}).waitFor();assert.equal(await manager.getByText('Life future',{exact:true}).count(),0);await manager.getByRole('button',{name:'即將到來',exact:true}).click();await manager.getByText('Life future',{exact:true}).waitFor();assert.equal(await manager.getByText('Life undated',{exact:true}).count(),0);await manager.getByRole('button',{name:'已完成',exact:true}).click();await manager.getByText('Life done',{exact:true}).waitFor();
          await life.getByLabel('日曆日期',{exact:true}).fill('2026-04-15');await life.getByLabel('上一期間',{exact:true}).click();await life.getByRole('heading',{name:/2026年3月/}).waitFor();await life.getByLabel('下一期間',{exact:true}).click();await life.getByRole('heading',{name:/2026年4月/}).waitFor();
          await manager.getByRole('button',{name:'全部',exact:true}).click();await life.getByLabel('搜尋任務',{exact:true}).fill('');await life.getByLabel('新增任務標題',{exact:true}).fill('Life created');await life.locator('form').first().evaluate(form=>{form.requestSubmit();form.requestSubmit();});await manager.getByText('Life created',{exact:true}).waitFor();assert.equal(await life.isVisible(),true);
          await manager.getByText('Life created',{exact:true}).click();await page.getByRole('dialog',{name:'編輯任務'}).getByRole('button',{name:'開啟完整任務',exact:true}).click();await page.locator('.ProseMirror').first().waitFor();await page.getByLabel('任務日期與時間',{exact:true}).waitFor();assert.equal(await page.getByLabel('任務日期與時間',{exact:true}).inputValue(),'2026-04-15T00:00');
          await page.getByLabel('任務日期與時間',{exact:true}).fill('2026-04-16T09:30');await page.locator('.ProseMirror').first().fill('Life body');await page.getByRole('button',{name:'回到功能介面',exact:true}).click();await manager.waitFor();assert.equal(await life.getByLabel('日曆日期',{exact:true}).inputValue(),'2026-04-15');await life.getByLabel('日曆日期',{exact:true}).fill('2026-04-16');
          const saved=await page.evaluate(async()=>{const all=await window.fixtureStorage.listPages();return all.filter(p=>p.title==='Life created');});assert.equal(saved.length,1);assert.match(saved[0].content_text,/Life body/);assert.equal(await page.evaluate(date=>new Date(date).getDate(),saved[0].due_date),16);assert.equal((await page.evaluate(()=>window.fixtureStorage.listPages())).length,baseline.length+1);
          await manager.getByLabel('完成 Life created',{exact:true}).check();await manager.getByRole('button',{name:'已完成',exact:true}).click();await life.getByLabel('搜尋任務',{exact:true}).fill('Life created');await manager.getByRole('button',{name:'更多操作 Life created',exact:true}).click();await page.getByRole('menuitem',{name:'刪除',exact:true}).click();await page.getByRole('dialog',{name:'刪除',exact:true}).getByRole('button',{name:'刪除',exact:true}).click();await until(page,async()=>!(await window.fixtureStorage.listPages()).some(p=>p.title==='Life created'));assert.equal(await life.isVisible(),true);
          for(const original of baseline){const current=await page.evaluate(id=>window.fixtureStorage.getPage(id),original.id);assert.deepEqual(current,original,'unrelated or pre-existing record preserved');}
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await context.setOffline(true);await manager.getByRole('button',{name:'全部',exact:true}).click();await life.getByLabel('搜尋任務',{exact:true}).fill('Life today');await manager.getByLabel('完成 Life today',{exact:true}).check();await context.setOffline(false);await until(page,async()=>!!(await window.fixtureStorage.listPages()).find(p=>p.title==='Life today')?.completed);
          assert.deepEqual(errors,[]);await context.close();continue;
        }
        if(process.env.NEXUS_DECK_MANAGEMENT){
          const toggle=page.getByLabel('切換首頁',{exact:true});await toggle.waitFor();await toggle.selectOption('learning');
          await page.getByRole('button',{name:'開始學習',exact:true}).waitFor();
          const start=await page.getByRole('button',{name:'開始學習',exact:true}).boundingBox();assert.ok(start.width>start.height*2);
          await page.getByRole('button',{name:'切換學習組',exact:true}).click();const sheet=page.getByRole('dialog',{name:'切換學習組',exact:true});
          const bounds=await sheet.boundingBox();assert.ok(Math.abs(bounds.y+bounds.height-height)<3,'sheet attaches to bottom');
          await sheet.getByRole('radio',{name:'Sample study_set',exact:true}).check();await sheet.getByRole('radio',{name:'Other study',exact:true}).check();await sheet.getByRole('radio',{name:'Other study',exact:true}).check();assert.equal(await sheet.getByRole('radio',{checked:true}).count(),1);
          await sheet.getByRole('radio',{name:'Sample study_set',exact:true}).check();
          const before=await page.evaluate(async()=>({other:await window.fixtureStorage.getStudyRepository().styleForDeck(window.otherDeckId),data:await window.fixtureStorage.getStudyRepository().exportData()}));
          await sheet.getByRole('button',{name:'管理 Sample study_set',exact:true}).click();const management=page.locator('[data-study-management]');await management.getByLabel('每日新卡上限',{exact:true}).waitFor();
          assert.equal(await management.getAttribute('data-study-management'),await page.evaluate(()=>window.mainDeckId));assert.equal(await management.getByRole('table',{name:'單字列表'}).count(),0);await management.getByRole('button',{name:/^查看字卡/}).click();await management.getByRole('table',{name:'單字列表'}).waitFor();await management.getByRole('button',{name:'返回學習組設定',exact:true}).click();await management.getByLabel('每日新卡上限',{exact:true}).waitFor();
          await management.getByLabel('每日新卡上限',{exact:true}).fill('7');await management.getByLabel('每日新卡上限',{exact:true}).press('Enter');
          await page.waitForFunction(async()=> (await window.fixtureStorage.getStudyRepository().styleForDeck(window.mainDeckId)).style.new_limit===7);
          const after=await page.evaluate(async()=>({other:await window.fixtureStorage.getStudyRepository().styleForDeck(window.otherDeckId),data:await window.fixtureStorage.getStudyRepository().exportData()}));assert.deepEqual(after.other,before.other);for(const key of ['cards','states','events','sessions'])assert.deepEqual(after.data[key],before.data[key],key);
          if(width===1440){
            await page.evaluate(()=>{const proto=Object.getPrototypeOf(window.fixtureStorage.getStudyRepository());window.restoreSettingsSave=proto.saveDeckStyle;proto.saveDeckStyle=async()=>{throw Error('Settings disk failure');};});
            await management.getByLabel('每日新卡上限',{exact:true}).fill('8');await management.getByLabel('每日新卡上限',{exact:true}).press('Enter');await management.getByRole('alert').getByText(/Settings disk failure/).waitFor();
            await management.getByRole('button',{name:'返回學習組選擇',exact:true}).click();assert.equal(await management.isVisible(),true);assert.equal(await management.getByLabel('每日新卡上限',{exact:true}).inputValue(),'8');
            await page.evaluate(()=>{Object.getPrototypeOf(window.fixtureStorage.getStudyRepository()).saveDeckStyle=window.restoreSettingsSave;});
            await management.getByLabel('每日新卡上限',{exact:true}).fill('9');await management.getByLabel('每日新卡上限',{exact:true}).press('Enter');await page.waitForFunction(async()=> (await window.fixtureStorage.getStudyRepository().styleForDeck(window.mainDeckId)).style.new_limit===9);
            const notice=page.locator('[role=alert].fixed');if(await notice.count())await notice.click();
          }
          await management.getByRole('button',{name:'返回學習組選擇',exact:true}).click();await sheet.getByRole('radio',{name:'Sample study_set',exact:true}).waitFor();assert.equal(await sheet.getByRole('radio',{name:'Sample study_set',exact:true}).isChecked(),true);await page.keyboard.press('Escape');assert.equal(await page.getByRole('button',{name:'切換學習組',exact:true}).evaluate(el=>document.activeElement===el),true);
          await page.getByRole('button',{name:'日曆與待辦',exact:true}).click();const calendar=page.getByRole('dialog',{name:'日曆與待辦',exact:true});await calendar.getByRole('button',{name:'Sample todo',exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.keyboard.press('Escape');
          await page.getByRole('button',{name:'功能總覽',exact:true}).click();await page.getByRole('button',{name:'字卡',exact:true}).click();await page.getByRole('heading',{name:'我的學習集',exact:true}).waitFor();
          await page.getByLabel('搜尋項目',{exact:true}).fill('Sample');await page.getByRole('button',{name:'更多操作 Sample study_set',exact:true}).click();await page.getByRole('menuitem',{name:'管理學習組',exact:true}).click();await management.getByLabel('每日新卡上限',{exact:true}).waitFor();assert.equal(await management.getByLabel('每日新卡上限',{exact:true}).inputValue(),width===1440?'9':'7');
          await management.getByRole('button',{name:'返回學習集',exact:true}).click();assert.equal(await page.getByLabel('搜尋項目',{exact:true}).inputValue(),'Sample');assert.equal(await management.count(),0);
          await page.reload();await toggle.waitFor();assert.equal(await toggle.inputValue(),'learning');await page.getByRole('button',{name:'切換學習組',exact:true}).click();assert.equal(await sheet.getByRole('radio',{name:'Sample study_set',exact:true}).isChecked(),true);await page.keyboard.press('Escape');
          await page.keyboard.press('Control+k');await page.locator('input[placeholder]').filter({visible:true}).last().fill('Sample note');await page.getByText('Sample note',{exact:true}).last().click();await page.locator('.ProseMirror').first().waitFor();
          if(!await page.getByRole('button',{name:'首頁',exact:true}).isVisible())await page.getByRole('button',{name:'開啟導覽',exact:true}).click();
          assert.equal(await page.getByText(/本次預計安排.*張字卡/).count(),0);
          const home=page.getByRole('button',{name:'首頁',exact:true});await home.click();await page.waitForTimeout(350);assert.equal(await page.locator('.ProseMirror').first().isVisible(),true);
          await home.dblclick();await page.getByRole('button',{name:'開始學習',exact:true}).waitFor();
          await page.getByRole('button',{name:'開啟導覽',exact:true}).click();const reopen=page.getByRole('button',{name:'首頁',exact:true});await reopen.focus();await page.keyboard.press('Enter');await page.getByRole('button',{name:'開始學習',exact:true}).waitFor();
          if(width===320){await page.getByRole('button',{name:'開啟導覽',exact:true}).click();const touchHome=page.getByRole('button',{name:'首頁',exact:true});await touchHome.dispatchEvent('pointerdown',{pointerType:'touch',clientX:30,clientY:80});await page.waitForTimeout(650);await page.getByRole('dialog',{name:'開啟導覽',exact:true}).waitFor({state:'hidden'});assert.equal(await page.getByRole('dialog',{name:'開啟導覽',exact:true}).count(),0);}
          await context.setOffline(true);await page.getByRole('button',{name:'切換學習組',exact:true}).click();await sheet.getByRole('button',{name:'管理 Sample study_set',exact:true}).click();await management.getByLabel('一般卡（新卡／複習卡） · 忘記',{exact:true}).waitFor();await management.getByLabel('單一批次上限',{exact:true}).fill('3');await management.getByLabel('單一批次上限',{exact:true}).press('Enter');await page.waitForFunction(async()=> (await window.fixtureStorage.getStudyRepository().styleForDeck(window.mainDeckId)).style.review_limit===3);await management.getByRole('button',{name:'返回學習組選擇',exact:true}).click();await page.keyboard.press('Escape');await context.setOffline(false);
          if(width===1440){
            await page.getByRole('button',{name:'切換學習組',exact:true}).click();await sheet.getByRole('button',{name:'新增學習組',exact:false}).click();await management.getByLabel('每日新卡上限',{exact:true}).waitFor();
            assert.equal(await management.getByLabel('每日新卡上限',{exact:true}).inputValue(),'20');assert.equal(await management.getByLabel('單一批次上限',{exact:true}).inputValue(),'100');
            const otherOwner='00000000-0000-4000-8000-000000000002';await page.evaluate(owner=>window.switchFixtureAccount(owner),otherOwner);await page.waitForFunction(owner=>window.fixtureStorage.getWorkspaceOwner()===owner,otherOwner);assert.equal(await management.count(),0);await page.waitForFunction(()=>!document.body.innerText.includes('Sample study_set'));assert.equal(await toggle.inputValue(),'classic');
            await page.evaluate(()=>window.switchFixtureAccount('00000000-0000-4000-8000-000000000001'));await page.waitForFunction(()=>window.fixtureStorage.getWorkspaceOwner()==='00000000-0000-4000-8000-000000000001');assert.equal(await toggle.inputValue(),'learning');
          }
          await page.screenshot({path:'/tmp/nexus132-home-'+width+'.png',fullPage:true});
          assert.deepEqual(errors,[]);await context.close();continue;
        }
        if (process.env.NEXUS_NAV_PERF) {
          if(width!==1440){await context.close();continue;}
          const samples=[];
          async function visit(title,ready){
            await page.keyboard.press('Control+k');await page.locator('input[placeholder]').filter({visible:true}).last().fill(title);
            const item=page.getByText(title,{exact:true}).last();await item.waitFor();
            const started=await page.evaluate(()=>performance.now());await item.click();await ready();
            return await page.evaluate(start=>performance.now()-start,started);
          }
          await page.locator('main').waitFor();
          for(let i=0;i<8;i++){
            const before=await page.evaluate(()=>({writes:window.saveAttempts.length,reads:window.navMetrics.reads.length,flush:window.navMetrics.flush.length,renders:window.navMetrics.renders.length}));
            const note=await visit('Sample note',()=>page.locator('.ProseMirror').first().waitFor());
            const study=await visit('Sample study_set',()=>page.getByRole('table',{name:'單字列表',exact:true}).waitFor());
            const web=await visit('Sample web',()=>page.locator('[data-title-switch]').filter({hasText:'Sample web'}).waitFor());
            const stats=await page.evaluate(b=>({writes:window.saveAttempts.length-b.writes,reads:window.navMetrics.reads.slice(b.reads),flush:window.navMetrics.flush.slice(b.flush),renders:window.navMetrics.renders.slice(b.renders)}),before);
            if(i>1)samples.push({note,study,web,...stats});
          }
          console.log('NAV_PERF '+JSON.stringify(samples));assert.deepEqual(errors,[]);await context.close();continue;
        }
        const opener = page.getByRole("button", {
          name: "開啟導覽",
          exact: true,
        });
        await opener.waitFor();
        await page.waitForFunction(() => window.authListeners?.size > 0);
        const engines = await page.evaluate(() => window.engineCount);
        await page.evaluate(() => { window.refreshAuth(); window.refreshAuth(); });
        await page.waitForTimeout(100);
        assert.equal(await page.evaluate(() => window.engineCount), engines, 'same-account token refresh reuses sync engine');
        if (process.env.NEXUS_CURSOR_ONLY) {
          await opener.click();
          await page.getByRole('dialog',{name:'開啟導覽',exact:true}).getByText('Sample note',{exact:true}).click();
          const editor=page.locator('.ProseMirror').first();
          await editor.click(); await page.keyboard.press('Control+End');
          await page.keyboard.insertText('中文 English');
          // Fire the real remote-refresh callback while the new text is only
          // in the debounce queue; IndexedDB still contains the old snapshot.
          await page.evaluate(()=>window.remoteRefresh());
          await page.keyboard.press('Space'); await page.keyboard.insertText('tail');
          assert.match(await editor.innerText(),/中文 English tail$/);
          await page.locator('[data-save-status=saved]').waitFor();
          assert.ok(await page.evaluate(async()=> (await window.fixtureStorage.listPages()).some(p=>p.content_text?.includes('中文 English tail'))));
          await context.close(); continue;
        }
        if (process.env.NEXUS_SAVE_ONLY) {
          await opener.click();
          const drawer = page.getByRole('dialog', {name:'開啟導覽',exact:true});
          await drawer.getByText('Sample note',{exact:true}).click();
          const pane = page.locator('[data-workspace-pane]');
          const titleInput = pane.locator('input[type=text]').first();
          await titleInput.waitFor();
          await page.evaluate(() => { window.saveBehavior='hold'; window.saveAttempts=[]; });
          await titleInput.fill('Delayed note');
          await titleInput.press('Control+s');
          await page.waitForFunction(() => window.releaseSave);
          await page.waitForTimeout(1000);
          assert.equal(await pane.locator('[data-save-status]').getAttribute('data-save-status'),'saving');
          await page.evaluate(() => { window.saveBehavior='fail'; window.releaseSave(); });
          await pane.locator('[data-save-status=error]').waitFor();
          assert.equal(await titleInput.inputValue(),'Delayed note');
          assert.equal(await page.evaluate(async()=> (await window.fixtureStorage.listPages()).some(p=>p.title==='Delayed note')),false);
          await page.evaluate(() => {window.saveBehavior='normal';});
          await pane.getByRole('button',{name:'重試儲存',exact:true}).click();
          await pane.locator('[data-save-status=saved]').waitFor();
          assert.equal(await page.evaluate(async()=> (await window.fixtureStorage.listPages()).some(p=>p.title==='Delayed note')),true);
          await page.evaluate(() => { window.saveBehavior='hold'; window.releaseSave=null; });
          await titleInput.fill('Older write'); await titleInput.press('Control+s');
          await page.waitForFunction(() => window.releaseSave);
          await titleInput.fill('Newest write');
          await page.evaluate(() => {window.saveBehavior='normal';window.releaseSave();});
          await pane.locator('[data-save-status=saved]').waitFor();
          assert.equal(await page.evaluate(async()=> (await window.fixtureStorage.listPages()).some(p=>p.title==='Newest write')),true);
          if(width===1440){
            await page.getByRole('button',{name:'開啟導覽',exact:true}).click();
            await page.locator('[data-note-sidebar="docked"]').getByText('A note',{exact:true}).click({modifiers:['Control']});
            await page.waitForFunction(()=>document.querySelectorAll('[data-workspace-pane]').length===2);
            const panes=page.locator('[data-workspace-pane]');
            await panes.nth(0).locator('input[type=text]').first().fill('Left note');
            await panes.nth(0).locator('input[type=text]').first().press('Control+s');
            await panes.nth(0).locator('[data-save-status=saved]').waitFor();
            assert.equal(await panes.nth(1).locator('input[type=text]').first().inputValue(),'Newest write');
            await panes.nth(1).locator('input[type=text]').first().fill('Right note');
            await panes.nth(1).locator('input[type=text]').first().press('Control+s');
            await panes.nth(1).locator('[data-save-status=saved]').waitFor();
            const saved=await page.evaluate(async()=> (await window.fixtureStorage.listPages()).filter(p=>['Left note','Right note'].includes(p.title)).map(p=>p.kind).sort());
            assert.deepEqual(saved,['note','note']);
          }
          await context.close(); continue;
        }
        if (process.env.NEXUS_SYNC_ONLY) {
          await page.evaluate(() => { history.pushState(null, '', '/dictionary'); window.dispatchEvent(new Event('fixture-nav')); });
          await page.getByRole('heading', { name: '字典管理', exact: true }).waitFor();
          assert.equal(await page.evaluate(() => window.engineCount), engines, 'dictionary navigation keeps existing workspace engine');
          await context.close();
          continue;
        }
        if (width === 1440) {
          await page.evaluate(() => {
            localStorage.setItem(
              "nexus-dashboard-view:sort",
              JSON.stringify({ sort: "custom", ascending: false }),
            );
            window.dispatchEvent(new Event("nexus-view-changed"));
          });
          await page.getByRole("button", { name: "排序", exact: true }).click();
          const manualMenu = page.getByRole("dialog", {
            name: "排序",
            exact: true,
          });
          await manualMenu
            .getByRole("menuitemradio", {
              name: "自訂順序 · 遞增",
              exact: true,
            })
            .click();
          assert.equal(await manualMenu.isVisible(), true);
          await manualMenu
            .getByRole("menuitemradio", {
              name: "自訂順序 · 遞減",
              exact: true,
            })
            .click();
          await manualMenu
            .getByRole("menuitemradio", { name: "最近編輯", exact: true })
            .click();
          await page.keyboard.press("Escape");
          assert.equal(
            await page.evaluate(
              () =>
                JSON.parse(localStorage.getItem("nexus-dashboard-view:sort"))
                  .version,
            ),
            2,
          );
        }
        const mainWidth = await page
          .locator("main")
          .first()
          .evaluate((e) => e.getBoundingClientRect().width);
        await opener.click();
        const drawer = page.getByRole("dialog", {
          name: "開啟導覽",
          exact: true,
        });
        await drawer.waitFor();
        assert.equal(
          await drawer
            .getByRole("button", { name: "關閉導覽", exact: true })
            .count(),
          1,
        );
        assert.equal(
          await drawer.getByRole("button", { name: "×", exact: true }).count(),
          0,
        );
        assert.equal(
          await drawer
            .locator("aside")
            .evaluate((e) => getComputedStyle(e).borderRadius),
          "0px",
        );

        assert.equal(
          await page
            .locator("main")
            .first()
            .evaluate((e) => e.getBoundingClientRect().width),
          mainWidth,
        );
        assert.equal(
          await drawer
            .getByRole("button", { name: /^開啟 (筆記|字卡|創作)$/ })
            .count(),
          0,
        );
        const beforeTrash = await page.locator("main").first().textContent();
        const trashNav = drawer.getByRole("button", {
          name: "垃圾桶",
          exact: true,
        });
        await trashNav.click();
        await drawer.getByText("Trash restore", { exact: true }).waitFor();
        assert.equal(
          await page.locator("main").first().textContent(),
          beforeTrash,
        );
        await trashNav.dblclick();
        await page.waitForURL("**/trash?from=*");
        await page
          .getByRole("heading", { name: "垃圾桶", exact: true })
          .waitFor();
        const restoreRow = page
          .locator("li")
          .filter({ hasText: "Trash restore" });
        await restoreRow
          .getByRole("button", { name: "復原", exact: true })
          .click();
        await until(page, async () =>
          (await window.fixtureStorage.listPages()).some(
            (p) => p.title === "Trash restore" && !p.deleted_at,
          ),
        );
        await restoreRow.waitFor({state:"detached"});
        const permanent = page.locator("li").filter({hasText:"Trash permanent"}).getByRole("button", {
          name: "永久刪除",
          exact: true,
        });
        await permanent.click();
        await page
          .getByRole("dialog", { name: "永久刪除", exact: true })
          .getByRole("button", { name: "取消", exact: true })
          .click();
        assert.equal(
          await page
            .locator("li")
            .filter({ hasText: "Trash permanent" })
            .count(),
          1,
        );
        await permanent.click();
        await page
          .getByRole("dialog", { name: "永久刪除", exact: true })
          .getByRole("button", { name: "永久刪除", exact: true })
          .click();
        await until(page, async () =>
          (
            await window.fixtureStorage.listPages({ includeDeleted: true })
          ).every((p) => p.title !== "Trash permanent"),
        );
        await page.reload();
        await page.getByText("垃圾桶是空的。", { exact: true }).waitFor();
        await page.getByRole("button", { name: "返回", exact: true }).click();
        await page.waitForURL("**/");
        await opener.click();
        await drawer.waitFor();
        await drawer.getByTitle("新建", { exact: true }).click();
        await page.getByRole("dialog", { name: "建立", exact: true }).waitFor();
        await page.keyboard.press("Escape");
        await drawer.waitFor();
        assert.equal(
          await page.getByRole("dialog", { name: "建立", exact: true }).count(),
          0,
        );
        const settings = drawer.getByRole("button", {
          name: "偏好設定",
          exact: true,
        }); // localized existing preference title
        const search = drawer.locator('input[type="text"]').first();
        await search.fill("Sample");
        await page.mouse.click(width - 4, height - 4);
        await drawer.waitFor({ state: "hidden" });
        await opener.click();
        assert.equal(await search.inputValue(), "Sample");
        await search.fill("");
        const preference = drawer.getByRole("button", {
          name: "偏好設定",
          exact: true,
        });
        await preference.click();
        await page.getByRole("button", { name: "設定", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "設定", exact: true });
        await dialog.waitFor();
        assert.equal(
          await dialog
            .getByRole("button", { name: "功能與導覽", exact: true })
            .count(),
          0,
        );
        const details = dialog
          .locator("details")
          .filter({ has: page.locator("summary", { hasText: "功能總覽" }) });
        assert.equal(await details.getAttribute("open"), null);
        await details.locator("summary").click();
        await details
          .getByRole("checkbox", { name: "網頁", exact: true })
          .uncheck();
        await dialog.getByRole("button", { name: "關閉設定" }).click();
        await drawer
          .getByRole("button", { name: "功能總覽", exact: true })
          .click();
        assert.equal(
          await drawer
            .getByRole("button", { name: "網頁", exact: true })
            .count(),
          0,
        );
        const toolsNav = drawer.getByRole("button", {
          name: "工具",
          exact: true,
        });
        if (width !== 1440) {
          await page.evaluate(() => {
            window.toolOpenEvents = 0;
            window.addEventListener(
              "nexus-open-tools",
              () => window.toolOpenEvents++,
            );
          });
          const handle = await toolsNav.elementHandle();
          await handle.dispatchEvent("pointerdown", {
            pointerType: "touch",
            clientX: 10,
            clientY: 10,
          });
          await page
            .getByRole("heading", { name: "工具", exact: true })
            .waitFor();
          await handle.dispatchEvent("contextmenu");
          assert.equal(await page.evaluate(() => window.toolOpenEvents), 1);
        } else await toolsNav.dblclick();
        await page
          .getByRole("heading", { name: "工具", exact: true })
          .waitFor();
        const launcher = page.getByRole("button", {
          name: "功能總覽",
          exact: true,
        });
        await launcher.click();
        const launcherPanel = page.getByRole("dialog", {
          name: "功能總覽",
          exact: true,
        });
        await launcherPanel.waitFor();
        assert.equal(
          await launcherPanel
            .getByRole("button", { name: "計數", exact: true })
            .count(),
          0,
        );
        assert.equal(
          await launcherPanel
            .getByRole("button", { name: "抽選", exact: true })
            .count(),
          0,
        );
        await launcherPanel
          .getByRole("button", { name: "功能總覽", exact: true })
          .click();
        await launcherPanel.waitFor({ state: "hidden" });
        await launcher.click();
        await page.mouse.click(6, height - 6);
        await launcherPanel.waitFor({ state: "hidden" });
        await launcher.click();
        await page.keyboard.press("Escape");
        await launcherPanel.waitFor({ state: "hidden" });

        const toolTabs=page.getByRole("navigation",{name:"工具分類"});
        assert.deepEqual(await toolTabs.getByRole("button").allTextContents(),["抽選","計數","計時"]);
        await page.getByRole("button", { name: "計數", exact: true }).click();
        await page.getByRole("button",{name:"快速計數加一"}).click();
        await page.getByRole("button",{name:"快速計數減一"}).click();
        await page.getByRole("button", { name: /^Sample counter/ }).click();
        await page.getByRole("button",{name:"新增計數項目"}).waitFor();
        await page.getByRole("button",{name:"返回",exact:true}).click();
        await page.getByRole("heading",{name:"工具",exact:true}).waitFor();
        await page.getByRole("button", { name: "抽選", exact: true }).click();
        await page.getByRole("button", { name: /^Sample draw/ }).click();
        assert.deepEqual(await page.getByRole("navigation",{name:"資料庫分類"}).getByRole("button").allTextContents(),["抽選","資料","標籤"]);
        assert.equal(await page.locator("[data-workspace-header]").count(), 0);
        await page.getByRole("button", { name: "返回", exact: true }).click();
        await page
          .getByRole("heading", { name: "工具", exact: true })
          .waitFor();
        assert.equal(
          await page
            .getByRole("button", { name: "抽選", exact: true })
            .getAttribute("aria-pressed"),
          "true",
        );
        await opener.click();
        await page.keyboard.press("Escape");
        await drawer.waitFor({ state: "hidden" });
        assert.equal(
          await opener.evaluate((e) => document.activeElement === e),
          true,
        );
        await page
          .getByRole("button", { name: "功能總覽", exact: true })
          .click();
        await page.getByRole("button", { name: "網頁", exact: true }).click();
        await page
          .getByRole("heading", { name: "網頁", exact: true })
          .waitFor();
        await page.getByRole("button", { name: /^Sample web/ }).click();
        await page.getByRole("button", { name: "重新命名", exact: true }).click();
        const title = page.getByRole("textbox", { name: "未命名網頁", exact: true });
        await title.fill("Saved web");
        await title.press("Enter");
        await opener.click();
        const features = drawer.getByRole("button", {
          name: "功能總覽",
          exact: true,
        });
        if ((await features.getAttribute("aria-expanded")) === "false")
          await features.click();
        const allItems = drawer.getByRole("button", {
          name: "所有項目",
          exact: true,
        });
        await allItems.click();
        await page.waitForTimeout(330);
        assert.equal(await page.locator("[data-workspace-header]").count(), 0);
        await allItems.dblclick();
        await page
          .getByRole("heading", { name: "歡迎回來 🙌", exact: true })
          .waitFor();
        assert.equal(
          await page.getByText("沒有選擇頁面", { exact: true }).count(),
          0,
        );
        await opener.click();
        await drawer
          .getByRole("button", { name: "筆記", exact: true })
          .dblclick();
        await page
          .getByRole("heading", { name: "筆記", exact: true })
          .waitFor();
        assert.equal(
          await page.evaluate(
            async () =>
              (await window.fixtureStorage.listPages()).find(
                (p) => p.kind === "web",
              ).title,
          ),
          "Saved web",
        );

        await page.getByRole("button", { name: "列表", exact: true }).click();
        await page.getByRole("button", { name: "排序", exact: true }).click();
        const sortPanel = page.getByRole("dialog", {
          name: "排序",
          exact: true,
        });
        assert.equal(await sortPanel.getByRole("menuitemradio").count(), 5);
        await sortPanel
          .getByRole("menuitemradio", { name: "名稱", exact: true })
          .click();
        assert.equal(await sortPanel.isVisible(), true);
        assert.equal(
          await sortPanel
            .getByRole("menuitemradio", { name: "名稱 · 遞增", exact: true })
            .getAttribute("aria-checked"),
          "true",
        );
        const rows = page.locator('[data-collection-row="list"]');
        assert.equal(await rows.count(), 4);
        const titles = ["A note", "Z note", "😀 Custom note", "Sample note"];
        const actual = await rows.evaluateAll((es) =>
          es.map((e) => e.querySelector("span.truncate")?.textContent),
        );
        assert.deepEqual(
          actual,
          titles.sort((a, b) => a.localeCompare(b)),
        );
        await sortPanel
          .getByRole("menuitemradio", { name: "名稱 · 遞增", exact: true })
          .click();
        assert.equal(await sortPanel.isVisible(), true);
        assert.deepEqual(
          await rows.evaluateAll((es) =>
            es.map((e) => e.querySelector("span.truncate")?.textContent),
          ),
          [...actual].reverse(),
        );
        await page.keyboard.press("Escape");
        await page.reload();
        await opener.waitFor();
        await opener.click();
        const reloadedFeatures = drawer.getByRole("button", {
          name: "功能總覽",
          exact: true,
        });
        if ((await reloadedFeatures.getAttribute("aria-expanded")) === "false")
          await reloadedFeatures.click();
        await drawer
          .getByRole("button", { name: "筆記", exact: true })
          .press("Enter");
        await page.locator('[data-collection-row="list"]').first().waitFor();
        assert.deepEqual(
          await rows.evaluateAll((es) =>
            es.map((e) => e.querySelector("span.truncate")?.textContent),
          ),
          [...actual].reverse(),
        );
        await page.getByRole("button", { name: "排序", exact: true }).click();
        assert.equal(
          await sortPanel
            .getByRole("menuitemradio", { name: "名稱 · 遞減", exact: true })
            .getAttribute("aria-checked"),
          "true",
        );
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Escape");
        assert.equal(
          await page
            .getByRole("button", { name: "排序", exact: true })
            .evaluate((e) => e === document.activeElement),
          true,
        );
        assert.equal(
          await rows.first().evaluate((e) => getComputedStyle(e).borderWidth),
          "0px",
        );
        assert.equal(
          await rows.first().evaluate((e) => getComputedStyle(e).borderRadius),
          "0px",
        );
        assert.equal(await rows.first().locator(".line-clamp-3").count(), 0);
        assert.equal(
          await page.evaluate(
            () =>
              JSON.parse(localStorage.getItem("nexus-notes-view:sort"))
                .ascending,
          ),
          false,
        );
        await page
          .getByRole("button", { name: "卡片預覽", exact: true })
          .click();
        assert.ok(
          (await page
            .locator('[data-collection-row="cards"] [data-feature-icon="note"]')
            .count()) > 0,
        );
        assert.ok(
          (await page.locator("main").textContent()).includes("😀 Custom note"),
        );
        const more = page.getByRole("button", {
          name: "更多操作 Sample note",
          exact: true,
        });
        await more.click();
        assert.equal(
          await page
            .getByRole("menuitem", { name: "重新命名", exact: false })
            .count(),
          1,
        );
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Escape");
        assert.equal(
          await more.evaluate((e) => document.activeElement === e),
          true,
        );
        await more.click();
        await page
          .getByRole("menuitem", { name: "重新命名", exact: true })
          .click();
        await page
          .getByRole("textbox", { name: "名稱", exact: true })
          .fill("Renamed note");
        await page.getByRole("button", { name: "儲存", exact: true }).click();
        await page
          .getByRole("button", { name: "更多操作 Renamed note", exact: true })
          .waitFor();
        if (width === 1440) {
          const sourceId = await page.evaluate(
            async () =>
              (await window.fixtureStorage.listPages()).find(
                (p) => p.title === "Renamed note",
              ).id,
          );
          await page.getByRole("button", { name: /^Renamed note/ }).click();
          const back = page.getByRole("button", {
            name: "回到功能介面",
            exact: true,
          });
          await back.waitFor();
          assert.equal(
            await page.locator("[data-workspace-header]").count(),
            0,
          );
          assert.ok(
            await back.evaluate(
              (e) =>
                e.previousElementSibling?.getAttribute("aria-label") ===
                "開啟導覽",
            ),
          );
          const noteNav = page.locator('[data-note-sidebar="docked"]');
          await noteNav.waitFor();
          const sidebarWidth = await noteNav.evaluate(el => Math.round(el.getBoundingClientRect().width));
          const sidebarDivider = noteNav.getByRole('separator', {name:'調整筆記側邊欄寬度'});
          await sidebarDivider.press('ArrowRight');
          assert.equal(await noteNav.evaluate(el => Math.round(el.getBoundingClientRect().width)), sidebarWidth + 10);
          assert.equal(await page.evaluate(() => localStorage.getItem('nexus:noteSidebarWidth')), String(sidebarWidth + 10));
          await noteNav
            .getByRole("button", { name: "垃圾桶", exact: true })
            .click();
          await page.waitForTimeout(330);
          assert.equal(
            await page.locator("[data-workspace-header]").count(),
            0,
          );
          assert.equal(await back.isVisible(), true);
          await noteNav.getByRole("button", { name: "垃圾桶", exact: true }).click();
          const features = noteNav.getByRole('button',{name:'功能總覽',exact:true});
          if(await features.getAttribute('aria-expanded')==='false') await features.click();
          await noteNav.getByRole('button',{name:'筆記',exact:true}).press('Enter');
          await page
            .getByRole("button", { name: "＋ 建立筆記", exact: true })
            .click();
          await page.locator('[data-workspace-pane]').waitFor();
          assert.equal(await page.evaluate(async id => (await window.fixtureStorage.getPage(id))?.format, await page.locator('[data-workspace-pane]').getAttribute('data-workspace-pane')), 'flow');
          await page.getByRole('button',{name:'回到功能介面',exact:true}).click();
          await page
            .getByRole("button", { name: "更多操作 Renamed note", exact: true })
            .click();
          await page
            .getByRole("menuitem", { name: "複製", exact: true })
            .click();
          await until(page, async () =>
            (await window.fixtureStorage.listPages()).some(
              (p) => p.title === "Renamed note copy",
            ),
          );
          const copy = await page.evaluate(async () =>
            (await window.fixtureStorage.listPages()).find(
              (p) => p.title === "Renamed note copy",
            ),
          );
          assert.notEqual(copy.id, sourceId);
          await opener.click();
          const navFeatures = page.locator('nav[aria-label="功能導覽"] button[aria-expanded]');
          if(await navFeatures.getAttribute('aria-expanded')==='false') await navFeatures.click();
          await page
            .getByRole("button", { name: "筆記", exact: true })
            .press("Enter");
          await page
            .getByRole("button", {
              name: "更多操作 Renamed note copy",
              exact: true,
            })
            .click();
          await page
            .getByRole("menuitem", { name: "刪除", exact: true })
            .click();
          await page
            .getByRole("dialog", { name: "刪除", exact: true })
            .getByRole("button", { name: "取消", exact: true })
            .click();
          assert.equal(
            await page.evaluate(
              async (id) =>
                (await window.fixtureStorage.getPage(id)).deleted_at,
              copy.id,
            ),
            null,
          );
          await page
            .getByRole("button", {
              name: "更多操作 Renamed note copy",
              exact: true,
            })
            .click();
          await page
            .getByRole("menuitem", { name: "刪除", exact: true })
            .click();
          await page
            .getByRole("dialog", { name: "刪除", exact: true })
            .getByRole("button", { name: "刪除", exact: true })
            .click();
          await until(
            page,
            async (id) =>
              !!(await window.fixtureStorage.getPage(id)).deleted_at,
            copy.id,
          );
          assert.equal(
            await page.evaluate(
              async (id) =>
                (await window.fixtureStorage.getPage(id)).deleted_at,
              sourceId,
            ),
            null,
          );
          await opener.click();
          if(await navFeatures.getAttribute('aria-expanded')==='false') await navFeatures.click();
          await page
            .getByRole("button", { name: "字卡", exact: true })
            .press("Enter");
          await page
            .getByRole("button", {
              name: "更多操作 Sample study_set",
              exact: true,
            })
            .waitFor();
          const original = await page.evaluate(async () => {
            const p = (await window.fixtureStorage.listPages()).find(
              (p) => p.kind === "study_set",
            );
            return {
              page: p,
              snapshot: await window.fixtureStorage
                .getStudyRepository()
                .readDeck(p.id, true),
            };
          });
          await page
            .getByRole("button", {
              name: "更多操作 Sample study_set",
              exact: true,
            })
            .click();
          await page
            .getByRole("menuitem", { name: "複製", exact: true })
            .click();
          await until(page, async () => {
            const p = (await window.fixtureStorage.listPages()).find(
              (p) => p.title === "Sample study_set copy",
            );
            if (!p) return false;
            try {
              return (
                (
                  await window.fixtureStorage
                    .getStudyRepository()
                    .readDeck(p.id)
                ).cards.length === 1
              );
            } catch {
              return false;
            }
          });
          const duplicate = await page.evaluate(async () => {
            const p = (await window.fixtureStorage.listPages()).find(
              (p) => p.title === "Sample study_set copy",
            );
            return {
              page: p,
              snapshot: await window.fixtureStorage
                .getStudyRepository()
                .readDeck(p.id, true),
            };
          });
          assert.ok(original.snapshot.events.length > 0);
          assert.notEqual(duplicate.page.id, original.page.id);
          assert.notEqual(
            duplicate.snapshot.cards[0].id,
            original.snapshot.cards[0].id,
          );
          assert.equal(duplicate.snapshot.events.length, 0);
          assert.equal(duplicate.snapshot.states[0].head, null);
          assert.equal(
            duplicate.snapshot.cards[0].front,
            original.snapshot.cards[0].front,
          );
          assert.equal(
            duplicate.snapshot.cards[0].dictionary_entry_id,
            original.snapshot.cards[0].dictionary_entry_id,
          );
          const unchanged = await page.evaluate(
            async (id) =>
              window.fixtureStorage.getStudyRepository().readDeck(id, true),
            original.page.id,
          );
          assert.deepEqual(unchanged.events, original.snapshot.events);
          assert.deepEqual(unchanged.states, original.snapshot.states);
           await opener.click();
           const retiredExpand=drawer.getByRole("button",{name:"功能總覽",exact:true});
           if(await retiredExpand.getAttribute("aria-expanded")==="false")await retiredExpand.click();
           for(const name of ["創作","小說"])assert.equal(await drawer.getByRole("button",{name,exact:true}).count(),0,name+" is retired");
           for(const title of ["Explicit novel","Sample novel","Sample character"])assert.equal(await drawer.getByText(title,{exact:true}).count(),0,title+" is not listed");
           await page.keyboard.press("Escape");
        }
        await page.evaluate(
          () => (window.fixtureMountToken = "same-workspace"),
        );
        await opener.click();
        await drawer
          .getByRole("button", { name: "字典", exact: true })
          .press("Enter");
        await page
          .getByRole("heading", { name: "字典管理", exact: true })
          .waitFor();
        assert.equal(
          await page.evaluate(() => window.fixtureMountToken),
          "same-workspace",
        );
        await page.goto(
          `http://127.0.0.1:${server.address().port}/dictionary/admin`,
        );
        await page
          .getByRole("checkbox", { name: "🔴 待審核", exact: true })
          .waitFor();
        const navs = page.getByRole("navigation", { name: "管理詞條分頁" });
        assert.equal(await navs.count(), 2);
        await navs.first().getByRole("button", { name: "下一頁" }).click();
        await navs
          .last()
          .getByRole("button", { name: "編輯第 2 頁", exact: true })
          .waitFor();
        await page
          .getByRole("checkbox", { name: "🔴 待審核", exact: true })
          .check();
        await page
          .getByRole("checkbox", { name: "🟢 新發布", exact: true })
          .check();
        await page.waitForFunction(
          () =>
            document.querySelectorAll("[data-dictionary-list] li").length ===
            100,
        );
        await navs.last().getByRole("button", { name: "下一頁" }).click();
        await page.waitForFunction(
          () =>
            document.querySelectorAll("[data-dictionary-list] li").length ===
            61,
        );
        assert.equal(
          await page
            .locator("[data-dictionary-list]")
            .evaluate(
              (el) =>
                getComputedStyle(el).gridTemplateColumns.split(" ").length,
            ),
          width >= 1180 ? 3 : width >= 820 ? 2 : 1,
        );
        const filter = page.locator("[data-dictionary-filters]");
        assert.equal(await page.getByRole('tablist').getByRole('tab').count(), 3);
        assert.equal(await page.getByRole('tab', {name:'全部',exact:true}).getAttribute('aria-selected'),'true');
        assert.equal(await filter.getByRole('checkbox').count(),3);
        assert.ok(await filter.evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
        assert.ok(await page.locator('[data-dictionary-list]').getByRole('img', {name:'🔴 待審核',exact:true}).count());
        await navs
          .first()
          .getByRole("button", { name: "編輯第 2 頁", exact: true })
          .click();
        await navs.first().getByRole("textbox").fill("1");
        await navs.first().getByRole("textbox").press("Enter");
        await navs
          .last()
          .getByRole("button", { name: "編輯第 1 頁", exact: true })
          .waitFor();
        await page
          .getByRole("textbox", { name: "搜尋單字或構詞", exact: true })
          .fill("entry 000");
        await page.getByRole("textbox", { name: "搜尋單字或構詞", exact: true }).press("Enter");
        await page.waitForFunction(
          () =>
            document.querySelectorAll("[data-dictionary-list] li").length === 7,
        );
        assert.equal(
          await page
            .getByRole("checkbox", { name: "🔴 待審核", exact: true })
            .isChecked(),
          true,
        );
        assert.ok(
          (await page.evaluate(() => window.rpcCalls)).every(
            (c) =>
              ![
                "publish_dictionary_bulk",
                "apply_dictionary_drafts",
                "stage_dictionary_import_reviews",
              ].includes(c.name),
          ),
        );

        if (width === 390) {
          await opener.click();
          await drawer
            .getByRole("button", { name: "帳號與同步", exact: true })
            .waitFor();
          await drawer
            .getByRole("button", { name: "偏好設定", exact: true })
            .click();
          await page.getByRole("button", { name: "設定", exact: true }).click();
          const settingsDialog = page.getByRole("dialog", {
            name: "設定",
            exact: true,
          });
          await settingsDialog
            .getByRole("combobox", { name: "語言", exact: true })
            .selectOption("en");
          await page
            .getByRole("button", { name: "Close settings", exact: true })
            .click();
          await page.keyboard.press("Escape");
          await page
            .getByRole("checkbox", {
              name: "🔴 Pending review",
              exact: true,
            })
            .waitFor();
          const more = page.locator("[data-page-header]").getByRole("button", { name: "More actions", exact: true });
          await more.click();
          await page
            .getByRole("link", {
              name: "Open unreviewed entries",
              exact: true,
            })
            .waitFor();
          await page.keyboard.press("Escape");
          await page.getByRole("group", { name: "More actions", exact: true }).waitFor({ state: "hidden" });
          await page
            .getByRole("button", { name: "Open navigation", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Account and sync", exact: true })
            .waitFor();
          await page.keyboard.press("Escape");
        }
        await context.close();
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise((r) => server.close(r));
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  },
);
