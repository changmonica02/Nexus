const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {buildFixture,fixtureCss,listenFixture,closeFixture,launchBrowser}=require('../fixtures/browserEnvironment.cjs');
test('bottom sheet admin editor: permissions, Review isolation, publication, guarded return and unchanged Session/private data',{timeout:150000},async()=>{
  const root = path.resolve(__dirname, "../..").replaceAll(String.fromCharCode(92), "/"),
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-study-dictionary-"));
    await buildFixture("tests/fixtures/studyDictionaryEditor.jsx",{
      outfile: path.join(tmp, "fixture.js"),
      bundle: true,
      format: "esm",
      jsx: "automatic",
      define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) },
      plugins: [
        {
          name: "isolated",
          setup(b) {
            b.onResolve({ filter: /^next\/link$/ }, () => ({
              path: "link",
              namespace: "fixture",
            }));
            b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
              contents: `import React from '${root}/node_modules/react/index.js';export default function Link(props){return React.createElement('a',props)}`,
              loader: "js",
              resolveDir: root,
            }));
            b.onLoad(
              { filter: /infrastructure[\\/]supabase[\\/]client\.ts$/ },
              () => ({
                contents: "export const getSupabase=()=>window.dictionaryClient;",
                loader: "js",
              }),
            );
          },
        },
      ],
    });
    const css=await fixtureCss();
    const server = http.createServer((req, res) => {
      if (req.url === "/fixture.js") {
        res.setHeader("content-type", "text/javascript");
        res.end(fs.readFileSync(path.join(tmp, "fixture.js")));
      } else if (req.url === "/fixture.css") res.end(css);
      else
        res.end(
          '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>',
        );
    });
    await listenFixture(server);
 const browser=await launchBrowser();const errors=[];
 try{for(const [width,role] of [[320,'admin'],[820,'official'],[820,'reader'],[390,'unlinked']]){
 const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));const url='http://127.0.0.1:'+server.address().port;
 await page.goto(url+'/?'+role+'&etymology');await page.getByRole('button',{name:'開始學習',exact:true}).click();await page.getByRole('button',{name:'翻至答案',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'編輯詞條',exact:true}).count(),0);await page.getByRole('button',{name:'翻至答案',exact:true}).click();assert.equal(await page.getByRole('button',{name:'編輯詞條',exact:true}).count(),0);if(role==='unlinked'){await page.getByRole('button',{name:'查看字典',exact:true}).click();await page.getByRole('dialog',{name:'搜尋字典',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'編輯詞條',exact:true}).count(),0);await context.close();continue;}await page.getByRole('button',{name:/查看字典/}).click();await page.getByRole('dialog',{name:'go',exact:true}).waitFor();await page.getByText('Synthetic etymology',{exact:true}).waitFor();assert.equal(await page.getByRole('dialog',{name:'go',exact:true}).getByText('Synthetic etymology',{exact:true}).count(),1);assert.equal(await page.getByText(/不是已確認的詞源事實|未查證|已查證|有爭議/).count(),0);
 const detailDialog=page.getByRole('dialog',{name:'go',exact:true});
 assert.equal(await detailDialog.locator('details, summary').count(),0);
 assert.equal(await detailDialog.getByText('詞條共用',{exact:true}).count(),0);
 assert.equal(await detailDialog.getByText('Synthetic etymology',{exact:true}).isVisible(),true);
 assert.equal(await detailDialog.evaluate(n=>n.scrollWidth<=n.clientWidth),true);
 if(!['admin','official'].includes(role)){await page.waitForTimeout(500);assert.equal(await page.getByRole('button',{name:'編輯詞條',exact:true}).count(),0);await context.close();continue;}
 await page.getByRole('button',{name:'編輯詞條',exact:true}).waitFor();const before=await page.evaluate(async()=>({cards:await window.studyDb.getAll('study_cards'),states:await window.studyDb.getAll('study_states'),events:await window.studyDb.getAll('study_events'),sessions:await window.studyDb.getAll('study_sessions')}));
 const header=detailDialog.locator('header').first();
 assert.equal(await header.getByRole('button',{name:'編輯詞條',exact:true}).count(),0);assert.equal(await detailDialog.getByRole('button',{name:'編輯詞條',exact:true}).count(),1);
 await page.getByRole('button',{name:'編輯詞條',exact:true}).click();const modal=page.getByRole('dialog',{name:'編輯詞條',exact:true});await modal.getByLabel('詞性',{exact:true}).waitFor();await page.evaluate(()=>window.failSave=true);await modal.getByLabel('中文意思',{exact:true}).fill('新版公開意思');await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.keyboard.press('1');await page.keyboard.press('Space');await page.keyboard.press('ArrowRight');await modal.getByRole('button',{name:'關閉',exact:true}).click();await page.getByRole('button',{name:'繼續編輯',exact:true}).click();assert.equal(await modal.isVisible(),true);assert.ok((await modal.getByLabel('中文意思',{exact:true}).inputValue()).startsWith('新版公開意思'));
 await page.evaluate(()=>history.back());await page.getByRole('button',{name:'繼續編輯',exact:true}).waitFor({timeout:4000}).catch(async e=>{console.error('BACK_STATE',await page.evaluate(()=>({body:document.body.innerText,state:history.state,url:location.href})),errors);throw e;});await page.getByRole('button',{name:'繼續編輯',exact:true}).click();assert.equal(await modal.isVisible(),true);
 await page.evaluate(()=>window.failSave=false);await modal.getByLabel('中文意思',{exact:true}).fill('新版公開意思');await modal.getByRole('button',{name:'儲存／重試',exact:true}).evaluate(button=>{if(!button.disabled)button.click();});await modal.getByRole('status').filter({hasText:'已儲存草稿'}).waitFor();assert.equal(await modal.isVisible(),true);await modal.getByRole('button',{name:'關閉',exact:true}).click();await modal.waitFor({state:'detached'});await page.getByRole('button',{name:'編輯詞條',exact:true}).waitFor();assert.equal(await page.getByText('新版公開意思',{exact:true}).count(),0,'unpublished Review must not leak');
 await page.getByRole('button',{name:'編輯詞條',exact:true}).click();await modal.getByRole('button',{name:'發布',exact:true}).waitFor();await modal.getByRole('button',{name:'發布',exact:true}).click();await page.getByRole('dialog',{name:'核准發布新版本',exact:true}).getByRole('button',{name:'發布',exact:true}).click();await page.waitForFunction(()=>window.fixture.snapshot.detail.entry.revision===2);await modal.waitFor({state:'detached'});await detailDialog.locator('article').getByText('新版公開意思',{exact:true}).waitFor();assert.equal(await page.getByText('已依穩定詞條 ID 連結').count(),0);await detailDialog.getByRole('button',{name:'編輯詞條',exact:true}).click();await modal.getByLabel('中文意思',{exact:true}).fill('未儲存的捨棄內容');await modal.getByRole('button',{name:'關閉',exact:true}).click();await page.getByRole('button',{name:'放棄變更',exact:true}).click();await modal.waitFor({state:'detached'});assert.equal(await page.getByText('未儲存的捨棄內容',{exact:true}).count(),0);await page.getByRole('dialog',{name:'go',exact:true}).getByRole('button',{name:'關閉字典',exact:true}).click();assert.equal(await page.getByText('我的私人答案',{exact:true}).isVisible(),true);assert.equal(await page.getByRole('button',{name:/查看字典/}).getAttribute('aria-expanded'),'false');await page.getByRole('button',{name:/查看字典/}).click();await page.keyboard.press('Escape');await page.getByRole('dialog',{name:'go',exact:true}).waitFor({state:'detached'});
 assert.deepEqual(await page.evaluate(async()=>({cards:await window.studyDb.getAll('study_cards'),states:await window.studyDb.getAll('study_states'),events:await window.studyDb.getAll('study_events'),sessions:await window.studyDb.getAll('study_sessions')})),before,'public editing cannot alter Session or private FSRS data');await context.close();
 }assert.deepEqual(errors,[]);
 }finally{await browser.close();await closeFixture(server);fs.rmSync(tmp,{recursive:true,force:true});}
});
