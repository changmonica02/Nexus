const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  http = require("node:http");
const {buildFixture,fixtureCss,listenFixture,closeFixture,launchBrowser}=require('../fixtures/browserEnvironment.cjs');

const root = path.resolve(__dirname, "../..");
test(
  "V3 export, import error recovery and mobile entry point",
  { timeout: 120000 },
  async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus44-browser-"));
    await buildFixture('tests/fixtures/dictionaryExchange.jsx',{
      outfile: path.join(tmp, "fixture.js"),
      bundle: true,
      jsx: "automatic",
      platform: "browser",
      plugins: [
        {
          name: "isolated-services",
          setup(b) {
            b.onLoad(
              { filter: /infrastructure\/supabase\/client\.ts$/ },
              () => ({
                contents:
                  "export const getSupabase=()=>window.dictionaryClient;export const isSupabaseConfigured=()=>true;",
                loader: "js",
              }),
            );
            b.onResolve({ filter: /^next\/link$/ }, () => ({
              path: "link",
              namespace: "fixture",
            }));
            b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
              contents: `import React from '${path.join(root, "node_modules/react/index.js")}';export default function Link({children,...props}){return React.createElement('a',props,children);}`,
              loader: "js",
              resolveDir: root,
            }));
          },
        },
      ],
    });
    const css = await fixtureCss();
    const server = http.createServer((req, res) => {
      if (req.url === "/fixture.js")
        res.end(fs.readFileSync(path.join(tmp, "fixture.js")));
      else if (req.url === "/fixture.css") res.end(css);
      else
        res.end(
          '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>',
        );
    });
    await listenFixture(server);
    const url = "http://127.0.0.1:" + server.address().port,
      browser = await launchBrowser();
    try {
      const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      const menu=async name=>{
        await page.getByRole('button',{name:'更多操作',exact:true}).click();
        await page.getByRole('button',{name,exact:true}).click();
      };
      await page.goto(url);
      await menu('匯出資料');
      const download=page.waitForEvent('download');
      await page.getByRole('button',{name:'匯出 JSON',exact:true}).click();
      const doc=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
      assert.equal(doc.format,'nexus-dictionary-exchange');
      assert.equal(doc.schema_version,3);
      assert.equal(doc.records.length,1);
      assert.ok(doc.records.every(r=>r.snapshot.detail.entry.status==='published'));
      const exporter=page.getByRole('dialog',{name:'匯出資料'});
      await exporter.getByRole('button',{name:'新增條件'}).click();
      await exporter.getByLabel('資料條件 1',{exact:true}).selectOption('split');
      await exporter.getByLabel('判定方式 1',{exact:true}).selectOption('missing');
      const exportButton=exporter.getByRole('button',{name:'匯出 JSON',exact:true});
      const filteredDownload=page.waitForEvent('download');
      await exportButton.click();
      const filtered=JSON.parse(fs.readFileSync(await (await filteredDownload).path(),'utf8'));
      assert.deepEqual(filtered.records,doc.records);
      await exporter.getByLabel('判定方式 1',{exact:true}).selectOption('present');
      assert.ok(await exportButton.isDisabled());
      await exporter.getByRole('button',{name:'重設',exact:true}).click();
      await page.getByRole('button',{name:'關閉',exact:true}).click();
      await menu('匯入資料');
      const source=page.getByRole('dialog',{name:'匯入資料',exact:true});
      const help=source.getByRole('button',{name:'匯入格式說明',exact:true});
      const close=source.getByRole('button',{name:'關閉',exact:true});
      assert.equal((await help.boundingBox()).width,(await close.boundingBox()).width);
      assert.equal(await source.getByText('交換檔僅接受 Nexus JSON Exchange v3',{exact:false}).count(),0);
      await help.click();
      await source.getByText('交換檔僅接受 Nexus JSON Exchange v3',{exact:false}).waitFor();
      await help.click();
      await source.getByLabel('匯入檔案').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{')});
      await source.getByRole('alert').waitFor();
      assert.ok(await source.getByRole('button',{name:'分析',exact:true}).isDisabled());
      const raw=await page.evaluate(()=>JSON.stringify(window.newDocument(2)));
      await page.getByLabel('匯入檔案').setInputFiles({name:'exchange.json',mimeType:'application/json',buffer:Buffer.from(raw)});
      await source.getByText('格式驗證通過 · 2 個詞條',{exact:true}).waitFor();
      assert.equal(await source.getByRole('textbox',{name:'JSON 原始內容'}).count(),0);
      await source.getByRole('button',{name:'JSON 原始內容',exact:true}).click();
      assert.equal(await source.getByRole('textbox',{name:'JSON 原始內容'}).inputValue(),raw);
      await source.getByRole('button',{name:'JSON 原始內容',exact:true}).click();
      assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='dictionary_v3_stage_batch').length),0);
      await page.evaluate(()=>{window.holdV3Preview=true;});
      const preview=page.getByRole('button',{name:'分析',exact:true});
      const dialog=page.getByRole('dialog',{name:'匯入分析',exact:true});
      await preview.click();
      await dialog.getByRole('progressbar',{name:'分析進度'}).waitFor();
      assert.equal(await source.count(),0);
      assert.ok(await dialog.getByRole('button',{name:'關閉',exact:true}).isDisabled());
      await page.waitForFunction(()=>typeof window.releaseV3Preview==='function');
      await page.evaluate(()=>{window.holdV3Preview=false;window.releaseV3Preview();});
      await dialog.getByRole("button",{name:"確認全部變更",exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='dictionary_v3_enqueue'&&c.job_kind==='commit').length),0);
      await page.evaluate(()=>{window.failV3Commit=true;});
      await dialog.getByRole('button',{name:'確認全部變更',exact:true}).click();
      await dialog.getByRole('alert').waitFor();
      await page.evaluate(()=>{window.failV3Commit=false;});
      await dialog.getByRole('button',{name:'確認全部變更',exact:true}).click();
      await page.getByText('字典變更已成功套用。',{exact:true}).waitFor();
      assert.ok(await page.evaluate(()=>window.fixtureState().records.some(r=>r.snapshot.detail.entry.headword==='item100000')));
      await menu('匯入資料');
      await source.getByRole('tab',{name:'上傳檔案'}).focus();
      await page.keyboard.press('ArrowRight');
      await source.getByRole('textbox',{name:'貼上 JSON 內容'}).waitFor();
      assert.equal(await source.getByRole('tab',{name:'貼上內容'}).getAttribute('aria-selected'),'true');
      await source.getByLabel('匯入格式',{exact:true}).selectOption('ai');
      await source.getByRole('textbox',{name:'貼上 JSON 內容'}).fill(JSON.stringify({format:'nexus-dictionary-ai',version:1,entries:[{type:'word',headword:'harbor',classification:'noun',meanings:[{zh_tw:'港口',classification:'noun'}]}]}));
      await source.getByText('格式驗證通過 · 1 個詞條',{exact:true}).waitFor();
      await source.getByRole('button',{name:'分析',exact:true}).click();
      await dialog.getByRole('button',{name:'接受這筆修改',exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='apply_dictionary_drafts'&&c.preview===false).length),0);
      await dialog.getByRole('button',{name:'接受這筆修改',exact:true}).click();
      await page.getByRole('dialog',{name:'確認操作'}).getByRole('button',{name:'確認',exact:true}).click();
      await dialog.getByText('harbor · 已寫入草稿',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='apply_dictionary_drafts'&&c.preview===false).length),1);
      assert.deepEqual(errors,[]);
      await page.close();
      const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      await mobile.goto(url+'/?embedded');
      await mobile.locator('[data-dictionary-list] li').first().waitFor();
      await mobile.getByRole('button',{name:'更多操作',exact:true}).tap();
      await mobile.getByRole('button',{name:'匯出資料',exact:true}).tap();
      const mobileExport=mobile.getByRole('dialog',{name:'匯出資料'});
      await mobile.evaluate(()=>document.documentElement.classList.add('dark'));
      await mobileExport.getByRole('button',{name:'新增條件'}).click();
      await mobileExport.getByLabel('資料條件 1',{exact:true}).selectOption('derivedLinks');
      assert.ok(await mobileExport.evaluate(node=>node.scrollWidth<=node.clientWidth));
      await mobileExport.getByRole('button',{name:'關閉',exact:true}).click();
      await mobile.getByRole('button',{name:'更多操作',exact:true}).tap();
      await mobile.getByRole('button',{name:'匯入資料',exact:true}).tap();
      await mobile.getByLabel('匯入檔案').waitFor();
      await mobile.evaluate(()=>document.documentElement.classList.add('dark'));
      await mobile.getByLabel('匯入檔案').setInputFiles({name:'long-file-name-'.repeat(8)+'exchange.json',mimeType:'application/json',buffer:Buffer.from(raw)});
      await mobile.getByText('格式驗證通過 · 2 個詞條',{exact:true}).waitFor();
      assert.ok(await mobile.getByRole('dialog',{name:'匯入資料'}).evaluate(node=>node.scrollWidth<=node.clientWidth));
      assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await mobile.close();
    } finally {
      await browser.close();
      await closeFixture(server);
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  },
);
