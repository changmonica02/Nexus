const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {buildFixture,fixtureCss,serveFixture,launchBrowser}=require('../fixtures/browserEnvironment.cjs');

test('all 14 themes retain isolated previews and share live dashboard material on mobile, tablet and desktop',{timeout:120000},async t=>{
 const bundle=await buildFixture('tests/fixtures/themeVisual.jsx',{write:false,format:'esm'});
 const url=await serveFixture(t,{js:bundle.outputFiles[0].text,css:await fixtureCss()});
 const browser=await launchBrowser(process.env.LIFE_BROWSER||'chromium');
 t.after(()=>browser.close());
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);
 await page.locator('.nexus-theme-preview').first().waitFor();
 const themes=await page.evaluate(()=>window.visualThemes);
 assert.equal(themes.length,14);
 assert.equal(new Set(themes).size,14);
 const props=['backgroundColor','backgroundImage','color','borderRadius','boxShadow','borderColor','padding'];
 const selectors=['.nexus-home-shell','.nexus-progress-card','.milestone-appearance','[data-milestone-home-face]','.theme-primary'];
 const read=()=>page.evaluate(({props,selectors})=>{
  const readGroup=root=>selectors.map(s=>{
   const el=root.matches(s)?root:root.querySelector(s);
   const c=getComputedStyle(el);return Object.fromEntries(props.map(p=>[p,c[p]]));
  });
  return {live:readGroup(document.querySelector('[data-visual-live]')),previews:Object.fromEntries([...document.querySelectorAll('.nexus-theme-preview')].map(el=>[el.dataset.theme,readGroup(el)]))};
 },{props,selectors});
 for(const width of [390,768,1440]){
  await page.setViewportSize({width,height:900});
  await page.evaluate(()=>window.setVisualTheme('light'));
  const baseline=await read();
  assert.equal(baseline.live[0].backgroundColor,'rgb(255, 255, 255)','classic remains a white canvas');
  assert.equal(baseline.live[0].backgroundImage,'none','classic gains no new decoration');
  for(const theme of themes){
   await page.evaluate(id=>window.setVisualTheme(id),theme);
   const {live,previews}=await read();
   assert.deepEqual(previews,baseline.previews,theme+' must not recolor any preview at '+width);
   // The miniature has a scaled outer frame; the real components must use the same material.
   for(let i=0;i<selectors.length;i++){
    for(const prop of ['backgroundColor','backgroundImage','color','borderRadius','boxShadow','borderColor']){
     assert.equal(previews[theme][i][prop],live[i][prop],theme+' '+selectors[i]+' '+prop+' at '+width);
    }
   }
   if(theme==='candyland'){
    const sizes=await page.locator('[data-visual-live] [data-home-ticket]').evaluate(el=>[...el.children].filter(c=>c.matches('.nexus-progress-card,.milestone-appearance')).map(c=>({width:c.getBoundingClientRect().width,height:c.getBoundingClientRect().height})));
    assert.equal(sizes.length,2);assert.ok(Math.abs(sizes[0].width-sizes[1].width)<=1);assert.ok(Math.abs(sizes[0].height-sizes[1].height)<=1);
    assert.notEqual(live[1].backgroundColor,live[2].backgroundColor,'pastel cards retain distinct fills');
   }
   if(process.env.NEXUS_THEME_SCREENSHOTS){
    fs.mkdirSync(process.env.NEXUS_THEME_SCREENSHOTS,{recursive:true});
    await page.locator('[data-visual-live]').screenshot({path:path.join(process.env.NEXUS_THEME_SCREENSHOTS,width+'-'+theme+'.png')});
   }
  }
 }
 assert.deepEqual(errors,[]);
});

test('scheduled study front/back across 14 themes and three viewports, with Showa artwork and classic preserved',{timeout:120000},async t=>{
 const bundle=await buildFixture('tests/fixtures/themeStudyVisual.jsx',{write:false,format:'esm',define:{'process.env':JSON.stringify({NODE_ENV:'development'})}});
 const url=await serveFixture(t,{js:bundle.outputFiles[0].text,css:await fixtureCss()});
 const browser=await launchBrowser(process.env.LIFE_BROWSER||'chromium');t.after(()=>browser.close());
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'?case=unlinked');
 const card=page.locator('[data-study-card]');
 await card.waitFor({timeout:10000}).catch(async e=>{throw Error(e.message+'\n'+errors.join('\n')+'\n'+await page.locator('body').innerText());});
 const themes=await page.evaluate(()=>window.visualThemes);
 const take=async (width,theme,side)=>{
  const state=await card.evaluate(el=>{
   const s=getComputedStyle(el),r=el.getBoundingClientRect(),word=el.querySelector('[data-study-word]').getBoundingClientRect();
   return {image:s.backgroundImage,bg:s.backgroundColor,ink:s.color,radius:s.borderRadius,inside:word.left>=r.left-1&&word.right<=r.right+1,overflow:document.documentElement.scrollWidth>innerWidth};
  });
  assert.ok(state.inside,theme+' word stays in card '+width+' '+side);
  assert.equal(state.overflow,false,theme+' page has no horizontal overflow '+width+' '+side);
  if(theme==='light'&&side==='front')assert.equal(state.image,'none');
  if(theme==='showa'&&side==='front')assert.ok(state.image.includes('data:image/svg+xml')&&state.image.includes('linear-gradient'),'Showa camellia artwork and paper material');
  if(process.env.NEXUS_THEME_SCREENSHOTS){
   fs.mkdirSync(process.env.NEXUS_THEME_SCREENSHOTS,{recursive:true});
   await card.screenshot({path:path.join(process.env.NEXUS_THEME_SCREENSHOTS,width+'-'+theme+'-'+side+'.png')});
  }
 };
 for(const width of [390,768,1440]){
  await page.setViewportSize({width,height:900});
  for(const theme of themes){
   await page.evaluate(theme=>window.setVisualTheme(theme),theme);
   await page.locator('[data-study-card][data-side="front"]').waitFor();
   await take(width,theme,'front');
   await page.getByRole('button',{name:'翻至答案',exact:true}).click();
   await page.locator('[data-study-card][data-side="back"]').waitFor();
   await take(width,theme,'back');
   await page.getByRole('button',{name:'翻回題目',exact:true}).click();
  }
 }
});
