// LAB (synthetic tone, no microphone, no patient data). Measures MediaRecorder chunk delivery per browser engine and per
// strategy, plus the "unconfirmed audio" window at a simulated abrupt kill. EMULATED engines on this machine; NOT a Windows/Safari-app run.
// Usage: PLAYWRIGHT_BROWSERS_PATH=... NODE_PATH=... node mediarecorder-timeslice-probe.cjs [seconds=36] [out.json]
const {chromium,webkit}=require('playwright');const fs=require('fs');
const SECS=Number(process.argv[2]||36),OUT=process.argv[3]||null;
const STRATEGIES=[{id:'ts10000',ts:10000},{id:'ts5000',ts:5000},{id:'ts2000',ts:2000},{id:'ts1000',ts:1000},{id:'ts10000+requestData2000',ts:10000,req:2000},{id:'noTs+requestData2000',ts:null,req:2000}];
async function run(engine,launcher){
  const b=await launcher.launch({headless:true,args:engine==='chromium'?['--autoplay-policy=no-user-gesture-required']:[]});
  const c=await b.newContext();const p=await c.newPage();await p.goto('about:blank');
  const res=await p.evaluate(async({STRATEGIES,SECS})=>{
    const AC=window.AudioContext||window.webkitAudioContext;
    const out=[];
    const runOne=(s)=>new Promise(async(resolve)=>{
      const ctx=new AC();await ctx.resume().catch(()=>{});
      const o=ctx.createOscillator();o.frequency.value=440;const g=ctx.createGain();g.gain.value=0.2;const d=ctx.createMediaStreamDestination();o.connect(g);g.connect(d);o.start();
      const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(m=>MediaRecorder.isTypeSupported(m))||'';
      const mr=new MediaRecorder(d.stream,mime?{mimeType:mime}:undefined);
      const t0=performance.now();const ev=[];let timer=null;
      mr.ondataavailable=e=>{if(e.data&&e.data.size)ev.push({t:Math.round(performance.now()-t0),size:e.data.size})};
      mr.onstop=()=>{clearInterval(timer);o.stop();ctx.close().catch(()=>{});
        const times=ev.map(x=>x.t);const gaps=times.map((t,i)=>t-(i?times[i-1]:0));
        const killAt=SECS*1000*0.75; const last=times.filter(t=>t<=killAt).pop()||0;
        resolve({id:s.id,mime:mr.mimeType,chunks:ev.length,bytes:ev.reduce((a,x)=>a+x.size,0),firstChunkMs:times[0]||null,maxGapMs:Math.max(0,...gaps),meanGapMs:gaps.length?Math.round(gaps.reduce((a,b)=>a+b,0)/gaps.length):null,unconfirmedAtSimulatedKillMs:Math.round(killAt-last),killAtMs:killAt,eventTimesMs:times})};
      if(s.ts==null)mr.start();else mr.start(s.ts);
      if(s.req)timer=setInterval(()=>{try{if(mr.state==='recording')mr.requestData()}catch(e){}},s.req);
      setTimeout(()=>{try{mr.stop()}catch(e){resolve({id:s.id,error:String(e)})}},SECS*1000);
    });
    // run strategies in parallel (independent contexts) to bound wall time
    return Promise.all(STRATEGIES.map(runOne));
  },{STRATEGIES,SECS});
  await b.close();return res;
}
(async()=>{const all={meta:{when:new Date().toISOString(),seconds:SECS,note:'synthetic 440 Hz tone; emulated engines; strategies run concurrently'},results:{}};
  for(const [n,l] of [['chromium',chromium],['webkit',webkit]]){try{all.results[n]=await run(n,l)}catch(e){all.results[n]={error:String(e).split('\n')[0]}}}
  for(const [n,r] of Object.entries(all.results)){console.log('==',n);if(!Array.isArray(r)){console.log(r);continue}
    for(const x of r)console.log(String(x.id).padEnd(26),x.error||`mime=${x.mime} chunks=${x.chunks} first=${x.firstChunkMs}ms maxGap=${x.maxGapMs}ms meanGap=${x.meanGapMs}ms unconfirmedAtKill(@${x.killAtMs}ms)=${x.unconfirmedAtSimulatedKillMs}ms bytes=${x.bytes}`)}
  if(OUT)fs.writeFileSync(OUT,JSON.stringify(all,null,1));})();
