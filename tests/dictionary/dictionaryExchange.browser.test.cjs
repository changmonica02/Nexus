const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  http = require("node:http");
const { build } = require("esbuild"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
test(
  "desktop exchange checkpoint, V3 atomic import and bulk publication; mobile import/export entry points",
  { timeout: 120000 },
  async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus44-browser-"));
    await build({
      entryPoints: [path.join(root, "tests/fixtures/dictionaryExchange.jsx")],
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
    const css = (
      await require("postcss")([
        require("@tailwindcss/postcss")({ base: root }),
      ]).process(
        fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8"),
        { from: path.join(root, "src/app/globals.css") },
      )
    ).css;
    const server = http.createServer((req, res) => {
      if (req.url === "/fixture.js")
        res.end(fs.readFileSync(path.join(tmp, "fixture.js")));
      else if (req.url === "/fixture.css") res.end(css);
      else
        res.end(
          '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>',
        );
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const url = "http://127.0.0.1:" + server.address().port,
      browser = await chromium.launch({
        executablePath: process.env.BROWSER_EXECUTABLE || "/usr/bin/chromium",
        args: ["--no-sandbox"],
      });
    const errors = [];
    let activePage;
    try {
      // Full IndexedDB fault-injection and resume flow is a single desktop
      // contract; mobile entry points are checked separately below.
      for (const viewport of [{ width: 1280, height: 900 }]) {
        const context = await browser.newContext({
            viewport,
            acceptDownloads: true,
          }),
          page = await context.newPage();
        activePage = page;
        page.on("pageerror", (e) => {
          errors.push(e.message);
          console.error(e.message);
        });
        page.on("dialog", async dialog => {
          assert.equal(dialog.type(), "beforeunload", "only the native reload confirmation is expected");
          console.log("IMPORT_RELOAD_CONFIRMATION", { type: dialog.type(), viewport });
          await dialog.accept();
        });
        const reload = async () => {
          const previousDocument = await page.evaluate(() => performance.timeOrigin);
          await page.reload();
          assert.notEqual(await page.evaluate(() => performance.timeOrigin), previousDocument, "checkpoint recovery must load a fresh document");
        };
        await page.goto(url);
        await page.getByLabel("搜尋單字或構詞", { exact: true }).fill("item1");
        await page.getByRole("button", { name: "更多操作", exact: true }).click();
        await page
          .getByRole("button", { name: "匯出資料", exact: true })
          .click();
        await page.evaluate(() => (window.failExport = true));
        const startExport = page.getByRole("button", { name: "開始完整匯出", exact: true });
        await startExport.waitFor({state:"visible", timeout:10000}).catch(async error => {
          const diagnostics = await page.evaluate(() => ({
            url: location.href,
            dialogs: [...document.querySelectorAll("dialog")].map(d => ({
              open: d.open, title: d.querySelector("h2")?.textContent,
              text: d.innerText.slice(0, 1500),
              buttons: [...d.querySelectorAll("button")].map(b=>({label:b.textContent,disabled:b.disabled}))
            })),
            alerts: [...document.querySelectorAll('[role="alert"]')].map(e=>e.textContent),
            body: document.body.innerText.slice(0, 1500)
          }));
          console.error("DICTIONARY_EXPORT_DIALOG_DIAGNOSTICS",JSON.stringify(diagnostics));
          console.error("DICTIONARY_EXPORT_PAGE_ERRORS",errors);
          throw error;
        });
        await startExport.click();
        await page
          .getByRole("alert")
          .getByText(/fixture network failure/)
          .waitFor();
        const downloadPromise = page.waitForEvent("download");
        await page
          .getByRole("button", { name: "恢復／重試已保存匯出", exact: true })
          .click();
        const downloaded = await downloadPromise;
        const doc = JSON.parse(
          fs.readFileSync(await downloaded.path(), "utf8"),
        );
        assert.equal(doc.schema_version, 3);
        assert.equal(doc.records.length, 3);
        assert.equal(doc.scope.query, "");
        await page.getByRole("checkbox",{name:"全部類型",exact:true}).uncheck();
        assert.equal(await page.getByRole("button",{name:"開始完整匯出",exact:true}).isDisabled(),true);
        await page.getByRole("checkbox",{name:"全部類型",exact:true}).check();
        const allPromise = page.waitForEvent("download");
        await page
          .getByRole("button", { name: "開始完整匯出", exact: true })
          .click();
        const all = JSON.parse(
          fs.readFileSync(await (await allPromise).path(), "utf8"),
        );
        assert.equal(all.records.length, 3);
        assert.equal(all.scope.query, "");
        await page.getByRole("button", { name: "關閉", exact: true }).click();
        await page.getByLabel("搜尋單字或構詞", { exact: true }).fill("");
        await page.getByRole("button", { name: "更多操作", exact: true }).click();
        await page
          .getByRole("button", { name: "匯入資料", exact: true })
          .click();
        const raw = await page.evaluate(() => JSON.stringify(window.newDocument(52)));
        const upload = (name, buffer) =>
          page.getByLabel("匯入檔案", { exact: true }).setInputFiles({
            name,
            mimeType: "application/json",
            buffer: Buffer.from(buffer),
          });
        const preview=page.getByRole("button",{name:"預覽 V3 變更",exact:true});
        const confirmation=page.getByRole("dialog",{name:"確認字典變更",exact:true});
        await upload("exchange.json",raw);
        await preview.click();
        await confirmation.waitFor();
        assert.equal(await page.evaluate(()=>window.fixtureState().records.length),3);
        await confirmation.getByRole("button",{name:"取消",exact:true}).click();
        assert.equal(await page.evaluate(()=>window.fixtureState().records.length),3);
        await preview.click();
        await confirmation.waitFor();
        await confirmation.getByLabel("搜尋變更").fill("item100000");
        await page.evaluate(()=>{window.failV3Commit=true;});
        await confirmation.getByRole("button",{name:"確認全部變更",exact:true}).click();
        await confirmation.getByRole("alert").waitFor();
        assert.equal(await page.evaluate(()=>window.fixtureState().records.length),3);
        await page.evaluate(()=>{window.failV3Commit=false;});
        await confirmation.getByRole("button",{name:"確認全部變更",exact:true}).click();
        await page.getByText("字典變更已成功套用。",{exact:true}).waitFor();
        const saved=await page.evaluate(()=>({records:window.fixtureState().records,imports:window.fixtureState().imports,commits:window.calls.filter(c=>c.name==="confirm_dictionary_exchange_v3"&&c.expected_changes!=null)}));
        assert.equal(saved.records.length,55);
        assert.equal(saved.imports.length,0);
        assert.deepEqual(saved.commits.map(c=>c.operations.length),[52,52]);
        for(const {snapshot:{detail}} of JSON.parse(raw).records){
          const actual=saved.records.find(r=>r.snapshot.detail.entry.id===detail.entry.id).snapshot.detail;
          assert.equal(actual.entry.headword,detail.entry.headword);
          assert.equal(actual.senses[0].gloss_zh_tw,detail.senses[0].gloss_zh_tw);
          assert.equal(actual.entry.status,"published");
        }
        await reload();
        assert.equal(await page.evaluate(()=>window.fixtureState().records.length),55);
        // Filters can even hide every row; global publication is independent of them.
        await page
          .getByLabel("搜尋單字或構詞", { exact: true })
          .fill("no-visible-match");
        await page.getByRole("tab", { name: "構詞", exact: true }).click();
        await page.getByRole("button", { name: "更多操作", exact: true }).click();
        await page
          .getByRole("button", {
            name: "發布全部草稿",
            exact: true,
          })
          .click();
        const warning = page.getByRole("dialog",{name:"發布全部草稿"});
        assert.equal(await warning.getByRole("button").count(),2);
        assert.equal(await warning.getByRole("heading").count(),0);
        await warning.getByRole("button",{name:"確定"}).click();
        await page.getByText("已發布 405 筆草稿").waitFor();
        const publishCalls = await page.evaluate(() =>
          window.calls.filter((c) => c.name === "publish_safe_dictionary_drafts"),
        );
        assert.equal(publishCalls.length,4);
        assert.equal(publishCalls[0].previous_token,null);
        assert.ok(publishCalls[1].previous_token);
        assert.ok(publishCalls.every(call=>call.content_verified&&call.progress_mode));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.goto(url + "/?language=en");
        await page.getByRole("button", { name: "More actions", exact: true }).click();
        await page
          .getByRole("button", { name: "Export data", exact: true })
          .waitFor();
        await page
          .getByRole("button", {
            name: "Publish all drafts",
            exact: true,
          })
          .waitFor();
        // Single persisted Draft deletion: cancel/failure preserve dirty input; success reloads list.
        await page.goto(url + "/?entry=00000000-0000-4000-8000-000000000001"+(viewport.width<500?"&embedded":""));
        const entryMenu=page.getByRole("button",{name:"更多操作",exact:true});
        await entryMenu.waitFor();
        const openDelete=async()=>{
          await entryMenu.click();
          await page.getByRole("button",{name:"刪除詞條",exact:true}).click();
        };
        await page.getByLabel("英文字形 1", { exact: true }).fill("unsaved item1");
        await openDelete();
        const deletion = page.getByRole("dialog", {
          name: "刪除詞條",
          exact: true,
        });
        await deletion.getByText(/item1.*內容/).waitFor();
        await deletion
          .getByRole("button", { name: "取消", exact: true })
          .click();
        assert.equal(
          await page.getByLabel("英文字形 1", { exact: true }).inputValue(),
          "unsaved item1",
        );
        assert.equal(
          await page.evaluate(
            () =>
              window.calls.filter((c) => c.name === "delete_dictionary_entry")
                .length,
          ),
          0,
        );
        await page.evaluate(() => (window.failDelete = true));
        await openDelete();
        await deletion
          .getByRole("button", { name: "確認刪除", exact: true })
          .click();
        await page
          .getByRole("alert")
          .filter({ hasText: "刪除失敗，編輯內容已保留；請核對 RPC 錯誤碼後再重試。" })
          .waitFor();
        assert.equal(
          await page.getByLabel("英文字形 1", { exact: true }).inputValue(),
          "unsaved item1",
        );
        await page.evaluate(() => (window.failDelete = false));
        await openDelete();
        await deletion
          .getByRole("button", { name: "確認刪除", exact: true })
          .click();
        await page.waitForURL(url + "/dictionary/admin?deleted=1");
        await page.getByLabel("搜尋單字或構詞", { exact: true }).fill("item2");
        await page.getByRole("link", { name: /\bitem2\b/ }).waitFor();
        assert.equal(
          await page.getByRole("link", { name: /\bitem1\b/ }).count(),
          0,
        );
        assert.equal(
          await page.getByRole("dialog", { name: "離開編輯" }).count(),
          0,
        );
        await page.goto(url + "/?entry=00000000-0000-4000-8000-000000000003");
        await page.getByRole('button',{name:'儲存／重試',exact:true}).waitFor();
        assert.equal(await page.getByLabel('英文字形 1',{exact:true}).inputValue(),'item3');
        assert.equal(
          await page
            .getByRole("button", { name: "更多操作", exact: true })
            .count(),
          1,
        );
        await context.close();
      }
      // Mobile uses the same export/import components. Cover their distinct
      // entry points without repeating every desktop quota/reload fault.
      const mobileContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const mobilePage = await mobileContext.newPage();
      activePage = mobilePage;
      mobilePage.on("pageerror", (e) => errors.push(e.message));
      await mobilePage.goto(url + "/?embedded");
      await mobilePage.locator("[data-dictionary-list] li").first().waitFor();
      await mobilePage.getByRole("button", { name: "更多操作", exact: true }).tap();
      await mobilePage.getByRole("button", { name: "匯出資料", exact: true }).tap();
      const mobileExport = mobilePage.getByRole("dialog", { name: "匯出資料", exact: true });
      await mobileExport.waitFor({ timeout: 10000 }).catch(async error => {
        const diagnostics = await mobilePage.evaluate(() => ({
          url: location.href,
          buttons: [...document.querySelectorAll('button')].filter(b => /匯出|匯入/.test(b.textContent ?? '')).map(b => ({ text: b.textContent?.trim(), disabled: b.disabled })),
          dialogs: [...document.querySelectorAll('dialog')].map(d => ({
            open: d.open, title: d.querySelector('h2')?.textContent, visible: !!d.getClientRects().length,
          })),
          alerts: [...document.querySelectorAll('[role="alert"]')].map(e => e.textContent),
        }));
        console.error('MOBILE_EXCHANGE_EXPORT_DIAGNOSTICS', JSON.stringify(diagnostics));
        throw error;
      });
      await mobileExport.getByRole("button", { name: "開始完整匯出", exact: true }).waitFor();
      await mobileExport.getByRole("button", { name: "關閉", exact: true }).click();
      await mobileExport.waitFor({ state: "detached" });
      await mobilePage.getByRole("button", { name: "更多操作", exact: true }).tap();
      await mobilePage.getByRole("button", { name: "匯入資料", exact: true }).tap();
      const mobileImport = mobilePage.getByRole("dialog", { name: "匯入資料", exact: true });
      await mobileImport.waitFor();
      await mobileImport.getByLabel("匯入檔案", { exact: true }).waitFor();
      await mobileImport.getByRole("button", { name: "預覽 V3 變更", exact: true }).waitFor();
      assert.equal(
        await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await mobileContext.close();
      assert.deepEqual(errors, []);
    } catch (error) {
      if (activePage && !activePage.isClosed()) {
        console.error("DICTIONARY_EXCHANGE_SCREEN", (await activePage.locator("body").innerText()).slice(0, 4000));
      }
      throw error;
    } finally {
      await browser.close();
      await new Promise((r) => server.close(r));
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  },
);
