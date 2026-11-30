// Runs the automatic + report phases of windows-selftest.html in Playwright browsers on this machine.
// EMULATED / desktop-automation evidence ONLY: not a Windows run, not a physical device. Sleep/wake uses ?simgap=1 (injected clock jump) and is reported NOT_RUN by design.
// usage: node run-mac-playwright.cjs [chromium|webkit|both]
const {chromium,webkit}=require('playwright');const {start}=require('./serve-selftest.cjs');const T=require('./report-tools.js');const fs=require('fs'),path=require('path');
const FAKE={names:['LAB-PC-0042','jsilva','HOSP-DOM','C:\\Users\\jsilva\\AppData\\Local\\Temp','C:\\Users\\jsilva\\Downloads\\NEXA-S79-WINDOWS-PACKAGE'],
  ip:'192.168.15.77',unc:'\\\\FILESRV01\\share\\x',url:'https://intranet.hospital.local/portal'};
function fakeReport(autoReport){return{suite:'nexa-s79-windows-package',version:1,synthetic:true,environment:{windows:'Microsoft Windows 10 Pro',build:'19045',ramGB:8,hostHash:'0123456789ab',computerName:'LAB-PC-0042',userName:'jsilva'},
  browsers:{edge:{installed:true,version:'120.0.2210.91',policies:{HKLMDownloadDirectory:FAKE.names[3],HKLMHomepage:FAKE.url,note:'host LAB-PC-0042 ip '+FAKE.ip+' share '+FAKE.unc},reports:{auto:autoReport},lockEvaluation:'NOT_RUN (-SkipLock)',resources:{samples:6,cpuAvgPct:3.1,cpuMaxPct:9.4,workingSetMaxMB:410,processCountMax:7},mic:'NOT_RUN (-SkipMic)'}},restart:null}}
