const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),http=require("node:http");
const {build}=require("esbuild"),{chromium}=require("playwright");

test("records UI: nested navigation, drag, duplicate, delete, persisted reload and copy toast",{timeout:90000},async()=>{
 const root=path.resolve(__dirname,"../.."),tmp=fs.mkdtempSync(path.join(os.tmpdir(),"nexus-records-"));
 let server,browser;
 try{
  await build({stdin:{resolveDir:root,loader:"jsx",contents:`
   import React from "react";
   import {createRoot} from "react-dom/client";
   import RecordsWorkspace from "./src/features/credentials/RecordsWorkspace";
   import ConfirmDialogHost from "./src/components/ConfirmDialog";
   createRoot(document.getElementById("root")).render(<><RecordsWorkspace owner="owner"/><ConfirmDialogHost/></>);
  `},outfile:path.join(tmp,"fixture.js"),bundle:true,format:"esm",jsx:"automatic",define:{"process.env.NODE_ENV":'"test"'},plugins:[{name:"records-fixture",setup(b){
   b.onResolve({filter:/^next\/link$/},()=>({path:"link",namespace:"mock"}));
   b.onLoad({filter:/link/,namespace:"mock"},()=>({loader:"jsx",resolveDir:root,contents:'import React from "react";export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}'}));
   b.onLoad({filter:/infrastructure[\\/]supabase[\\/]client\.ts$/},()=>({loader:"js",contents:`
    const initial={revision:1,items:[{id:"record",title:"Record",content_json:{folders:[{id:"a",title:"A"},{id:"b",title:"B",parentId:"a"},{id:"c",title:"C",parentId:"b"},{id:"s",title:"Sibling",parentId:"b"}],fields:[{id:"f",label:"Field",value:"Example",folderId:"c"}]}}]};
    const read=()=>JSON.parse(localStorage.getItem("records-fixture")||JSON.stringify(initial));
    export const getSupabase=()=>({auth:{getSession:async()=>({data:{session:{user:{id:"owner"}}}}),getUser:async()=>({data:{user:{id:"owner"}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:()=>{
     let desired,revision;
     const q={select:()=>q,eq:(key,value)=>{if(key==="revision")revision=value;return q;},abortSignal:()=>q,update:next=>{desired=next;return q;},maybeSingle:async()=>{const current=read();if(!desired)return {data:current};if(current.revision!==revision)return {data:null};localStorage.setItem("records-fixture",JSON.stringify(desired));return {data:{revision:desired.revision}};}};
     return q;
    }});
   `}));
  }}]});
  const css=(await require("postcss")([require("@tailwindcss/postcss")({base:root})]).process(fs.readFileSync("src/app/globals.css","utf8"),{from:path.join(root,"src/app/globals.css")})).css;
  server=http.createServer((req,res)=>{
   if(req.url==="/fixture.js"){res.setHeader("content-type","text/javascript");res.end(fs.readFileSync(path.join(tmp,"fixture.js")));}
   else if(req.url==="/fixture.css"){res.setHeader("content-type","text/css");res.end(css);}
   else res.end('<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root" style="height:100vh;display:flex"></div><script type="module" src="/fixture.js"></script></body></html>');
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||"/usr/bin/chromium",args:["--no-sandbox"]});
  const context=await browser.newContext({viewport:{width:820,height:1180},permissions:["clipboard-read","clipboard-write"]});
  const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:"+server.address().port);
  page.setDefaultTimeout(10000);
  const open=async title=>page.locator('[data-record-kind="folder"]').filter({has:page.getByText(title,{exact:true})}).getByRole("button").nth(1).click();
  const menu=title=>page.getByRole("button",{name:title+"更多操作",exact:true});
  const back=()=>page.getByRole("button",{name:"返回",exact:true}).click();
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("records-fixture")));
  await page.getByRole("button",{name:"Record",exact:true}).click().catch(async e=>{console.error("Records fixture",errors,await page.locator("body").innerText());throw e;});
  await open("A");await open("B");await open("C");
  assert.deepEqual(await page.locator(".workspace-title-item").allTextContents(),["Record","A","B","C"]);
  await page.getByRole("button",{name:"複製Field",exact:true}).click();
  await page.getByText("已複製",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"Example");
  await page.getByRole("button",{name:"新增",exact:true}).click();
  await page.getByRole("button",{name:"新增資料夾",exact:true}).click();
  await page.getByRole("textbox").fill("Deep");
  await page.getByRole("button",{name:"完成",exact:true}).click();
  await page.getByText("Deep",{exact:true}).waitFor();
  assert.equal((await state()).items[0].content_json.folders.find(f=>f.title==="Deep").parentId,"c");
  await back();await menu("C").click();
  await page.getByRole("button",{name:"複製資料夾、欄位與內容",exact:true}).click();
  await page.getByText("C（副本）",{exact:true}).waitFor();
  const copy=(await state()).items[0].content_json;
  const copyFolder=copy.folders.find(f=>f.title==="C（副本）");
  assert.ok(copy.folders.some(f=>f.title==="Deep"&&f.parentId===copyFolder.id));
  assert.ok(copy.fields.some(f=>f.folderId===copyFolder.id&&f.value==="Example"));
  const source=page.getByRole("button",{name:"拖曳排序 C",exact:true}),start=await source.boundingBox();
  await page.mouse.move(start.x+start.width/2,start.y+start.height/2);await page.mouse.down();
  await page.mouse.move(start.x+start.width/2+10,start.y+start.height/2,{steps:3});
  await page.locator("[data-record-exit]").first().waitFor();
  const target=page.locator('[data-record-id="s"]'),box=await target.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2,{steps:8});await page.mouse.up();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("records-fixture")).items[0].content_json.folders.find(f=>f.id==="c").parentId==="s");
  await open("Sibling");await menu("C").click();
  await page.getByRole("button",{name:"刪除資料夾",exact:true}).click();await page.getByRole("button",{name:"確認",exact:true}).click();
  await page.getByText("Deep",{exact:true}).waitFor();
  const after=(await state()).items[0].content_json;
  assert.equal(after.folders.some(f=>f.id==="c"),false);
  assert.equal(after.folders.find(f=>f.title==="Deep"&&f.parentId==="s").parentId,"s");
  assert.equal(after.fields.find(f=>f.id==="f").folderId,"s");
  await page.reload();await page.getByRole("button",{name:"Record",exact:true}).click();
  await open("A");await open("B");await open("Sibling");
  await page.getByText("Deep",{exact:true}).waitFor();
  const fieldHandle=page.getByRole("button",{name:"拖曳排序 Field",exact:true}),fieldBox=await fieldHandle.boundingBox();
  await page.mouse.move(fieldBox.x+fieldBox.width/2,fieldBox.y+fieldBox.height/2);await page.mouse.down();
  await page.mouse.move(fieldBox.x+fieldBox.width/2+10,fieldBox.y+fieldBox.height/2,{steps:3});
  const exit=page.locator('[data-record-parent="a"]');await exit.waitFor();
  const exitBox=await exit.boundingBox();
  await page.mouse.move(exitBox.x+exitBox.width/2,exitBox.y+exitBox.height/2,{steps:8});await page.mouse.up();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("records-fixture")).items[0].content_json.fields.find(f=>f.id==="f").folderId==="a");
  await page.locator(".workspace-title-item").getByRole("button",{name:"A",exact:true}).click();
  await page.getByRole("button",{name:"複製Field",exact:true}).waitFor();
  assert.deepEqual(await page.locator(".workspace-title-item").allTextContents(),["Record","A"]);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));fs.rmSync(tmp,{recursive:true,force:true});}
});
