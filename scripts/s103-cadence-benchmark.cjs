'use strict';
// Drives the REAL Radar controller (fake clock, fake provider) over synthetic consultations and compares cadences. No network, no cost.
// Output is SIMULATED: calls/latency are exact for the simulated clock; tokens/USD are estimates from character counts (chars/3.2 -> tokens).
const {SCEN}=require('../tests/fixtures/s103-synthetic-consults.cjs');
global.NexaRadarEngine=require('../nexa-radar-engine');global.NexaRadarCadence=require('../nexa-radar-cadence-s103.js');require('../nexa-radar-controller');
const PROVIDER_LATENCY_MS=2500,FIXED_TOKENS=2600,OUT_TOKENS=350,LUNA={in:0.20,out:1.20};
function clock(){const o={now:Date.now,st:global.setTimeout,ct:global.clearTimeout};let now=0,id=0;const q=new Map();Date.now=()=>now;
  global.setTimeout=(fn,d=0)=>{const i=++id;q.set(i,{at:now+Number(d),fn});return i};global.clearTimeout=i=>q.delete(i);
  return{get now(){return now},async tick(ms){const end=now+ms;for(;;){const due=[...q].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!due)break;now=due[1].at;q.delete(due[0]);due[1].fn();await Promise.resolve();await Promise.resolve()}now=end;await Promise.resolve();await Promise.resolve()},restore(){Date.now=o.now;global.setTimeout=o.st;global.clearTimeout=o.ct}}}
async function run(scen,mode){
  const clk=clock();try{
    let transcript='';const sent=[],reqs=[];let pendingResolve=[];
    const adapter={context:()=>({fields:{hda:''},transcript}),publish(){},apply(){},minIntervalMs:()=>mode.gap,cadence:()=>mode.adaptive?mode.cfg:null,
      analyze:(input)=>new Promise((resolve)=>{reqs.push({at:clk.now,len:input.transcript.length});pendingResolve.push({at:clk.now+PROVIDER_LATENCY_MS,resolve})})};
    const api=NexaRadarController.create(adapter);api.setOwner('bench');api.recalculate({remote:true});
    const end=scen.minutes*60*1000+3000;let ui=0;const relAt=[];
    for(let t=0;t<=end;t+=250){
      while(ui<scen.u.length&&scen.u[ui][0]*1000<=t){const [,spk,txt,rel]=scen.u[ui++];transcript+=(transcript?'\n':'')+spk+': '+txt;if(rel)relAt.push({t:clk.now,len:transcript.length});api.recalculate({remote:true})}
      for(const p of [...pendingResolve])if(p.at<=clk.now){pendingResolve=pendingResolve.filter(x=>x!==p);p.resolve({items:[],observations:[]});await Promise.resolve();await Promise.resolve()}
      await clk.tick(250);
    }
    if(mode.adaptive){api.setTranscriptStatus('stopped');await clk.tick(PROVIDER_LATENCY_MS+500)}
    // latency: from a relevant utterance to the first request that already contains it
    const lat=relAt.map(r=>{const q=reqs.find(x=>x.at>=r.t&&x.len>=r.len);return q?q.at-r.t:null});const ok=lat.filter(x=>x!=null);
    const inTok=reqs.reduce((s,r)=>s+FIXED_TOKENS+Math.ceil(r.len/3.2),0),outTok=reqs.length*OUT_TOKENS;
    api.reset();
    return{calls:reqs.length,never_covered:lat.length-ok.length,lat_p50_s:pct(ok,.5)/1000,lat_p95_s:pct(ok,.95)/1000,lat_max_s:Math.max(0,...ok)/1000,in_tokens:inTok,out_tokens:outTok,usd:(inTok*LUNA.in+outTok*LUNA.out)/1e6};
  }finally{clk.restore()}
}
const pct=(a,p)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(p*s.length))]};
const MODES={legacy_1500:{gap:1500},fixed_5s:{gap:5000},fixed_10s:{gap:10000},fixed_20s:{gap:20000},adaptive_default:{adaptive:true,cfg:{groupMs:4000,normalGapMs:10000,priorityGapMs:3500,maxWaitMs:12000}},adaptive_tight:{adaptive:true,cfg:{groupMs:3000,normalGapMs:8000,priorityGapMs:3000,maxWaitMs:10000}},adaptive_wide:{adaptive:true,cfg:{groupMs:5000,normalGapMs:12000,priorityGapMs:5000,maxWaitMs:14000}}};
async function main(){const out={};for(const [sn,sc] of Object.entries(SCEN)){out[sn]={};for(const [mn,m] of Object.entries(MODES))out[sn][mn]=await run(sc,m)}return out}
module.exports={run,MODES,main};
if(require.main===module)main().then(r=>{const rows=[];for(const [sn,v] of Object.entries(r))for(const [mn,x] of Object.entries(v))rows.push([sn,mn,x.calls,x.lat_p50_s.toFixed(1),x.lat_p95_s.toFixed(1),x.lat_max_s.toFixed(1),x.never_covered,x.usd.toFixed(4)].join('\t'));console.log('scenario\tmode\tcalls\tp50s\tp95s\tmaxs\tuncovered\tusd');console.log(rows.join('\n'))});
