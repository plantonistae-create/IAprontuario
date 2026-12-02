'use strict';
// Estimates server-side storage of Radar events per consultation by running the REAL Radar controller over SYNTHETIC consultations and the REAL capture diff.
// Bytes = JSON payload + M2 row overhead (3 sha-256 hex digests, ids, timestamps, jsonb/tuple overhead) + index entry. Estimates, not measurements of Supabase disk.
const {SCEN}=require('../tests/fixtures/s103-synthetic-consults.cjs');
global.NexaRadarEngine=require('../nexa-radar-engine');global.NexaRadarCadence=require('../nexa-radar-cadence-s103.js');require('../nexa-radar-controller');
const bus=new EventTarget();global.window=Object.assign(global,{addEventListener:(...a)=>bus.addEventListener(...a),localStorage:null});require('../nexa-radar-capture-v524.js');
const {diff}=global.window.nexaRadarCaptureV524;
const ROW_OVERHEAD=24+3*64+16+8+8+40,INDEX_PER_ROW=90;   // tuple header+3 digests+uuid/ints/timestamp+jsonb header; pk/b-tree entry
async function one(sc,{answerRate=0.6}={}){
  let transcript='';const states=[];const adapter={context:()=>({fields:{hda:'Paciente: '+sc.u.map(x=>x[2]).slice(0,3).join(' ')},transcript}),publish(s){states.push(JSON.parse(JSON.stringify(s)))},apply(){},analyze:async()=>({items:[],observations:[]})};
  const api=NexaRadarController.create(adapter);api.setOwner('est');let n=0;
  for(const [,spk,txt] of sc.u){transcript+=(transcript?'\n':'')+spk+': '+txt;api.recalculate();n++;
    if(n%3===0){const s=api.state;const open=(s.items||[]).filter(i=>!api.state.ledger?.[i.id]&&!['comorbidities','allergies','medicines'].includes(i.concept));if(open.length&&Math.random()<answerRate){try{api.respond(open[0].id,'Sim','answer')}catch{}}}}
  api.recalculate();const final=states[states.length-1];states.push(final);
  const seen=new Set(),mem={entries:new Map(),alerts:new Map(),sugg:new Map()};let events=0,bytes=0;const by={};
  for(const st of states){for(const e of diff(st,seen,mem,{at:'2026-12-02T00:00:00.000Z',viewMode:'ps',evidenceLibraryVersion:'lib',transcriptRevision:1})){seen.add(e.key);e.commit();const b=Buffer.byteLength(JSON.stringify(e.payload));events++;bytes+=b+ROW_OVERHEAD+INDEX_PER_ROW;by[e.payload.event]=(by[e.payload.event]||0)+1}}
  api.reset();return{events,bytes,by};
}
async function estimate(){
  Math.random=(()=>{let s=42;return()=>(s=(s*1103515245+12345)&0x7fffffff)/0x7fffffff})();
  const out={};for(const [k,sc] of Object.entries(SCEN))out[k]={minutes:sc.minutes,...await one(sc)};
  const perMin=Object.values(out).reduce((s,x)=>s+x.bytes/x.minutes,0)/Object.keys(out).length;
  const avg=(m)=>perMin*m;const MB=1048576;
  const proj={};for(const w of [30,60,90,120,150]){const perConsultKB=avg(4.5)/1024;proj[w]={consults_per_week:w,mb_per_month:+(w*4.345*avg(4.5)/MB).toFixed(2),mb_per_year:+(w*52*avg(4.5)/MB).toFixed(1)}}
  return{per_scenario:out,bytes_per_consult_4_5min:Math.round(avg(4.5)),projection:proj,note:'Radar events only (not transcript/clinical_fields). Index+versioning included via ROW_OVERHEAD/INDEX_PER_ROW; no compression/TOAST gain assumed. Supabase plan quota must be checked in the dashboard (CLI cannot read it).'};
}
module.exports={estimate};
if(require.main===module)estimate().then(r=>console.log(JSON.stringify(r,null,1)));
