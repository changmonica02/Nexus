const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const {buildFixture,fixtureCss,serveFixture,launchBrowser}=require('../fixtures/browserEnvironment.cjs');
test(
  "OAuth account selection preserves pending local data",
  { timeout: 150000 },
  async (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-persistent-")),
      root = path.resolve(__dirname, "../..");
    await buildFixture("tests/fixtures/persistentImport.jsx",{
      outfile: path.join(tmp, "fixture.js"),
      bundle: true,
      format: "esm",
      jsx: "automatic",
      define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) },
      plugins: [
        {
          name: "isolated-services",
          setup(b) {
            b.onResolve({ filter: /^next\/link$/ }, () => ({
              path: "link",
              namespace: "fixture",
            }));
            b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
              contents: `import React from '${root}/node_modules/react/index.js';export default function Link({children,...props}){return React.createElement('a',props,children)}`,
              loader: "js",
              resolveDir: root,
            }));
            b.onLoad(
              { filter: /infrastructure\/supabase\/client\.ts$/ },
              () => ({
                contents:
                  "export const getSupabase=()=>window.dictionaryClient;export const isSupabaseConfigured=()=>true;",
                loader: "js",
              }),
            );
          },
        },
      ],
    });
    const base=await serveFixture(t,{js:fs.readFileSync(path.join(tmp,'fixture.js')),css:await fixtureCss()});
    const browser=await launchBrowser(process.env.TRANSFER_BROWSER==='webkit'?'webkit':'chromium');
    const errors = [];
    try {
      const context = await browser.newContext(),
        page = await context.newPage();
      page.on("pageerror",error=>errors.push(error.message));
      await page.goto(base + "/?account=1");
      await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const r = indexedDB.open("oauth-account-safety", 1);
            r.onupgradeneeded = () => r.result.createObjectStore("pending");
            r.onsuccess = () => {
              const tx = r.result.transaction("pending", "readwrite");
              tx.objectStore("pending").put(
                { owner: "account-A", answer: "pending" },
                "A",
              );
              tx.objectStore("pending").put({ owner: "account-B" }, "B");
              tx.oncomplete = () => {
                r.result.close();
                resolve();
              };
              tx.onerror = reject;
            };
          }),
      );
      await page.getByRole("button", { name: /使用 Google 登入/ }).click();
      await page.waitForFunction(() => window.authRequests?.length === 1);
      const request = await page.evaluate(() => window.authRequests[0]);
      const oauth = new URL(request.url);
      assert.equal(oauth.searchParams.get("prompt"), "select_account");
      assert.equal(oauth.searchParams.get("provider"), "google");
      assert.equal(oauth.searchParams.get("redirect_to"), base);
      assert.equal(
        request.request.options.queryParams.prompt,
        "select_account",
      );
      await page.goto(base + "/?account=1&email=old@example.test");
      await page.getByRole("button", { name: "登出", exact: true }).click();
      assert.equal(await page.evaluate(() => window.signedOut), true);
      await page.goto(base + "/?account=1");
      await page.getByRole("button", { name: /使用 Google 登入/ }).click();
      await page.waitForFunction(() => window.authRequests?.length === 1);
      const pending = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const r = indexedDB.open("oauth-account-safety", 1);
            r.onsuccess = () => {
              const tx = r.result.transaction("pending");
              const all = tx.objectStore("pending").getAll();
              all.onsuccess = () => {
                r.result.close();
                resolve(all.result);
              };
            };
          }),
      );
      assert.deepEqual(pending, [
        { owner: "account-A", answer: "pending" },
        { owner: "account-B" },
      ]);
      await context.close();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  },
);
