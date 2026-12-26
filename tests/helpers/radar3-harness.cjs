// shared dev harness: serves the real app (fixtures), opens consult phase
const {chromium,webkit}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path');
const root=path.resolve(process.env.R3_ROOT||path.resolve(__dirname,'..','..')),fixture=fs.readFileSync(path.join(root,'tests/browser-fixture.js'),'utf8');
exports.serve=async()=>{const server=http.createServer((req,res)=>{let f=decodeURIComponent(req.url.split('?')[0]);if(f==='/')f='/index.html';const full=path.join(root,f);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
  try{let b=fs.readFileSync(full);if(f==='/index.html')b=Buffer.from(b.toString().replace('<head>','<head><script>'+fixture.replace(/<\/script/gi,'<\\/script')+'</script>'));res.setHeader('Content-Type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream');res.end(b)}catch{res.writeHead(404).end()}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));return{server,port:server.address().port}};
exports.open=async(browser,port,vp,opts={})=>{const ctx=await browser.newContext({viewport:vp,permissions:['microphone'],serviceWorkers:'block',...opts}),page=await ctx.newPage();page.setDefaultTimeout(40000);page.on('dialog',d=>d.accept());page.__errs=[];page.on('pageerror',e=>page.__errs.push(e.message));
  const origin='http://127.0.0.1:'+port;await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());await ctx.routeWebSocket('**/*',ws=>ws.close());
  await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.currentProf?.clinical_access&&window.nexaRadar&&document.getElementById('nfStart'));
  if(process.env.R3_REFERENCE==='1'){
    await page.waitForFunction(()=>window.nexaRadarVisualFlow18130&&window.nexaRadarAutoReview1812&&window.nexaRadarPsMode18131);
    if(await page.evaluate(()=>document.body.dataset.nexaClinicalPhase!=='consult'))
      await page.evaluate(()=>document.getElementById('nexaNewCaseBtn').click());
  }else if(await page.evaluate(()=>document.body.dataset.nexaClinicalPhase!=='consult')){
    // no celular o app vai sozinho do Início ao Atendimento durante a montagem; a espera abaixo continua exigindo a chegada
    try{await page.locator('#nexaNewCaseBtn').click({timeout:4000})}catch(e){if(await page.evaluate(()=>document.body.dataset.nexaClinicalPhase!=='consult'))throw e}
  }
  await page.waitForFunction(()=>document.body.dataset.nexaClinicalPhase==='consult');return page};
exports.chromium=chromium;exports.webkit=webkit;
