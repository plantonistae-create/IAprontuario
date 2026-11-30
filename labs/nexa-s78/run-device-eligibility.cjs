// Runs device-eligibility.html in Playwright engines (EMULATED; not a unit computer). Serves the file on 127.0.0.1 only.
const {chromium,webkit}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'device-eligibility.html'));
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html; charset=utf-8'});r.end(html)}).listen(0,'127.0.0.1',async()=>{
  const url='http://127.0.0.1:'+srv.address().port+'/?auto=1';let bad=0;
  for(const [n,l] of [['chromium',chromium],['webkit',webkit]]){const b=await l.launch({headless:true});const p=await (await b.newContext()).newPage();await p.goto(url);await p.waitForFunction(()=>window.__nexaEligibility);
    const o=await p.evaluate(()=>window.__nexaEligibility);console.log('==',n,o.verdict);for(const r of o.results)console.log(r.id,r.status.padEnd(6),r.req.slice(0,60));
    if(!['AUTOMATICO_OK_PENDENTE_MANUAL','NAO_APTO'].includes(o.verdict)||o.results.length!==15)bad++;await b.close()}
  srv.close();process.exit(bad?1:0)});
