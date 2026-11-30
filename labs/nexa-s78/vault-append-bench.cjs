// LAB (synthetic random bytes). Cost of the vault append path at different chunk cadences, on EMULATED engines (Playwright). Not a unit computer.
// Models 1 hour of recording at 128 kbps: 10 s chunks (360 x ~160 KB) vs 2 s chunks (1800 x ~32 KB). Reports per-append latency and memory.
const {chromium,webkit}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const vault=fs.readFileSync(path.join(__dirname,'../../nexa-audio-checkpoint-p0.js'));
const MIN=Number(process.argv[2]||60),OUT=process.argv[3]||null;
const srv=http.createServer((q,r)=>{if(q.url==='/v.js'){r.writeHead(200,{'content-type':'text/javascript'});return r.end(vault)}r.writeHead(200,{'content-type':'text/html'});r.end('<!doctype html><script src="/v.js"></script>')}).listen(0,'127.0.0.1',async()=>{
  const url='http://127.0.0.1:'+srv.address().port+'/';const all={meta:{when:new Date().toISOString(),minutesModeled:MIN,note:'random bytes; emulated engines'},results:{}};
  for(const [n,l] of [['chromium',chromium],['webkit',webkit]]){const b=await l.launch({headless:true});const p=await (await b.newContext()).newPage();await p.goto(url);
    all.results[n]=await p.evaluate(async({MIN})=>{const V=window.nexaAudioCheckpointP0;const A='aaaaaaaa-0000-4000-8000-00000000a001';const out={};
      for(const [id,secs] of [['10s',10],['2s',2]]){const bytes=Math.round(128000/8*secs);const count=Math.round(MIN*60/secs);const enc=crypto.randomUUID(),ses=crypto.randomUUID();const buf=new Uint8Array(bytes);const lat=[];let err=null;const mem0=performance.memory?performance.memory.usedJSHeapSize:null;const t0=performance.now();
        try{await V.begin({ownerId:A,encounterId:enc,sessionId:ses,mime:'audio/webm'});
          for(let i=0;i<count;i++){crypto.getRandomValues(buf.subarray(0,Math.min(bytes,65536)));const t=performance.now();await V.append({ownerId:A,encounterId:enc,sessionId:ses,sequence:i,blob:new Blob([buf])});lat.push(performance.now()-t)}
          const rec=await V.recover({ownerId:A,encounterId:enc,sessionId:ses});out[id+'_recovered']=rec&&(rec.chunks?rec.chunks.length:rec.count!=null?rec.count:'ok')}catch(e){err=String(e&&e.message||e)}
        lat.sort((a,b)=>a-b);const q=f=>lat.length?+lat[Math.min(lat.length-1,Math.floor(lat.length*f))].toFixed(1):null;
        out[id]={chunks:count,chunkBytes:bytes,appends:lat.length,error:err,p50ms:q(.5),p95ms:q(.95),p99ms:q(.99),maxMs:lat.length?+lat[lat.length-1].toFixed(1):null,totalSec:+((performance.now()-t0)/1000).toFixed(1),dutyPct:+(100*lat.reduce((a,b)=>a+b,0)/(MIN*60*1000)).toFixed(3),heapDeltaMB:mem0!=null?+(((performance.memory.usedJSHeapSize)-mem0)/1048576).toFixed(1):null};
        await V.purge({ownerId:A,encounterId:enc,sessionId:ses}).catch(()=>{})}
      return out},{MIN}).catch(e=>({error:String(e).split('\n')[0]}));await b.close()}
  console.log(JSON.stringify(all.results,null,1));if(OUT)fs.writeFileSync(OUT,JSON.stringify(all,null,1));srv.close()});
