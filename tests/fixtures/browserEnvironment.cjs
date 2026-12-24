const {build}=require('esbuild');
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
async function buildFixture(entry,options={}){
 return build({absWorkingDir:root,entryPoints:[entry],bundle:true,jsx:'automatic',...options});
}
async function fixtureCss(){
 const from=path.join(root,'src/app/globals.css');
 return (await require('postcss')([require('@tailwindcss/postcss')({base:root})]).process(fs.readFileSync(from,'utf8'),{from})).css;
}
async function listenFixture(server){
 await new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(0,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});
 });
 return 'http://127.0.0.1:'+server.address().port;
}
async function closeFixture(server){
 if(!server.listening)return;
 await new Promise((resolve,reject)=>{
  server.close(error=>error?reject(error):resolve());
  server.closeAllConnections?.();
 });
}
async function launchBrowser(kind='chromium',options={}){
 if(!['chromium','webkit'].includes(kind))throw Error('Unknown browser: '+kind);
 const engine=kind==='webkit'?webkit:chromium;
 return engine.launch({executablePath:kind==='webkit'?process.env.WEBKIT_EXECUTABLE:process.env.BROWSER_EXECUTABLE||'/usr/bin/chromium',...(kind==='chromium'?{args:['--no-sandbox']}:{}),...options});
}
async function serveFixture(t,{js,css='',module=true,handler}){
 const server=http.createServer(async(req,res)=>{
  try{
   if(handler&&await handler(req,res))return;
   const pathname=new URL(req.url,'http://localhost').pathname;
   if(pathname==='/fixture.js'){res.setHeader('content-type','text/javascript');res.end(js);}
   else if(pathname==='/fixture.css'){res.setHeader('content-type','text/css');res.end(css);}
   else{res.setHeader('content-type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script '+(module?'type="module" ':'')+'src="/fixture.js"></script>');}
  }catch(error){if(!res.headersSent)res.statusCode=500;res.end(String(error.message));}
 });
 const url=await listenFixture(server);
 t.after(()=>closeFixture(server));
 return url;
}
module.exports={root,buildFixture,fixtureCss,listenFixture,closeFixture,launchBrowser,serveFixture};
