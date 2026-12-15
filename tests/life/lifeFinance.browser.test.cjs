const { navigateLife } = require("./navigation.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  http = require("node:http");
const { build } = require("esbuild"),
  { [process.env.LIFE_BROWSER ?? "chromium"]: chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
test("life finance workflows, recurring calendar and responsive screenshots", { timeout: 360000 }, async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-life-overview-"));
  const script = path.join(tmp, "fixture.js");
  await build({
    entryPoints: ["tests/fixtures/lifeLists.jsx"],
    outfile: script,
    bundle: true,
    format: "esm",
    jsx: "automatic",
    define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) },
  });
  const cssPath = path.join(root, "src/app/globals.css");
  const { css } = await require("postcss")([require("@tailwindcss/postcss")({ base: root })])
    .process(fs.readFileSync(cssPath, "utf8"), { from: cssPath });
  const server = http.createServer((req, res) => {
    if (req.url === "/fixture.js") {
      res.setHeader("content-type", "application/javascript");
      res.end(fs.readFileSync(script));
    } else if (req.url === "/fixture.css") {
      res.setHeader("content-type", "text/css");
      res.end(css);
    } else {
      res.setHeader("content-type", "text/html");
      res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script>');
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.LIFE_BROWSER === "webkit" ? undefined : process.env.BROWSER_EXECUTABLE, args: process.env.LIFE_BROWSER === "webkit" ? [] : ["--no-sandbox"] });
    async function withPage(run){
      const page=await browser.newPage({viewport:{width:360,height:700}});
      page.setDefaultTimeout(9000);
      const errors=[];
      page.on("pageerror",error=>errors.push(error.message));
      try{
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await navigateLife(page,"財務");
        await run({page,errors});
      }finally{await page.close();}
    }
    await t.test("帳戶、交易與分類重新命名",{timeout:45000},async()=>withPage(async ({page,errors})=>{
    const tab = async name => {
      const parent={記帳:"收支",帳戶:"資產",資產負債:"資產",投資:"資產",分析:"資產",預算:"總覽",財務目標:"總覽"};
      if(await page.getByRole("navigation",{name:"財務功能"}).count()===0){for(let i=0;i<2;i++){if(await page.getByRole("navigation",{name:"財務功能"}).count())break;await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}}
      const nav=page.getByRole("navigation",{name:"財務功能"});
      const button=nav.getByRole("button",{name:parent[name]??(name==="訂閱"?"週期款項":name),exact:true});
      await button.click();
      if(name==="分析")await page.getByRole("button",{name:"分析",exact:true}).click();
      if(name==="財務目標")await page.getByRole("button",{name:"查看財務目標",exact:true}).click();
    };
    const add=()=>page.locator(".finance-quick-add").click();
    const enter=async(entry,fillForm)=>{
      if(entry==="新增預算")await page.getByRole("button",{name:"新增預算",exact:true}).click();
      else {
        await add();
        if(entry==="新增帳戶"){await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增帳戶",exact:true}).click();await page.getByRole("button",{name:"新增帳戶",exact:true}).click();}
        if(entry==="新增投資商品"){
          await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"財務設定",exact:true}).click();
          await page.getByRole("button",{name:/^投資商品/}).click();
          await page.getByRole("button",{name:"新增商品",exact:true}).click();
        }
        if(entry==="新增投資交易")await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增投資",exact:true}).click();
      }
      const dialog=page.getByRole("dialog",{name:entry,exact:true});
      await fillForm(dialog);
      await dialog.getByRole("button",{name:"儲存",exact:true}).click();
      await dialog.waitFor({state:"hidden",timeout:6000}).catch(async error=>{throw new Error(error.message+"\n"+await dialog.innerText());});
      if(entry==="新增帳戶"||entry==="新增投資商品"){for(let i=0;i<2;i++)await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}
    };
    const choose=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).selectOption(value);
    const fill=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    const pick=async(dialog,label,choice)=>{
      await dialog.getByRole("button",{name:label,exact:true}).click();
      await page.getByRole("dialog").getByRole("button",{name:choice}).click();
    };
    const amount=async(dialog,value)=>{
      await dialog.getByRole("button",{name:"金額（TWD）",exact:true}).click();
      const keypad=page.getByRole("dialog",{name:"金額"});
      await keypad.getByLabel("金額",{exact:true}).fill(value);
      await keypad.getByRole("button",{name:"確認",exact:true}).click();
    };
    const openPlan=async name=>page.getByRole("region",{name:"週期款項",exact:true}).getByRole("button",{name:name+" 查看詳情",exact:true}).click();
    const seed=async (kind,id,payload)=>page.evaluate(async ({kind,id,payload})=>{
      const repository=window.lifeStorage.getLifeRepository();
      await repository.saveFinance({id,kind,payload,workspace_owner_id:"life-browser-a",revision:0,updated_at:Date.now(),deleted_at:null});
    },{kind,id,payload});
    const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
    const seedAccount=()=>seed("account","fixture-bank",{title:"日常帳戶",notes:"",type:"bank",currency:"TWD",opening:"2500000",opened:today,color:"#668377",archived:false,limit:"0",statementDay:1,paymentDay:1,due:""});
    const seedExpense=()=>seed("transaction","fixture-expense",{title:"書籍與文具",notes:"",type:"expense",date:today,amount:"85000",account:"fixture-bank",target:"",targetAmount:"0",category:"學習",attachment:"",source:""});
    const seedSubscription=()=>seed("subscription","fixture-sub",{title:"閱讀服務",notes:"",type:"expense",scenario:"subscription",billingMode:"manual",currency:"TWD",amount:"15000",account:"fixture-bank",category:"",cycle:"month",interval:1,anchorDay:Number(today.slice(8)),next:today,state:"active",trial:"",url:""});
    const refresh=async()=>{await page.reload();await navigateLife(page,"財務");};


    await tab("帳戶");
    await enter("新增帳戶",async dialog=>{
      await fill(dialog,"名稱","日常帳戶");
      await choose(dialog,"帳戶類型","bank");
      await fill(dialog,"期初餘額（負債請填負數）（TWD）","25000");
      await fill(dialog,"期初日期","2026-01-01");
    });
    await enter("新增帳戶",async dialog=>{
      await fill(dialog,"名稱","生活信用卡");
      await choose(dialog,"帳戶類型","card");
      await fill(dialog,"信用額度（TWD）","40000");
    });
    await tab("記帳");
    await enter("新增交易", async dialog=>{
      await fill(dialog,"名稱","書籍與文具");
      await pick(dialog,"帳戶",/生活信用卡/);
      await amount(dialog,"850");
      await pick(dialog,"分類","學習");
    });
    await enter("新增交易", async dialog=>{
      await fill(dialog,"名稱","本月專案");
      await dialog.getByRole("button",{name:"收入",exact:true}).click();
      await pick(dialog,"帳戶",/日常帳戶/);
      await amount(dialog,"12000");
    });
    await page.getByRole("button", { name: "財務設定" }).click();
    await page.getByRole("button",{name:/^分類管理/}).click();
    const categories = page.getByRole("region", { name: "分類管理" });
    const studyCategory = categories.getByRole("listitem").filter({ hasText: "學習" });
    await studyCategory.getByRole("button", { name: "學習", exact: true }).click();
    const categoryDialog = page.getByRole("dialog", { name: "編輯分類" });
    await page.keyboard.press("Escape");
    await categoryDialog.waitFor({ state: "hidden" });
    await studyCategory.getByRole("button", { name: "學習", exact: true }).click();
    await categoryDialog.getByLabel("名稱").fill("進修");
    await page.keyboard.press("Escape");
    const discard = page.getByRole("dialog", { name: "捨棄修改" });
    await discard.getByRole("button", { name: "取消", exact: true }).click();
    assert.equal(await categoryDialog.getByLabel("名稱").inputValue(), "進修");
    await categoryDialog.getByRole("button", { name: "儲存", exact: true }).click();
    await categoryDialog.waitFor({ state: "hidden" });
    await tab("記帳");
    await page.getByRole("button", { name: /書籍與文具/ }).waitFor();
    const renamed=page.getByRole("button",{name:/書籍與文具.*進修/});
    await renamed.click();
    const detail=page.getByRole("dialog",{name:"書籍與文具",exact:true});
    await detail.getByText("進修",{exact:true}).waitFor();
    await detail.getByRole("button",{name:"返回",exact:true}).click();
    await page.reload();await navigateLife(page,"財務");await tab("記帳");
    await page.getByRole("button",{name:/書籍與文具.*進修/}).waitFor();
      assert.deepEqual(errors,[]);
    }));
    await t.test("預算建立、關閉及重新啟用",{timeout:45000},async()=>withPage(async ({page,errors})=>{
    const tab = async name => {
      const parent={記帳:"收支",帳戶:"資產",資產負債:"資產",投資:"資產",分析:"資產",預算:"總覽",財務目標:"總覽"};
      if(await page.getByRole("navigation",{name:"財務功能"}).count()===0){for(let i=0;i<2;i++){if(await page.getByRole("navigation",{name:"財務功能"}).count())break;await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}}
      const nav=page.getByRole("navigation",{name:"財務功能"});
      const button=nav.getByRole("button",{name:parent[name]??(name==="訂閱"?"週期款項":name),exact:true});
      await button.click();
      if(name==="分析")await page.getByRole("button",{name:"分析",exact:true}).click();
      if(name==="財務目標")await page.getByRole("button",{name:"查看財務目標",exact:true}).click();
    };
    const add=()=>page.locator(".finance-quick-add").click();
    const enter=async(entry,fillForm)=>{
      if(entry==="新增預算")await page.getByRole("button",{name:"新增預算",exact:true}).click();
      else {
        await add();
        if(entry==="新增帳戶"){await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增帳戶",exact:true}).click();await page.getByRole("button",{name:"新增帳戶",exact:true}).click();}
        if(entry==="新增投資商品"){
          await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"財務設定",exact:true}).click();
          await page.getByRole("button",{name:/^投資商品/}).click();
          await page.getByRole("button",{name:"新增商品",exact:true}).click();
        }
        if(entry==="新增投資交易")await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增投資",exact:true}).click();
      }
      const dialog=page.getByRole("dialog",{name:entry,exact:true});
      await fillForm(dialog);
      await dialog.getByRole("button",{name:"儲存",exact:true}).click();
      await dialog.waitFor({state:"hidden",timeout:6000}).catch(async error=>{throw new Error(error.message+"\n"+await dialog.innerText());});
      if(entry==="新增帳戶"||entry==="新增投資商品"){for(let i=0;i<2;i++)await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}
    };
    const choose=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).selectOption(value);
    const fill=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    const pick=async(dialog,label,choice)=>{
      await dialog.getByRole("button",{name:label,exact:true}).click();
      await page.getByRole("dialog").getByRole("button",{name:choice}).click();
    };
    const amount=async(dialog,value)=>{
      await dialog.getByRole("button",{name:"金額（TWD）",exact:true}).click();
      const keypad=page.getByRole("dialog",{name:"金額"});
      await keypad.getByLabel("金額",{exact:true}).fill(value);
      await keypad.getByRole("button",{name:"確認",exact:true}).click();
    };
    const openPlan=async name=>page.getByRole("region",{name:"週期款項",exact:true}).getByRole("button",{name:name+" 查看詳情",exact:true}).click();
    const seed=async (kind,id,payload)=>page.evaluate(async ({kind,id,payload})=>{
      const repository=window.lifeStorage.getLifeRepository();
      await repository.saveFinance({id,kind,payload,workspace_owner_id:"life-browser-a",revision:0,updated_at:Date.now(),deleted_at:null});
    },{kind,id,payload});
    const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
    const seedAccount=()=>seed("account","fixture-bank",{title:"日常帳戶",notes:"",type:"bank",currency:"TWD",opening:"2500000",opened:today,color:"#668377",archived:false,limit:"0",statementDay:1,paymentDay:1,due:""});
    const seedExpense=()=>seed("transaction","fixture-expense",{title:"書籍與文具",notes:"",type:"expense",date:today,amount:"85000",account:"fixture-bank",target:"",targetAmount:"0",category:"學習",attachment:"",source:""});
    const seedSubscription=()=>seed("subscription","fixture-sub",{title:"閱讀服務",notes:"",type:"expense",scenario:"subscription",billingMode:"manual",currency:"TWD",amount:"15000",account:"fixture-bank",category:"",cycle:"month",interval:1,anchorDay:Number(today.slice(8)),next:today,state:"active",trial:"",url:""});
    const refresh=async()=>{await page.reload();await navigateLife(page,"財務");};

    await seedAccount();await seedExpense();await refresh();
    await tab("預算");
    await enter("新增預算",async dialog=>{
      await fill(dialog,"名稱","月度生活預算");
      await fill(dialog,"預算金額（TWD）","6000");
    });
    await page.getByText(/剩餘.*5,150/).first().waitFor();
    await page.getByRole("button",{name:"預算管理",exact:true}).click();
    const management=page.getByRole("dialog",{name:"預算管理",exact:true});
    await management.getByRole("button",{name:/月度生活預算/}).click();
    const budgetEditor=page.getByRole("dialog",{name:"編輯預算",exact:true});
    await budgetEditor.getByRole("button",{name:"關閉",exact:true}).click();
    await budgetEditor.getByRole("button",{name:"儲存",exact:true}).click();
    await budgetEditor.waitFor({state:"hidden"});
    await management.getByRole("button",{name:/月度生活預算.*關閉/}).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:"管理預算",exact:true}).click();
    await management.getByRole("button",{name:/月度生活預算/}).click();
    await budgetEditor.getByRole("button",{name:"重複",exact:true}).click();
    await budgetEditor.getByRole("button",{name:"儲存",exact:true}).click();
    await budgetEditor.waitFor({state:"hidden"});
    await page.keyboard.press("Escape");
    await page.getByText(/剩餘.*5,150/).first().waitFor();
      assert.deepEqual(errors,[]);
    }));
    await t.test("個人訂閱建立",{timeout:45000},async()=>withPage(async ({page,errors})=>{
    const tab = async name => {
      const parent={記帳:"收支",帳戶:"資產",資產負債:"資產",投資:"資產",分析:"資產",預算:"總覽",財務目標:"總覽"};
      if(await page.getByRole("navigation",{name:"財務功能"}).count()===0){for(let i=0;i<2;i++){if(await page.getByRole("navigation",{name:"財務功能"}).count())break;await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}}
      const nav=page.getByRole("navigation",{name:"財務功能"});
      const button=nav.getByRole("button",{name:parent[name]??(name==="訂閱"?"週期款項":name),exact:true});
      await button.click();
      if(name==="分析")await page.getByRole("button",{name:"分析",exact:true}).click();
      if(name==="財務目標")await page.getByRole("button",{name:"查看財務目標",exact:true}).click();
    };
    const add=()=>page.locator(".finance-quick-add").click();
    const enter=async(entry,fillForm)=>{
      if(entry==="新增預算")await page.getByRole("button",{name:"新增預算",exact:true}).click();
      else {
        await add();
        if(entry==="新增帳戶"){await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增帳戶",exact:true}).click();await page.getByRole("button",{name:"新增帳戶",exact:true}).click();}
        if(entry==="新增投資商品"){
          await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"財務設定",exact:true}).click();
          await page.getByRole("button",{name:/^投資商品/}).click();
          await page.getByRole("button",{name:"新增商品",exact:true}).click();
        }
        if(entry==="新增投資交易")await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增投資",exact:true}).click();
      }
      const dialog=page.getByRole("dialog",{name:entry,exact:true});
      await fillForm(dialog);
      await dialog.getByRole("button",{name:"儲存",exact:true}).click();
      await dialog.waitFor({state:"hidden",timeout:6000}).catch(async error=>{throw new Error(error.message+"\n"+await dialog.innerText());});
      if(entry==="新增帳戶"||entry==="新增投資商品"){for(let i=0;i<2;i++)await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}
    };
    const choose=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).selectOption(value);
    const fill=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    const pick=async(dialog,label,choice)=>{
      await dialog.getByRole("button",{name:label,exact:true}).click();
      await page.getByRole("dialog").getByRole("button",{name:choice}).click();
    };
    const amount=async(dialog,value)=>{
      await dialog.getByRole("button",{name:"金額（TWD）",exact:true}).click();
      const keypad=page.getByRole("dialog",{name:"金額"});
      await keypad.getByLabel("金額",{exact:true}).fill(value);
      await keypad.getByRole("button",{name:"確認",exact:true}).click();
    };
    const openPlan=async name=>page.getByRole("region",{name:"週期款項",exact:true}).getByRole("button",{name:name+" 查看詳情",exact:true}).click();
    const seed=async (kind,id,payload)=>page.evaluate(async ({kind,id,payload})=>{
      const repository=window.lifeStorage.getLifeRepository();
      await repository.saveFinance({id,kind,payload,workspace_owner_id:"life-browser-a",revision:0,updated_at:Date.now(),deleted_at:null});
    },{kind,id,payload});
    const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
    const seedAccount=()=>seed("account","fixture-bank",{title:"日常帳戶",notes:"",type:"bank",currency:"TWD",opening:"2500000",opened:today,color:"#668377",archived:false,limit:"0",statementDay:1,paymentDay:1,due:""});
    const seedExpense=()=>seed("transaction","fixture-expense",{title:"書籍與文具",notes:"",type:"expense",date:today,amount:"85000",account:"fixture-bank",target:"",targetAmount:"0",category:"學習",attachment:"",source:""});
    const seedSubscription=()=>seed("subscription","fixture-sub",{title:"閱讀服務",notes:"",type:"expense",scenario:"subscription",billingMode:"manual",currency:"TWD",amount:"15000",account:"fixture-bank",category:"",cycle:"month",interval:1,anchorDay:Number(today.slice(8)),next:today,state:"active",trial:"",url:""});
    const refresh=async()=>{await page.reload();await navigateLife(page,"財務");};

    await seedAccount();await refresh();
    await tab("訂閱");

    await enter("新增方案",async dialog=>{
      assert.equal(await dialog.getByLabel("方案",{exact:true}).inputValue(),"fixed");
      await dialog.getByLabel("類型",{exact:true}).selectOption("expense");
      await fill(dialog,"方案名稱","閱讀服務");
      await fill(dialog,"每期金額（TWD）","150");
      await dialog.getByLabel("預設付款帳戶",{exact:true}).selectOption({label:"日常帳戶 (TWD)"});
      await fill(dialog,"下次日期",today);
      await dialog.getByLabel("週期",{exact:true}).selectOption("custom");
      await fill(dialog,"間隔天數","10");
      await dialog.getByText(/未來三期預定日期/).waitFor();
      await dialog.getByLabel("週期",{exact:true}).selectOption("month");
      assert.equal(await dialog.getByLabel("間隔天數",{exact:true}).count(),0);
      assert.equal(await dialog.getByLabel("圖示",{exact:true}).count(),0);
    });
      assert.deepEqual(errors,[]);
    }));
    await t.test("共同分攤、部分收款及撤銷",{timeout:45000},async()=>withPage(async ({page,errors})=>{
    const tab = async name => {
      const parent={記帳:"收支",帳戶:"資產",資產負債:"資產",投資:"資產",分析:"資產",預算:"總覽",財務目標:"總覽"};
      if(await page.getByRole("navigation",{name:"財務功能"}).count()===0){for(let i=0;i<2;i++){if(await page.getByRole("navigation",{name:"財務功能"}).count())break;await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}}
      const nav=page.getByRole("navigation",{name:"財務功能"});
      const button=nav.getByRole("button",{name:parent[name]??(name==="訂閱"?"週期款項":name),exact:true});
      await button.click();
      if(name==="分析")await page.getByRole("button",{name:"分析",exact:true}).click();
      if(name==="財務目標")await page.getByRole("button",{name:"查看財務目標",exact:true}).click();
    };
    const add=()=>page.locator(".finance-quick-add").click();
    const enter=async(entry,fillForm)=>{
      if(entry==="新增預算")await page.getByRole("button",{name:"新增預算",exact:true}).click();
      else {
        await add();
        if(entry==="新增帳戶"){await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增帳戶",exact:true}).click();await page.getByRole("button",{name:"新增帳戶",exact:true}).click();}
        if(entry==="新增投資商品"){
          await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"財務設定",exact:true}).click();
          await page.getByRole("button",{name:/^投資商品/}).click();
          await page.getByRole("button",{name:"新增商品",exact:true}).click();
        }
        if(entry==="新增投資交易")await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增投資",exact:true}).click();
      }
      const dialog=page.getByRole("dialog",{name:entry,exact:true});
      await fillForm(dialog);
      await dialog.getByRole("button",{name:"儲存",exact:true}).click();
      await dialog.waitFor({state:"hidden",timeout:6000}).catch(async error=>{throw new Error(error.message+"\n"+await dialog.innerText());});
      if(entry==="新增帳戶"||entry==="新增投資商品"){for(let i=0;i<2;i++)await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}
    };
    const choose=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).selectOption(value);
    const fill=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    const pick=async(dialog,label,choice)=>{
      await dialog.getByRole("button",{name:label,exact:true}).click();
      await page.getByRole("dialog").getByRole("button",{name:choice}).click();
    };
    const amount=async(dialog,value)=>{
      await dialog.getByRole("button",{name:"金額（TWD）",exact:true}).click();
      const keypad=page.getByRole("dialog",{name:"金額"});
      await keypad.getByLabel("金額",{exact:true}).fill(value);
      await keypad.getByRole("button",{name:"確認",exact:true}).click();
    };
    const openPlan=async name=>page.getByRole("region",{name:"週期款項",exact:true}).getByRole("button",{name:name+" 查看詳情",exact:true}).click();
    const seed=async (kind,id,payload)=>page.evaluate(async ({kind,id,payload})=>{
      const repository=window.lifeStorage.getLifeRepository();
      await repository.saveFinance({id,kind,payload,workspace_owner_id:"life-browser-a",revision:0,updated_at:Date.now(),deleted_at:null});
    },{kind,id,payload});
    const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
    const seedAccount=()=>seed("account","fixture-bank",{title:"日常帳戶",notes:"",type:"bank",currency:"TWD",opening:"2500000",opened:today,color:"#668377",archived:false,limit:"0",statementDay:1,paymentDay:1,due:""});
    const seedExpense=()=>seed("transaction","fixture-expense",{title:"書籍與文具",notes:"",type:"expense",date:today,amount:"85000",account:"fixture-bank",target:"",targetAmount:"0",category:"學習",attachment:"",source:""});
    const seedSubscription=()=>seed("subscription","fixture-sub",{title:"閱讀服務",notes:"",type:"expense",scenario:"subscription",billingMode:"manual",currency:"TWD",amount:"15000",account:"fixture-bank",category:"",cycle:"month",interval:1,anchorDay:Number(today.slice(8)),next:today,state:"active",trial:"",url:""});
    const refresh=async()=>{await page.reload();await navigateLife(page,"財務");};

    await seedAccount();await refresh();await tab("訂閱");
    const openEditor=async()=>{
      await add();
      const editor=page.getByRole("dialog",{name:"新增方案",exact:true});
      await editor.getByLabel("方案",{exact:true}).selectOption("shared");
      await editor.getByLabel("類型",{exact:true}).selectOption("self");
      return editor;
    };
    const saveShared=async(dialog)=>{
      await dialog.getByRole("button",{name:"儲存",exact:true}).click();
      await dialog.waitFor({state:"hidden",timeout:6000}).catch(async error=>{throw new Error(error.message+"\n"+await dialog.innerText());});
      if(entry==="新增帳戶"||entry==="新增投資商品"){for(let i=0;i<2;i++)await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}
    };
    const confirm=async(name)=>page.getByRole("dialog",{name,exact:true}).getByRole("button",{name:"確認",exact:true}).click();
    const sharedEditor=await openEditor();
    await fill(sharedEditor,"方案名稱","家庭方案分攤");
    await fill(sharedEditor,"下次日期",today);
    await sharedEditor.getByLabel("預設付款帳戶",{exact:true}).selectOption({label:"日常帳戶"});
    await fill(sharedEditor,"本人負擔金額","75");
    await fill(sharedEditor,"成員名稱","甲");
    await fill(sharedEditor,"應繳金額","225");
    assert.equal(await sharedEditor.getByLabel("每期金額",{exact:true}).inputValue(),"300.00");
    await saveShared(sharedEditor);
    await openPlan("家庭方案分攤");
    const plan=page.getByRole("dialog",{name:"家庭方案分攤",exact:true});
    await plan.getByRole("button",{name:"確認扣款",exact:true}).click();
    await confirm("確認扣款");
    await plan.getByText(/待收 NT\$225/).first().waitFor();
    await plan.getByRole("button",{name:"甲 金額往來",exact:true}).click();
    const member=page.getByRole("dialog",{name:"金額往來 · 甲",exact:true});
    await fill(member,"實際收款金額","50");
    await member.getByRole("button",{name:"確認收款",exact:true}).click();
    await plan.getByText(/待收 NT\$175/).first().waitFor();
    await plan.getByRole("button",{name:"歷史紀錄",exact:true}).click();
    const history=plan.getByText(/收款 · 甲/).locator("..");
    await history.getByRole("button",{name:"撤銷"}).click();
    await confirm("撤銷異動");
    await plan.getByText(/收款 · 甲 · 已撤銷/).waitFor();
    await plan.getByRole("button",{name:"分攤成員",exact:true}).click();
    await plan.getByText(/待收 NT\$225/).first().waitFor();
    await page.keyboard.press("Escape");
    await plan.waitFor({state:"hidden"});
      assert.deepEqual(errors,[]);
    }));
    await t.test("負債、財務目標與投資",{timeout:45000},async()=>withPage(async ({page,errors})=>{
    const tab = async name => {
      const parent={記帳:"收支",帳戶:"資產",資產負債:"資產",投資:"資產",分析:"資產",預算:"總覽",財務目標:"總覽"};
      if(await page.getByRole("navigation",{name:"財務功能"}).count()===0){for(let i=0;i<2;i++){if(await page.getByRole("navigation",{name:"財務功能"}).count())break;await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}}
      const nav=page.getByRole("navigation",{name:"財務功能"});
      const button=nav.getByRole("button",{name:parent[name]??(name==="訂閱"?"週期款項":name),exact:true});
      await button.click();
      if(name==="分析")await page.getByRole("button",{name:"分析",exact:true}).click();
      if(name==="財務目標")await page.getByRole("button",{name:"查看財務目標",exact:true}).click();
    };
    const add=()=>page.locator(".finance-quick-add").click();
    const enter=async(entry,fillForm)=>{
      if(entry==="新增預算")await page.getByRole("button",{name:"新增預算",exact:true}).click();
      else {
        await add();
        if(entry==="新增帳戶"){await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增帳戶",exact:true}).click();await page.getByRole("button",{name:"新增帳戶",exact:true}).click();}
        if(entry==="新增投資商品"){
          await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"財務設定",exact:true}).click();
          await page.getByRole("button",{name:/^投資商品/}).click();
          await page.getByRole("button",{name:"新增商品",exact:true}).click();
        }
        if(entry==="新增投資交易")await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增投資",exact:true}).click();
      }
      const dialog=page.getByRole("dialog",{name:entry,exact:true});
      await fillForm(dialog);
      await dialog.getByRole("button",{name:"儲存",exact:true}).click();
      await dialog.waitFor({state:"hidden",timeout:6000}).catch(async error=>{throw new Error(error.message+"\n"+await dialog.innerText());});
      if(entry==="新增帳戶"||entry==="新增投資商品"){for(let i=0;i<2;i++)await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}
    };
    const choose=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).selectOption(value);
    const fill=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    const pick=async(dialog,label,choice)=>{
      await dialog.getByRole("button",{name:label,exact:true}).click();
      await page.getByRole("dialog").getByRole("button",{name:choice}).click();
    };
    const amount=async(dialog,value)=>{
      await dialog.getByRole("button",{name:"金額（TWD）",exact:true}).click();
      const keypad=page.getByRole("dialog",{name:"金額"});
      await keypad.getByLabel("金額",{exact:true}).fill(value);
      await keypad.getByRole("button",{name:"確認",exact:true}).click();
    };
    const openPlan=async name=>page.getByRole("region",{name:"週期款項",exact:true}).getByRole("button",{name:name+" 查看詳情",exact:true}).click();
    const seed=async (kind,id,payload)=>page.evaluate(async ({kind,id,payload})=>{
      const repository=window.lifeStorage.getLifeRepository();
      await repository.saveFinance({id,kind,payload,workspace_owner_id:"life-browser-a",revision:0,updated_at:Date.now(),deleted_at:null});
    },{kind,id,payload});
    const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
    const seedAccount=()=>seed("account","fixture-bank",{title:"日常帳戶",notes:"",type:"bank",currency:"TWD",opening:"2500000",opened:today,color:"#668377",archived:false,limit:"0",statementDay:1,paymentDay:1,due:""});
    const seedExpense=()=>seed("transaction","fixture-expense",{title:"書籍與文具",notes:"",type:"expense",date:today,amount:"85000",account:"fixture-bank",target:"",targetAmount:"0",category:"學習",attachment:"",source:""});
    const seedSubscription=()=>seed("subscription","fixture-sub",{title:"閱讀服務",notes:"",type:"expense",scenario:"subscription",billingMode:"manual",currency:"TWD",amount:"15000",account:"fixture-bank",category:"",cycle:"month",interval:1,anchorDay:Number(today.slice(8)),next:today,state:"active",trial:"",url:""});
    const refresh=async()=>{await page.reload();await navigateLife(page,"財務");};


    await tab("資產負債");
    await add();
    await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增積欠",exact:true}).click();
    await page.getByRole("dialog",{name:"新增積欠"}).getByRole("button",{name:"其他積欠",exact:true}).click();
    let dialog=page.getByRole("dialog",{name:"新增其他負債"});
    await fill(dialog,"名稱","其他負債測試");
    await fill(dialog,"估值（TWD）","4200");
    await dialog.getByRole("button",{name:"儲存",exact:true}).click();
    await dialog.waitFor({state:"hidden"});
    await tab("財務目標");
    await enter("新增財務目標",async dialog=>{
      await fill(dialog,"名稱","旅行基金");
      await fill(dialog,"目標金額（TWD）","40000");
    });
    await page.getByRole("button",{name:"記錄資金異動"}).click();
    dialog=page.getByRole("dialog",{name:"新增資金異動"});
    await fill(dialog,"增加或減少金額（TWD）","7500");
    await dialog.getByRole("button",{name:"儲存",exact:true}).click();
    await dialog.waitFor({state:"hidden"});
    await tab("投資");
    await enter("新增投資商品",async dialog=>{
      await fill(dialog,"名稱","示範指數 ETF");
      await choose(dialog,"類型","etf");
      await fill(dialog,"目前單價（手動估值）（TWD）","125");
    });
    await enter("新增投資交易",async dialog=>{
      await fill(dialog,"名稱","本月定期投入");
      await dialog.getByLabel("投資商品",{exact:true}).selectOption({label:"示範指數 ETF"});
      await fill(dialog,"交易數量","10");
      await fill(dialog,"交易金額（含手續費及稅金）（TWD）","1000");
    });
    const holding=page.getByRole("button",{name:/示範指數 ETF/});
    await holding.getByText("NT$1,250",{exact:true}).waitFor();
    await holding.getByText(/\+NT\$250/).waitFor();
      assert.deepEqual(errors,[]);
    }));
    await t.test("響應式介面、截圖與金額隱藏",{timeout:45000},async()=>withPage(async ({page,errors})=>{
    const tab = async name => {
      const parent={記帳:"收支",帳戶:"資產",資產負債:"資產",投資:"資產",分析:"資產",預算:"總覽",財務目標:"總覽"};
      if(await page.getByRole("navigation",{name:"財務功能"}).count()===0){for(let i=0;i<2;i++){if(await page.getByRole("navigation",{name:"財務功能"}).count())break;await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}}
      const nav=page.getByRole("navigation",{name:"財務功能"});
      const button=nav.getByRole("button",{name:parent[name]??(name==="訂閱"?"週期款項":name),exact:true});
      await button.click();
      if(name==="分析")await page.getByRole("button",{name:"分析",exact:true}).click();
      if(name==="財務目標")await page.getByRole("button",{name:"查看財務目標",exact:true}).click();
    };
    const add=()=>page.locator(".finance-quick-add").click();
    const enter=async(entry,fillForm)=>{
      if(entry==="新增預算")await page.getByRole("button",{name:"新增預算",exact:true}).click();
      else {
        await add();
        if(entry==="新增帳戶"){await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增帳戶",exact:true}).click();await page.getByRole("button",{name:"新增帳戶",exact:true}).click();}
        if(entry==="新增投資商品"){
          await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"財務設定",exact:true}).click();
          await page.getByRole("button",{name:/^投資商品/}).click();
          await page.getByRole("button",{name:"新增商品",exact:true}).click();
        }
        if(entry==="新增投資交易")await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增投資",exact:true}).click();
      }
      const dialog=page.getByRole("dialog",{name:entry,exact:true});
      await fillForm(dialog);
      await dialog.getByRole("button",{name:"儲存",exact:true}).click();
      await dialog.waitFor({state:"hidden",timeout:6000}).catch(async error=>{throw new Error(error.message+"\n"+await dialog.innerText());});
      if(entry==="新增帳戶"||entry==="新增投資商品"){for(let i=0;i<2;i++)await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}
    };
    const choose=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).selectOption(value);
    const fill=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    const pick=async(dialog,label,choice)=>{
      await dialog.getByRole("button",{name:label,exact:true}).click();
      await page.getByRole("dialog").getByRole("button",{name:choice}).click();
    };
    const amount=async(dialog,value)=>{
      await dialog.getByRole("button",{name:"金額（TWD）",exact:true}).click();
      const keypad=page.getByRole("dialog",{name:"金額"});
      await keypad.getByLabel("金額",{exact:true}).fill(value);
      await keypad.getByRole("button",{name:"確認",exact:true}).click();
    };
    const openPlan=async name=>page.getByRole("region",{name:"週期款項",exact:true}).getByRole("button",{name:name+" 查看詳情",exact:true}).click();
    const seed=async (kind,id,payload)=>page.evaluate(async ({kind,id,payload})=>{
      const repository=window.lifeStorage.getLifeRepository();
      await repository.saveFinance({id,kind,payload,workspace_owner_id:"life-browser-a",revision:0,updated_at:Date.now(),deleted_at:null});
    },{kind,id,payload});
    const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
    const seedAccount=()=>seed("account","fixture-bank",{title:"日常帳戶",notes:"",type:"bank",currency:"TWD",opening:"2500000",opened:today,color:"#668377",archived:false,limit:"0",statementDay:1,paymentDay:1,due:""});
    const seedExpense=()=>seed("transaction","fixture-expense",{title:"書籍與文具",notes:"",type:"expense",date:today,amount:"85000",account:"fixture-bank",target:"",targetAmount:"0",category:"學習",attachment:"",source:""});
    const seedSubscription=()=>seed("subscription","fixture-sub",{title:"閱讀服務",notes:"",type:"expense",scenario:"subscription",billingMode:"manual",currency:"TWD",amount:"15000",account:"fixture-bank",category:"",cycle:"month",interval:1,anchorDay:Number(today.slice(8)),next:today,state:"active",trial:"",url:""});
    const refresh=async()=>{await page.reload();await navigateLife(page,"財務");};

    await seedAccount();await seedExpense();await seedSubscription();await refresh();
    await tab("訂閱");
    for (const [width,height,dark] of [[390,844,true],[430,932,false],[820,1180,false],[1180,820,true],[507,1180,false]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(dark=>document.documentElement.classList.toggle("dark",dark),dark);
      assert.ok(await page.locator("#life-content").evaluate(node=>node.scrollWidth<=node.clientWidth));
    }
    await page.setViewportSize({width:360,height:700});
    await page.evaluate(()=>document.documentElement.classList.remove("dark"));

    const out=process.env.FINANCE_SCREENSHOTS;
    if(out){
      fs.mkdirSync(out,{recursive:true});
      for(const [name,label,width,height,dark] of [
        ["overview-desktop","總覽",1440,1240,false],["analysis-desktop","分析",1440,1240,true],["transactions-tablet","記帳",820,1050,true],
        
        ["subscriptions-mobile","訂閱",390,900,true],["assets-desktop","資產負債",1280,960,false],
        
      ]){
        await page.setViewportSize({width,height});
        await page.evaluate(dark=>document.documentElement.classList.toggle("dark",dark),dark);
        await tab(label);
        await page.locator("#life-content").evaluate(node=>{node.scrollTop=0;});
        assert.ok(await page.locator("#life-content").evaluate(node=>node.scrollWidth<=node.clientWidth));
        await page.screenshot({path:path.join(out,"Nexus-Finance-"+name+".png"),animations:"disabled"});
      }
    }
    await tab("總覽");
    await page.getByRole("button", { name: "隱藏金額" }).click();
    assert.equal(await page.getByText(/NT\$[0-9]/).count(), 0);
    await tab("分析");
    assert.equal(await page.getByText(/NT\$[0-9]/).count(), 0);
    await page.getByRole("button",{name:"返回資產",exact:true}).click();
    await tab("總覽");
    await page.getByRole("heading", { name: "近期交易" }).waitFor();
    await page.getByRole("button", { name: "顯示金額" }).click();
      assert.deepEqual(errors,[]);
    }));
    await t.test("訂閱行事曆、付款及重新載入",{timeout:45000},async()=>withPage(async ({page,errors})=>{
    const tab = async name => {
      const parent={記帳:"收支",帳戶:"資產",資產負債:"資產",投資:"資產",分析:"資產",預算:"總覽",財務目標:"總覽"};
      if(await page.getByRole("navigation",{name:"財務功能"}).count()===0){for(let i=0;i<2;i++){if(await page.getByRole("navigation",{name:"財務功能"}).count())break;await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}}
      const nav=page.getByRole("navigation",{name:"財務功能"});
      const button=nav.getByRole("button",{name:parent[name]??(name==="訂閱"?"週期款項":name),exact:true});
      await button.click();
      if(name==="分析")await page.getByRole("button",{name:"分析",exact:true}).click();
      if(name==="財務目標")await page.getByRole("button",{name:"查看財務目標",exact:true}).click();
    };
    const add=()=>page.locator(".finance-quick-add").click();
    const enter=async(entry,fillForm)=>{
      if(entry==="新增預算")await page.getByRole("button",{name:"新增預算",exact:true}).click();
      else {
        await add();
        if(entry==="新增帳戶"){await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增帳戶",exact:true}).click();await page.getByRole("button",{name:"新增帳戶",exact:true}).click();}
        if(entry==="新增投資商品"){
          await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"財務設定",exact:true}).click();
          await page.getByRole("button",{name:/^投資商品/}).click();
          await page.getByRole("button",{name:"新增商品",exact:true}).click();
        }
        if(entry==="新增投資交易")await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增投資",exact:true}).click();
      }
      const dialog=page.getByRole("dialog",{name:entry,exact:true});
      await fillForm(dialog);
      await dialog.getByRole("button",{name:"儲存",exact:true}).click();
      await dialog.waitFor({state:"hidden",timeout:6000}).catch(async error=>{throw new Error(error.message+"\n"+await dialog.innerText());});
      if(entry==="新增帳戶"||entry==="新增投資商品"){for(let i=0;i<2;i++)await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}
    };
    const choose=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).selectOption(value);
    const fill=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    const pick=async(dialog,label,choice)=>{
      await dialog.getByRole("button",{name:label,exact:true}).click();
      await page.getByRole("dialog").getByRole("button",{name:choice}).click();
    };
    const amount=async(dialog,value)=>{
      await dialog.getByRole("button",{name:"金額（TWD）",exact:true}).click();
      const keypad=page.getByRole("dialog",{name:"金額"});
      await keypad.getByLabel("金額",{exact:true}).fill(value);
      await keypad.getByRole("button",{name:"確認",exact:true}).click();
    };
    const openPlan=async name=>page.getByRole("region",{name:"週期款項",exact:true}).getByRole("button",{name:name+" 查看詳情",exact:true}).click();
    const seed=async (kind,id,payload)=>page.evaluate(async ({kind,id,payload})=>{
      const repository=window.lifeStorage.getLifeRepository();
      await repository.saveFinance({id,kind,payload,workspace_owner_id:"life-browser-a",revision:0,updated_at:Date.now(),deleted_at:null});
    },{kind,id,payload});
    const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
    const seedAccount=()=>seed("account","fixture-bank",{title:"日常帳戶",notes:"",type:"bank",currency:"TWD",opening:"2500000",opened:today,color:"#668377",archived:false,limit:"0",statementDay:1,paymentDay:1,due:""});
    const seedExpense=()=>seed("transaction","fixture-expense",{title:"書籍與文具",notes:"",type:"expense",date:today,amount:"85000",account:"fixture-bank",target:"",targetAmount:"0",category:"學習",attachment:"",source:""});
    const seedSubscription=()=>seed("subscription","fixture-sub",{title:"閱讀服務",notes:"",type:"expense",scenario:"subscription",billingMode:"manual",currency:"TWD",amount:"15000",account:"fixture-bank",category:"",cycle:"month",interval:1,anchorDay:Number(today.slice(8)),next:today,state:"active",trial:"",url:""});
    const refresh=async()=>{await page.reload();await navigateLife(page,"財務");};

    await seedAccount();await seedSubscription();await refresh();
    await navigateLife(page, "日曆");
    await page.getByRole("button",{name:"日檢視",exact:true}).click();
    await page.locator(".life-all-day").getByRole("button",{name:/(預計扣款|待確認) · 閱讀服務/}).waitFor();
    await page.getByRole("button",{name:"週檢視",exact:true}).click();
    await page.locator(".life-all-day").getByRole("button",{name:/(預計扣款|待確認) · 閱讀服務/}).click();
    assert.equal(await page.getByRole("dialog").count(),0);
    const calendarDetails=page.getByRole("complementary",{name:"日期詳情"});
    const recurringItem=calendarDetails.locator("details").filter({has:page.locator("summary").filter({hasText:"閱讀服務"})});
    await recurringItem.locator("summary").click();
    await recurringItem.getByRole("button",{name:"開啟來源"}).click();
    await page.getByRole("dialog",{name:"閱讀服務",exact:true}).waitFor({state:"visible"});
    await page.keyboard.press("Escape");
    await page.getByRole("dialog",{name:"閱讀服務",exact:true}).waitFor({state:"hidden"});
    await tab("訂閱");
    await openPlan("閱讀服務");
    await page.getByRole("dialog",{name:"閱讀服務",exact:true}).getByRole("button",{name:"確認扣款",exact:true}).click();
    const payment=page.getByRole("dialog",{name:"確認扣款",exact:true});
    await payment.getByRole("button",{name:"確認扣款",exact:true}).click();
    await payment.waitFor({state:"hidden"});
    await page.keyboard.press("Escape");
    await page.getByRole("dialog",{name:"閱讀服務",exact:true}).waitFor({state:"hidden"});
    await openPlan("閱讀服務");
    const paidPlan=page.getByRole("dialog",{name:"閱讀服務",exact:true});
    await paidPlan.getByRole("button",{name:"歷史紀錄",exact:true}).click();
    await paidPlan.getByText(/已付款/).first().waitFor();
    await page.keyboard.press("Escape");
    await tab("記帳");
    await page.getByRole("button",{name:/^閱讀服務/}).waitFor();
    await page.reload();
    await navigateLife(page, "財務");
    await tab("帳戶");
    await page.getByRole("button",{name:/日常帳戶/}).waitFor();
      assert.deepEqual(errors,[]);
    }));
    await t.test("行程單次編輯及計時持久化",{timeout:45000},async()=>withPage(async ({page,errors})=>{
    const tab = async name => {
      const parent={記帳:"收支",帳戶:"資產",資產負債:"資產",投資:"資產",分析:"資產",預算:"總覽",財務目標:"總覽"};
      if(await page.getByRole("navigation",{name:"財務功能"}).count()===0){for(let i=0;i<2;i++){if(await page.getByRole("navigation",{name:"財務功能"}).count())break;await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}}
      const nav=page.getByRole("navigation",{name:"財務功能"});
      const button=nav.getByRole("button",{name:parent[name]??(name==="訂閱"?"週期款項":name),exact:true});
      await button.click();
      if(name==="分析")await page.getByRole("button",{name:"分析",exact:true}).click();
      if(name==="財務目標")await page.getByRole("button",{name:"查看財務目標",exact:true}).click();
    };
    const add=()=>page.locator(".finance-quick-add").click();
    const enter=async(entry,fillForm)=>{
      if(entry==="新增預算")await page.getByRole("button",{name:"新增預算",exact:true}).click();
      else {
        await add();
        if(entry==="新增帳戶"){await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增帳戶",exact:true}).click();await page.getByRole("button",{name:"新增帳戶",exact:true}).click();}
        if(entry==="新增投資商品"){
          await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"財務設定",exact:true}).click();
          await page.getByRole("button",{name:/^投資商品/}).click();
          await page.getByRole("button",{name:"新增商品",exact:true}).click();
        }
        if(entry==="新增投資交易")await page.getByRole("dialog",{name:"新增資產"}).getByRole("button",{name:"新增投資",exact:true}).click();
      }
      const dialog=page.getByRole("dialog",{name:entry,exact:true});
      await fillForm(dialog);
      await dialog.getByRole("button",{name:"儲存",exact:true}).click();
      await dialog.waitFor({state:"hidden",timeout:6000}).catch(async error=>{throw new Error(error.message+"\n"+await dialog.innerText());});
      if(entry==="新增帳戶"||entry==="新增投資商品"){for(let i=0;i<2;i++)await page.getByRole("region",{name:"財務",exact:true}).getByRole("button",{name:"返回",exact:true}).click();}
    };
    const choose=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).selectOption(value);
    const fill=(dialog,label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    const pick=async(dialog,label,choice)=>{
      await dialog.getByRole("button",{name:label,exact:true}).click();
      await page.getByRole("dialog").getByRole("button",{name:choice}).click();
    };
    const amount=async(dialog,value)=>{
      await dialog.getByRole("button",{name:"金額（TWD）",exact:true}).click();
      const keypad=page.getByRole("dialog",{name:"金額"});
      await keypad.getByLabel("金額",{exact:true}).fill(value);
      await keypad.getByRole("button",{name:"確認",exact:true}).click();
    };
    const openPlan=async name=>page.getByRole("region",{name:"週期款項",exact:true}).getByRole("button",{name:name+" 查看詳情",exact:true}).click();
    const seed=async (kind,id,payload)=>page.evaluate(async ({kind,id,payload})=>{
      const repository=window.lifeStorage.getLifeRepository();
      await repository.saveFinance({id,kind,payload,workspace_owner_id:"life-browser-a",revision:0,updated_at:Date.now(),deleted_at:null});
    },{kind,id,payload});
    const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
    const seedAccount=()=>seed("account","fixture-bank",{title:"日常帳戶",notes:"",type:"bank",currency:"TWD",opening:"2500000",opened:today,color:"#668377",archived:false,limit:"0",statementDay:1,paymentDay:1,due:""});
    const seedExpense=()=>seed("transaction","fixture-expense",{title:"書籍與文具",notes:"",type:"expense",date:today,amount:"85000",account:"fixture-bank",target:"",targetAmount:"0",category:"學習",attachment:"",source:""});
    const seedSubscription=()=>seed("subscription","fixture-sub",{title:"閱讀服務",notes:"",type:"expense",scenario:"subscription",billingMode:"manual",currency:"TWD",amount:"15000",account:"fixture-bank",category:"",cycle:"month",interval:1,anchorDay:Number(today.slice(8)),next:today,state:"active",trial:"",url:""});
    const refresh=async()=>{await page.reload();await navigateLife(page,"財務");};


    await navigateLife(page, "日曆");
    await page.getByRole("button",{name:"新增",exact:true}).click();
    await page.getByRole("button",{name:"新增行程",exact:true}).click();
    let dialog=page.getByRole("dialog",{name:"新增行程",exact:true});
    await fill(dialog,"名稱","每週回顧");
    await dialog.getByLabel("全天",{exact:true}).check();
    await choose(dialog,"頻率","week");
    await fill(dialog,"重複次數","3");
    await dialog.getByRole("button",{name:"儲存行程"}).click();
    await dialog.waitFor({state:"hidden"});
    await page.getByRole("button",{name:"週檢視",exact:true}).click();
    await page.getByRole("button",{name:"下一期間",exact:true}).click();
    await page.locator(".life-calendar-layout > div").getByRole("button",{name:/每週回顧/}).first().click();
    const calendarDetails=page.getByRole("complementary",{name:"日期詳情"});
    const scheduleItem=calendarDetails.locator("details").filter({has:page.locator("summary").filter({hasText:"每週回顧"})});
    await scheduleItem.locator("summary").click();
    await scheduleItem.getByRole("button",{name:"編輯",exact:true}).click();
    dialog=page.getByRole("dialog",{name:"編輯行程",exact:true});
    await choose(dialog,"套用範圍","single");
    await fill(dialog,"名稱","單次回顧");
    await dialog.getByRole("button",{name:"儲存行程"}).click();
    await page.locator(".life-all-day").getByRole("button",{name:/單次回顧/}).waitFor();

    await navigateLife(page, "計時工具");
    await page.getByRole("button",{name:"碼錶",exact:true}).click();
    await page.getByRole("button",{name:"開始",exact:true}).click();
    await page.reload();
    await navigateLife(page, "計時工具");
    await page.getByRole("button",{name:"暫停",exact:true}).click();
    await page.getByRole("button",{name:"儲存計時結果",exact:true}).click();
    await page.getByRole("heading",{name:"計時紀錄"}).waitFor();
    await page.getByRole("button",{name:"儲存計時結果",exact:true}).waitFor({state:"hidden"});
    await page.getByRole("listitem").filter({hasText:/碼錶.*秒/}).waitFor();
      assert.deepEqual(errors,[]);
    }));

  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
