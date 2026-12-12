/* Radar 3.2.1 — initial screen: real mic click, desktop + mobile, simulated services. SHOTS=<dir> saves before/after captures. */
const path=require('path'),fs=require('fs');process.env.R3_ROOT=path.resolve(__dirname,'..');
const h=require('./helpers/radar3-harness.cjs');const assert=require('assert');
const VPS=[['desktop',{width:1440,height:1000},{}],['mobile',{width:390,height:844},{hasTouch:true,isMobile:true}]];
(async()=>{const {server,port}=await h.serve();const b=await (process.env.BROWSER==='webkit'?h.webkit:h.chromium).launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
for(const [name,vp,ctx] of VPS){
 const p=await h.open(b,port,vp,ctx);const errs=[];p.on('pageerror',e=>errs.push(String(e)));await p.waitForTimeout(1500);
 const pre=await p.evaluate(()=>{const v=e=>!!e&&e.getBoundingClientRect().height>0&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden';const g=id=>document.getElementById(id);const rb=g('recBtn').getBoundingClientRect(),st=g('nfStart').getBoundingClientRect();
  return{phase:document.body.dataset.r3Phase,title:document.querySelector('#nexaFlowLive .nexa-flow-section-head h2').textContent.trim(),mic:v(g('recBtn')),micW:Math.round(rb.width),micCx:Math.round(rb.left+rb.width/2),vpW:innerWidth,label:getComputedStyle(g('nfStart'),'::after').content,labelBelow:st.top>=rb.bottom-2,
   hidden:['timer','nfPause','nfFinish','nfTopPause','nfTopEnd','nfTimer','nfPending','nfAlerts','nfScore'].filter(i=>v(g(i))),consent:v(g('consent')),seg:[...document.querySelectorAll('#r3PreToggle [data-r3pre]')].map(x=>x.dataset.r3pre+':'+x.getAttribute('aria-checked')+':'+v(x)),quick:v(g('nfQuick')),startVisible:v(g('nfStart'))}});
 assert.strictEqual(pre.phase,'pre');assert.strictEqual(pre.title,'Nova consulta');assert(pre.mic&&pre.micW>=96,name+' mic '+JSON.stringify(pre));
 assert(Math.abs(pre.micCx-(name==='desktop'?(await p.evaluate(()=>{const r=document.getElementById('nexaFlowLive').getBoundingClientRect();return Math.round(r.left+r.width/2)})):pre.vpW/2))<=40,name+' mic centered '+pre.micCx);
 assert(/Iniciar grava/.test(pre.label)&&pre.labelBelow,name+' label');assert.deepStrictEqual(pre.hidden,[],name+' controls visible before recording: '+pre.hidden);
 assert(pre.consent&&pre.quick,name+' consent/quick '+pre.consent+' '+pre.quick);assert.deepStrictEqual(pre.seg,['on:true:true','off:false:true'],name+' seg');
 // toggle OFF/ON is unambiguous and persists
 await p.locator('#r3PreToggle [data-r3pre="off"]').click();assert.strictEqual(await p.locator('#r3PreToggle [data-r3pre="off"]').getAttribute('aria-checked'),'true');
 await p.locator('#r3PreToggle [data-r3pre="on"]').click();assert.strictEqual(await p.locator('#r3PreToggle [data-r3pre="on"]').getAttribute('aria-checked'),'true');
 if(process.env.SHOTS){fs.mkdirSync(process.env.SHOTS,{recursive:true});await p.screenshot({path:path.join(process.env.SHOTS,name+'-antes.png')})}
 // real click on the mic (after consent)
 await p.locator('#consent').check();await p.waitForFunction(()=>!document.getElementById('recBtn').disabled);await p.waitForTimeout(600);try{await p.locator('#recBtn').click({timeout:8000})}catch(e){throw new Error(name+' click failed: '+JSON.stringify(await p.evaluate(()=>{const r=document.getElementById('recBtn').getBoundingClientRect();return{phase:document.body.dataset.r3Phase,rec:window.nexaRadarTransport?.recording?.(),r:[r.top,r.left,r.width,r.height],dis:document.getElementById('recBtn').disabled,state:document.getElementById('recBtn').dataset.recordingState,sy:scrollY}})))}
 await p.waitForFunction(()=>document.body.dataset.r3Phase==='rec',null,{timeout:8000});await p.waitForTimeout(1500);
 const post=await p.evaluate(()=>{const v=e=>!!e&&e.getBoundingClientRect().height>0&&getComputedStyle(e).display!=='none';const r3=document.getElementById('nexaR3'),rr=r3?.getBoundingClientRect();const rec=document.getElementById('recBtn').getBoundingClientRect();
  return{recording:window.nexaRadarTransport?.recording?.(),r3:v(r3),top:Math.round(rr?.top),bottom:Math.round(rr?.bottom),vh:innerHeight,scrollY:Math.round(scrollY),title:document.querySelector('#nexaFlowLive .nexa-flow-section-head h2').textContent.trim(),timer:v(document.getElementById('nfTimer')),consentVisible:v(document.getElementById('nexaUnifiedConsent')),seg:v(document.getElementById('r3PreToggle')),mic:v(document.getElementById('recBtn'))&&rec.height>0}});
 assert(post.r3,name+' workspace '+JSON.stringify(post));assert(post.top<post.vh*0.6,name+' workspace starts in first screen '+JSON.stringify(post));if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'-depois.png')});assert(post.timer,name+' timer in operational bar');assert(!post.consentVisible&&!post.seg,name+' pre controls gone');assert(/andamento/.test(post.title),name+' title '+post.title);
 if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'-depois.png')});
 assert.deepStrictEqual(errs,[],name+' page errors');console.log('PASS',name,JSON.stringify({micW:pre.micW,top:post.top,vh:post.vh,rec:post.recording}));await p.context().close()}
await b.close();server.close()})().catch(e=>{console.error('FAIL',String(e.message).slice(0,2500));process.exit(1)});
