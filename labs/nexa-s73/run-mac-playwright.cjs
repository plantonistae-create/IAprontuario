// Runs the automatic part of windows-selftest.html in Playwright browsers on this machine (EMULATED/desktop-automation evidence; NOT a Windows run).
const {chromium,webkit}=require('playwright');const {start}=require('./serve-selftest.cjs');const fs=require('fs'),path=require('path');
(async()=>{const out={};const which=process.argv[2]||'both';const srv=await start({});const url='http://127.0.0.1:'+srv.address().port+'/?auto=1';
 for(const [n,l] of [['chromium',chromium],['webkit',webkit]]){if(which!=='both'&&which!==n)continue;
  const b=await l.launch({headless:true,args:n==='chromium'?['--autoplay-policy=no-user-gesture-required']:[]});const c=await b.newContext();await c.newPage();const p=await c.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  try{await p.goto(url);await p.waitForFunction(()=>{try{const r=JSON.parse(localStorage.getItem('nexa-s73-results')||'{}');return r.tests&&r.tests.A09&&document.getElementById('state').textContent.includes('automáticos concluídos')}catch{return false}},null,{timeout:120000});
   out[n]=await p.evaluate(()=>JSON.parse(localStorage.getItem('nexa-s73-results')));}catch(e){out[n]={error:e.message.split('\n')[0],pageerrors:errs.slice(0,3),partial:await p.evaluate(()=>localStorage.getItem('nexa-s73-results')).catch(()=>null)}}
  await b.close()}
 srv.close();for(const [n,r] of Object.entries(out)){console.log('==',n);if(r.error){console.log('ERROR',r.error,r.pageerrors);if(r.partial)for(const [k,t] of Object.entries(JSON.parse(r.partial).tests||{}))console.log(k,t.status,t.detail.slice(0,120));continue}
  for(const [k,t] of Object.entries(r.tests))console.log(k,t.status,t.detail.slice(0,140))}
 fs.writeFileSync(path.join(__dirname,'out','mac-playwright-results.json'),JSON.stringify(out,null,1))})();
