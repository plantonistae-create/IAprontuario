// Mac-side check of the lock phase page logic (no real lock): records 120 s, verifies the M02 report and stamps arrive.
const {chromium}=require('playwright');const {start}=require('./serve-selftest.cjs');
(async()=>{let m02=null,ready=false;const srv=await start({onReport:j=>{if(j.phase==='lock-ready')ready=true;if(j.phase==='m02')m02=j.results.tests.M02}});const b=await chromium.launch({headless:true,...(process.env.NEXA_CHROMIUM_EXE?{executablePath:process.env.NEXA_CHROMIUM_EXE}:{}),args:['--autoplay-policy=no-user-gesture-required']});
 const p=await(await b.newContext()).newPage();await p.goto('http://127.0.0.1:'+srv.address().port+'/?phase=lock');const t0=Date.now();while(!m02&&Date.now()-t0<170000)await new Promise(r=>setTimeout(r,500));
 console.log('lock-ready',ready,'|',m02?m02.status+' stamps='+(m02.stamps||[]).length+' '+m02.detail.slice(0,110):'NO REPORT');await b.close();srv.close();process.exit(m02&&ready&&m02.stamps.length>=100?0:1)})();