(async()=>{const out={label:'EMULATED (Playwright headless on macOS) - NOT Windows, NOT physical',results:{}};const which=process.argv[2]||'both';let failed=0;const chk=(n,c,d)=>{console.log((c?'ok   ':'FAIL ')+n+(d?' | '+d:''));if(!c)failed++};
 const attest={E11:'y',E12:'y',E13:'y',E14:'n',E15:''};const srv=await start({attest});const base='http://127.0.0.1:'+srv.address().port+'/';
 for(const [n,l] of [['chromium',chromium],['webkit',webkit]]){if(which!=='both'&&which!==n)continue;console.log('== '+n+' (EMULATED)');
  const b=await l.launch({headless:true,args:n==='chromium'?['--autoplay-policy=no-user-gesture-required']:[]});const c=await b.newContext();const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));const res={};out.results[n]=res;
  try{await p.goto(base+'?auto=1');await p.waitForFunction(()=>{try{const r=JSON.parse(localStorage.getItem('nexa-s73-results')||'{}');return r.tests&&r.tests.A09&&document.getElementById('state').textContent.includes('automáticos concluídos')}catch{return false}},null,{timeout:150000});
   const r=await p.evaluate(()=>JSON.parse(localStorage.getItem('nexa-s73-results')));res.auto=r;
   for(const [k,t] of Object.entries(r.tests))console.log('   '+k+' '+t.status+' '+t.detail.slice(0,150));
   for(const id of ['A01','A02','A03','A04','A05','A06','A07','A08','C01','C02','C03'])chk(n+' '+id+' PASS',r.tests[id]&&r.tests[id].status==='PASS',r.tests[id]&&r.tests[id].detail.slice(0,80));
   chk(n+' E00 attest-pending -> NOT_RUN (E15 not answered) and E14 answered n -> FAIL verdict',r.tests.E00&&r.tests.E00.status==='FAIL');
   const E=r.eligibility;chk(n+' eligibility has E01..E15',E&&E.results.length===15&&E.results.map(x=>x.id).join()==='E01,E02,E03,E04,E05,E06,E07,E08,E09,E10,E11,E12,E13,E14,E15');
   chk(n+' eligibility automatic E01-E05,E08 PASS',['E01','E02','E03','E04','E05','E08'].every(id=>E.results.find(x=>x.id===id).status==='PASS'));
   chk(n+' attestation recorded (E11 y=PASS, E14 n=FAIL, E15 blank=NOT_RUN)',E.results.find(x=>x.id==='E11').status==='PASS'&&E.results.find(x=>x.id==='E14').status==='FAIL'&&E.results.find(x=>x.id==='E15').status==='NOT_RUN');
   const rs=r.perf&&r.perf.resources;chk(n+' resource summary has append p50/p95/max',rs&&rs.appendMs&&rs.appendMs.p95>=rs.appendMs.p50&&rs.appendMs.max>=rs.appendMs.p95,JSON.stringify(rs&&rs.appendMs)+' heap='+JSON.stringify(rs&&rs.heapUsedMB)+' idb='+JSON.stringify(rs&&rs.idbUsageMB));
   chk(n+' 10 consultations timed',r.perf.consultations.length===10&&r.perf.consultations.every(x=>x.ms>=0));
   // C04 emulated suspend/resume
   const p2=await c.newPage();await p2.goto(base+'?phase=sleep&simgap=1');await p2.waitForFunction(()=>{try{return JSON.parse(localStorage.getItem('nexa-s73-results')||'{}').tests.C04}catch{return false}},null,{timeout:120000});
   const c04=await p2.evaluate(()=>JSON.parse(localStorage.getItem('nexa-s73-results')).tests.C04);res.sleepEmulated=c04;console.log('   C04(sim) '+c04.status+' '+c04.detail.slice(0,200));
   if(n==='chromium')chk(n+' C04 simulated gap is NOT counted as PASS (NOT_RUN + EMULADO + logic PASS)',c04.status==='NOT_RUN'&&/^EMULADO/.test(c04.detail)&&/Logica de verificacao: PASS/.test(c04.detail)&&/lacuna de relogio 2\d{4} ms/.test(c04.detail));
   else chk(n+' C04 (WebKit delivers 1 chunk per recording: no per-second cadence, clock-gap logic cannot complete) stays NOT_RUN, never PASS',c04.status==='NOT_RUN');
   // sanitized summary over a fake environment
   srv.state.finalInput=JSON.stringify({names:FAKE.names,report:fakeReport(r)});srv.state.finalOut=null;const p3=await c.newPage();await p3.goto(base+'?phase=summary');
   for(let i=0;i<100&&!srv.state.finalOut;i++)await new Promise(r=>setTimeout(r,100));const fo=srv.state.finalOut;
   chk(n+' summary produced',!!fo);if(fo){res.summary={overall:fo.overall,counts:fo.counts,leaks:fo.leaks};const all=fo.json+fo.md+fo.html;
    chk(n+' no leaks reported',fo.leaks.length===0,JSON.stringify(fo.leaks));
    for(const s of [...FAKE.names,'jsilva','LAB-PC-0042','192.168.15.77','FILESRV01','hospital.local','AppData'])chk(n+' no "'+s.slice(0,24)+'" in json/md/html',!all.includes(s));
    chk(n+' statement + hash only',fo.md.includes('SINTETICO - sem paciente real')&&fo.html.includes('SINTETICO - sem paciente real')&&JSON.parse(fo.json).statement==='SINTETICO - sem paciente real'&&all.includes('0123456789ab'));
    chk(n+' PASS/FAIL/NOT_RUN per item in md',/\| PASS \|/.test(fo.md)&&/\| FAIL \|/.test(fo.md)&&/\| NOT_RUN \|/.test(fo.md),'overall='+fo.overall+' '+JSON.stringify(fo.counts));
    chk(n+' browser version kept (not mistaken for an IP)',fo.md.includes('120.0.2210.91')||all.includes('120.0.2210.91'))}
   chk(n+' no page errors',errs.length===0,errs.slice(0,2).join(';'))}
  catch(e){chk(n+' run',false,e.message.split('\n')[0]+' | '+errs.slice(0,2).join(';'))}
  await b.close()}
 srv.close();fs.mkdirSync(path.join(__dirname,'out'),{recursive:true});fs.writeFileSync(path.join(__dirname,'out','mac-playwright-results.json'),JSON.stringify(out,null,1));console.log(failed?('FAILED checks: '+failed):'ALL CHECKS OK (EMULATED)');process.exit(failed?1:0)})();
