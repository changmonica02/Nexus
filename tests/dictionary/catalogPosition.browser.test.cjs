const test=require('node:test'),assert=require('node:assert/strict')
const {chromium}=require('playwright'),{build}=require('esbuild')
test('back restores card position even if an earlier word disappears',async t=>{
 const js=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react'
 import {createRoot} from 'react-dom/client'
 import {useCatalogPosition} from './src/features/dictionary/useCatalogPosition'
 function Catalog(){
   const [open,setOpen]=React.useState(false)
   const [removed,setRemoved]=React.useState(false)
   const ref=useCatalogPosition("water:3",!open,'admin')
   return <main style={{height:400,overflowY:'auto'}}>{open?
     <button onClick={()=>{setRemoved(true);setOpen(false)}}>back</button>:
     <ul ref={ref}>{Array.from({length:100},(_,i)=>removed&&i===1?null:<li key={i} data-entry={i} style={{height:60}}>
       <button onClick={()=>setOpen(true)}>word{i}</button></li>)}</ul>}</main>
 }
 createRoot(document.getElementById('app')).render(<Catalog/>)
 `},bundle:true,write:false})
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']})
 t.after(()=>browser.close())
 const page=await browser.newPage()
 await page.route('https://nexus.invalid/**',r=>r.fulfill({contentType:'text/html',body:'<div id="app"></div>'}))
 await page.goto('https://nexus.invalid/dictionary/admin')
 await page.addScriptTag({content:js.outputFiles[0].text})
 const button=page.getByText('word60',{exact:true})
 await button.scrollIntoViewIfNeeded()
 const y=(await button.boundingBox()).y
 await button.click()
 await page.getByText('back',{exact:true}).click()
 await button.waitFor()
 assert.equal((await button.boundingBox()).y,y)
})
