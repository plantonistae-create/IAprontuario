'use strict';
// S10.3c benchmark library: PCM/WAV helpers, chunk text stitching, hard budget ledger, gabarito scoring and the non-inferiority gate. Pure functions; the network is injected (tests use fakes).
const fs=require('fs');const {norm,CATS}=require('./corpus.cjs');
// ---------- prices (official model pages, fetched 2026-12-02) and WORST-CASE multipliers ----------
const PRICE={transcribe:0.006,mini:0.003,ttsPerMChars:{'tts-1':15,'tts-1-hd':30},ttsMiniPerMin:0.015};
const WORST={tts:2,transcribe:1.1};          // safety multipliers applied BEFORE every call (TTS audio-minute pricing is an estimate; forum reports exceed it)
const ABSOLUTE_CAP_USD=5.00,DEFAULT_CAP_USD=4.50;   // owner ceiling and the operating cap that keeps a reserve
// ---------- budget ledger: persists after every call; refuses a call whose worst-case cost would cross the cap ----------
class Budget{constructor({capUsd=DEFAULT_CAP_USD,file=null}={}){if(!(capUsd>0)||capUsd>ABSOLUTE_CAP_USD)throw new Error('cap must be in (0, '+ABSOLUTE_CAP_USD+']');this.cap=capUsd;this.file=file;this.spent=0;this.calls=[];this.committedWorst=0;
    if(file&&fs.existsSync(file)){const j=JSON.parse(fs.readFileSync(file,'utf8'));this.spent=j.spent_estimated_usd||0;this.calls=j.calls||[];}}
  reserve(worstUsd){if(this.spent+worstUsd>this.cap+1e-12){const e=new Error(`BUDGET_STOP: spent ${this.spent.toFixed(4)} + next worst-case ${worstUsd.toFixed(4)} > cap ${this.cap}`);e.code='BUDGET_STOP';throw e;}}
  record(entry){this.spent+=entry.usd;this.calls.push(entry);this.save();}
  save(){if(this.file)fs.writeFileSync(this.file,JSON.stringify({cap_usd:this.cap,absolute_cap_usd:ABSOLUTE_CAP_USD,spent_estimated_usd:+this.spent.toFixed(6),n_calls:this.calls.length,calls:this.calls},null,1));}}
const costTranscribe=(sec,model)=>sec/60*(model==='gpt-4o-mini-transcribe'?PRICE.mini:PRICE.transcribe);
const costTts=(model,chars,sec)=>PRICE.ttsPerMChars[model]!==undefined?chars*PRICE.ttsPerMChars[model]/1e6:(sec/60)*PRICE.ttsMiniPerMin;
// ---------- audio ----------
const SR=24000;
const silence=ms=>Buffer.alloc(Math.round(SR*ms/1000)*2);
function wav(pcm,sr=SR){const h=Buffer.alloc(44);h.write('RIFF',0);h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(sr,24);h.writeUInt32LE(sr*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);return Buffer.concat([h,pcm]);}
const seconds=pcm=>pcm.length/2/SR;
function chunks(pcm,{chunkSec=12,overlapSec=2}={}){const step=(chunkSec-overlapSec)*SR*2,size=chunkSec*SR*2,out=[];for(let o=0;o<pcm.length;o+=step){out.push(pcm.subarray(o,Math.min(pcm.length,o+size)));if(o+size>=pcm.length)break;}return out;}
// ---------- stitching of overlapping chunk transcripts (T5): drop the longest duplicated word run at the seam ----------
function stitch(texts,maxOverlapWords=20){let acc=[];for(const t of texts){const w=String(t).trim().split(/\s+/).filter(Boolean);if(!acc.length){acc=w;continue;}let k=0;const lim=Math.min(maxOverlapWords,acc.length,w.length);
    for(let n=lim;n>=1;n--){if(acc.slice(-n).map(norm).join(' ')===w.slice(0,n).map(norm).join(' ')){k=n;break;}}acc=acc.concat(w.slice(k));}return acc.join(' ');}
// ---------- scoring against the independent gabarito (multiset, each token consumed once) ----------
function scoreTranscript(transcript,gabarito){let hay=' '+norm(transcript)+' ';const per=Object.fromEntries(CATS.map(c=>[c,{n:0,hit:0}])),missed=[];
  for(const tk of gabarito){per[tk.cat].n++;let ok=false;for(const v of tk.variants){const needle=' '+v+' ',i=hay.indexOf(needle);if(i>=0){hay=hay.slice(0,i)+' '+hay.slice(i+needle.length);ok=true;break;}}if(ok)per[tk.cat].hit++;else missed.push(tk);}
  return{per,missed};}
function aggregate(results){const per=Object.fromEntries(CATS.map(c=>[c,{n:0,hit:0}]));for(const r of results)for(const c of CATS){per[c].n+=r.per[c].n;per[c].hit+=r.per[c].hit;}
  return Object.fromEntries(CATS.map(c=>[c,{n:per[c].n,hit:per[c].hit,recall:per[c].n?per[c].hit/per[c].n:null}]));}
// ---------- gate: zero tolerance vs the baseline in every critical category, minimum sample, honest INSUFFICIENT_SAMPLE ----------
function gate(base,cand,{minTokens=150,margin=0}={}){const reasons=[],insufficient=[];
  for(const c of CATS){if(base[c].n<minTokens)insufficient.push(`${c}(n=${base[c].n})`);if(cand[c].recall<base[c].recall-margin)reasons.push(`${c}: candidate ${(cand[c].recall*100).toFixed(1)}% < baseline ${(base[c].recall*100).toFixed(1)}%`);}
  return{verdict:reasons.length?'REJECT':insufficient.length?'INSUFFICIENT_SAMPLE':'ELIGIBLE',reasons,insufficient};}
// absolute floor: even a "non-inferior" candidate is not acceptable if it misses clinically critical tokens in absolute terms
function floor(agg,{negation=0.98,dose=0.98,medication=0.98}={}){const bad=[];for(const [c,f] of Object.entries({negation,dose,medication}))if(agg[c].recall<f)bad.push(`${c} ${(agg[c].recall*100).toFixed(1)}% < floor ${f*100}%`);return bad;}
module.exports={PRICE,WORST,ABSOLUTE_CAP_USD,DEFAULT_CAP_USD,Budget,costTranscribe,costTts,SR,silence,wav,seconds,chunks,stitch,scoreTranscript,aggregate,gate,floor};
