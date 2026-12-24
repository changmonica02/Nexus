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
      await page.getByRole('button',{name:'開始完整匯出',exact:true}).click();
      const doc=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
      assert.equal(doc.format,'nexus-dictionary-exchange');
      assert.equal(doc.schema_version,3);
      assert.ok(doc.records.length>0);
      await page.getByRole('button',{name:'關閉',exact:true}).click();
      await menu('匯入資料');
      const raw=await page.evaluate(()=>JSON.stringify(window.newDocument(2)));
      await page.getByLabel('匯入檔案').setInputFiles({name:'exchange.json',mimeType:'application/json',buffer:Buffer.from(raw)});
      const preview=page.getByRole('button',{name:'預覽 V3 變更',exact:true});
      const dialog=page.getByRole('dialog',{name:'確認字典變更',exact:true});
      await preview.click();
      await dialog.waitFor();
      await page.evaluate(()=>{window.failV3Commit=true;});
      await dialog.getByRole('button',{name:'確認全部變更',exact:true}).click();
      await dialog.getByRole('alert').waitFor();
      await page.evaluate(()=>{window.failV3Commit=false;});
      await dialog.getByRole('button',{name:'確認全部變更',exact:true}).click();
      await page.getByText('字典變更已成功套用。',{exact:true}).waitFor();
      assert.ok(await page.evaluate(()=>window.fixtureState().records.some(r=>r.snapshot.detail.entry.headword==='item100000')));
      assert.deepEqual(errors,[]);
      await page.close();
      const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      await mobile.goto(url+'/?embedded');
      await mobile.locator('[data-dictionary-list] li').first().waitFor();
      await mobile.getByRole('button',{name:'更多操作',exact:true}).tap();
      await mobile.getByRole('button',{name:'匯入資料',exact:true}).tap();
      await mobile.getByLabel('匯入檔案').waitFor();
      assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await mobile.close();
    } finally {
      await browser.close();
      await closeFixture(server);
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  },
);
