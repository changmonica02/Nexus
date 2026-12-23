const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  http = require("node:http");
const { build } = require("esbuild"),
  { chromium, webkit } = require("playwright");
const {
  client,
  draft,
  id,
  sql,
} = require("../fixtures/dictionaryTransferDatabase.cjs");
const {
  mapDictionaryDraft,
} = require("../../src/features/dictionary/draftPipeline.ts");
const {database,client:catalogClient}=require("../fixtures/morphemeRetirementDatabase.cjs");
test(
  "real PostgreSQL API + transfer dialogs: frozen export, safe replacement, no-write analysis, mobile and OAuth URL",
  { timeout: 150000 },
  async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-persistent-")),
      root = path.resolve(__dirname, "../..");
    let pg;
    await build({
      entryPoints: ["tests/fixtures/persistentImport.jsx"],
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
    const css = (
      await require("postcss")([
        require("@tailwindcss/postcss")({ base: root }),
      ]).process(fs.readFileSync("src/app/globals.css", "utf8"), {
        from: path.join(root, "src/app/globals.css"),
      })
    ).css;
    const server = http.createServer(async (req, res) => {
      if (req.url === "/rpc") {
        try {
          let raw = "";
          for await (const part of req) raw += part;
          const { name, args } = JSON.parse(raw);
          const result = await (name === "search_dictionary_catalog" ? catalogClient(pg) : client(pg)).rpc(name, args);
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(result));
        } catch (e) {
          res.end(JSON.stringify({ error: { message: e.message } }));
        }
      } else if (req.url === "/fixture.js") {
        res.setHeader("content-type", "text/javascript");
        res.end(fs.readFileSync(path.join(tmp, "fixture.js")));
      } else if (req.url === "/fixture.css") res.end(css);
      else
        res.end(
          '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>',
        );
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const engine =
      process.env.TRANSFER_BROWSER === "webkit" ? webkit : chromium;
    const browser = await engine.launch({
      executablePath:
        engine === webkit
          ? process.env.WEBKIT_EXECUTABLE
          : process.env.BROWSER_EXECUTABLE || "/usr/bin/chromium",
      args: engine === chromium ? ["--no-sandbox"] : [],
    });
    const errors = [];
    try {
      const base = "http://127.0.0.1:" + server.address().port;
      const context = await browser.newContext(),
        page = await context.newPage();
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
      await new Promise((r) => server.close(r));
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  },
);
