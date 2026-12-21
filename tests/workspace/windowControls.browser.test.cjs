const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');

test('dictionary header and window control clearance', async t => {
  const from = require('node:path').resolve('src/app/globals.css');
  const {css} = await require('postcss')([require('@tailwindcss/postcss')()])
    .process(fs.readFileSync(from, 'utf8'), {from});
  const {outputFiles} = await require('esbuild').build({
    stdin: {resolveDir:process.cwd(), loader:'tsx', contents:`
      import {createRoot} from 'react-dom/client';
      import {PageHeader,WorkspaceNavigationProvider} from './src/components/WorkspaceNavigation';
      createRoot(document.querySelector('main')).render(
        <WorkspaceNavigationProvider open={()=>{}}>
          <div className="dictionary-frame mx-auto max-w-5xl">
            <PageHeader title="字典管理" onBack={()=>{}} actions={[1,2,3].map(i=><button key={i} className="w-11">{i}</button>)}/>
          </div>
        </WorkspaceNavigationProvider>);`},
    plugins:[{name:'stubs',setup(b){
      b.onResolve({filter:/LanguageContext|^next\/link$/},args=>({path:args.path,namespace:'stub'}));
      b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export default ()=>null; export const usePaginationLanguage=()=>({t:k=>k})'}));
    }}], bundle:true, write:false, jsx:'automatic'
  });
  const browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
  t.after(()=>browser.close());
  for(const [platform,touches,standalone,inset] of [
    ['MacIntel',5,true,72],['MacIntel',5,false,0],['MacIntel',0,true,0],['iPhone',5,true,0]
  ]) {
    const page=await browser.newPage();
    await page.setContent('<main></main>');
    await page.addStyleTag({content:css});
    await page.evaluate(([p,n,s])=>Object.defineProperties(navigator,{
      platform:{value:p},maxTouchPoints:{value:n},standalone:{value:s}
    }) && null,[platform,touches,standalone]);
    await page.addScriptTag({content:outputFiles[0].text});
    for(const width of [375,820,1280]){
      await page.setViewportSize({width,height:700});
      const header=page.locator('header');
      const box=await header.boundingBox({timeout:3000});
      assert.equal(box.height,56);
      assert.equal(box.y,0);
      assert.equal((await page.locator('[data-window-leading]').boundingBox()).x,box.x+Math.max(inset,width<=480?6:12));
      assert.ok((await page.locator('.workspace-brand').boundingBox()).width>0);
      assert.ok(await header.evaluate(el=>el.scrollWidth<=el.clientWidth));
    }
    await page.close();
  }
});
