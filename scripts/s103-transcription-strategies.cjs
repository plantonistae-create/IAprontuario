'use strict';
// S10.3b — duplicate-transcription elimination: strategy cost model + clinical-fidelity harness. OFFLINE and SYNTHETIC. No audio, no provider call, no production change.
// IMPORTANT: error profiles below are ASSUMED degradations used to prove the GATE discriminates (negative controls). They are NOT measurements of any real ASR.
// A real go/no-go needs paired real-audio transcripts (paid; needs explicit authorization) — see docs/S103/NEXA_S103_TRANSCRICAO_DUPLICADA.md.
const {SCEN}=require('../tests/fixtures/s103-synthetic-consults.cjs');
const P={final:.006,mini:.003,rtAudioPerMin:600*10/1e6};            // official prices fetched 2026-12-01; Realtime audio tokens/min = ASSUMPTION
const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
// ---- critical-token extractor (categories required by the S7.6 requirements: medication, dose, unit, negation, number, exam, temporality) ----
const CATS={
  medication:/\b(?:losartana|enalapril|captopril|metformina|insulina|levotiroxina|omeprazol|rivaroxabana|apixabana|dipirona|paracetamol|ibuprofeno|salbutamol|budesonida|prednisona|amoxicilina|penicilina|\w+(?:pril|sartana|mida|cilina|olol|statina))\b/g,
  dose:/\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|ml|g|ui|gotas?|comprimidos?)\b/g,
  negation:/\b(?:nao|nega|negou|nunca|nenhum[a]?|sem)\b/g,
  number:/\b\d+(?:[.,]\d+)?\b/g,
  exam:/\b(?:hemograma|raio x|tomografia|ressonancia|ecocardiograma|eletrocardiograma|glicemia|pcr|ultrassom)\b/g,
  temporal:/\b(?:ha \d+ (?:dias?|horas?|semanas?|meses)|ontem|hoje|desde \w+|duas semanas|tres dias|\d+ vezes ao dia|duas vezes ao dia)\b/g};
function tokens(text){const t=norm(text),out={};for(const [k,re] of Object.entries(CATS))out[k]=(t.match(re)||[]).map(x=>x.replace(/\s+/g,' '));return out;}
function multisetRecall(ref,cand){const bag=new Map();for(const c of cand)bag.set(c,(bag.get(c)||0)+1);let hit=0;for(const r of ref){if((bag.get(r)||0)>0){hit++;bag.set(r,bag.get(r)-1)}}return ref.length?hit/ref.length:null;}
function wer(ref,cand){if(norm(ref)===norm(cand))return 0;const a=norm(ref).split(/\s+/).filter(Boolean),b=norm(cand).split(/\s+/).filter(Boolean);const d=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)]);for(let j=1;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return a.length?d[a.length][b.length]/a.length:0;}
// polarity error: the negation count differs for the same sentence (a flipped/dropped "não" is a clinical error, not a WER rounding)
function polarityFlips(ref,cand){const rs=String(ref).split(/\n/),cs=String(cand).split(/\n/);let n=0;for(let i=0;i<rs.length;i++){const a=(norm(rs[i]).match(CATS.negation)||[]).length,b=(norm(cs[i]||'').match(CATS.negation)||[]).length;if(a!==b)n++;}return n;}
function score(ref,cand){const R=tokens(ref),C=tokens(cand),rec={};for(const k of Object.keys(CATS))rec[k]={n:R[k].length,recall:multisetRecall(R[k],C[k])};return{recall:rec,wer:wer(ref,cand),polarity_flips:polarityFlips(ref,cand)};}
// ---- non-inferiority gate: zero tolerance on critical categories, minimum sample, honest INSUFFICIENT_SAMPLE ----
const MIN_TOKENS_PER_CATEGORY=150,CRITICAL=['medication','dose','negation','number','exam','temporal'];
function gate(baseline,candidate,{margin=0,minTokens=MIN_TOKENS_PER_CATEGORY,werMargin=0.01}={}){
  const reasons=[],insufficient=[];
  for(const k of CRITICAL){const b=baseline.recall[k],c=candidate.recall[k];if(b.n<minTokens)insufficient.push(`${k}(n=${b.n})`);
    if(c.recall!==null&&b.recall!==null&&c.recall<b.recall-margin)reasons.push(`${k} recall ${c.recall.toFixed(3)} < baseline ${b.recall.toFixed(3)}`);}
  if(candidate.polarity_flips>baseline.polarity_flips)reasons.push(`polarity flips ${candidate.polarity_flips} > ${baseline.polarity_flips}`);
  if(candidate.wer>baseline.wer+werMargin)reasons.push(`WER ${candidate.wer.toFixed(3)} > baseline ${baseline.wer.toFixed(3)}+${werMargin}`);
  return{verdict:reasons.length?'REJECT':insufficient.length?'INSUFFICIENT_SAMPLE':'ELIGIBLE',reasons,insufficient};
}
// ---- selective final transcription planner: only audio windows around segments that carry critical tokens are re-transcribed with the full model ----
function criticalSegments(segs){return segs.filter(s=>{const t=tokens(s.text);return t.medication.length||t.dose.length||t.negation.length||t.number.length||t.exam.length||t.temporal.length;});}
function planWindows(segs,totalSec,{padSec=6,segSec=5.5}={}){const w=criticalSegments(segs).map(s=>[Math.max(0,s.t-padSec),Math.min(totalSec,s.t+segSec+padSec)]).sort((a,b)=>a[0]-b[0]),m=[];
  for(const x of w){const l=m[m.length-1];if(l&&x[0]<=l[1])l[1]=Math.max(l[1],x[1]);else m.push([...x]);}
  const sec=m.reduce((a,x)=>a+x[1]-x[0],0);return{windows:m,covered_sec:sec,fraction:totalSec?sec/totalSec:0};}
// ---- per-minute cost of each transcription strategy (audio side only) ----
const STRATS={
  T0_current:{desc:'Realtime(mini)+final 4o-transcribe full audio',perMin:()=>P.mini+P.rtAudioPerMin+P.final},
  T1_chunk_live_plus_final:{desc:'live via 8 s chunks (mini-transcribe) + final full audio (removes Realtime audio tokens; latency up)',perMin:()=>P.mini+P.final},
  T2_live_only:{desc:'live (Realtime mini) reused as documentation source; NO final',perMin:()=>P.mini+P.rtAudioPerMin},
  T3_live_plus_selective_final:{desc:'Realtime(mini) + final only on critical windows',perMin:f=>P.mini+P.rtAudioPerMin+P.final*f},
  T4_chunk_live_plus_selective_final:{desc:'chunk live (mini) + final only on critical windows',perMin:f=>P.mini+P.final*f},
  T5_single_stream_final_model:{desc:'one stream: 4o-transcribe on overlapping chunks feeds BOTH Radar and documentation (no Realtime, no second pass)',perMin:()=>P.final},
  T6_final_mini:{desc:'Realtime(mini)+final with mini-transcribe',perMin:()=>P.mini+P.rtAudioPerMin+P.mini}};
function costTable(fractions){const rows=[];for(const min of [3,4,5,10]){const f=fractions[min];const r={minutes:min,critical_window_fraction:+f.toFixed(3)};for(const [k,s] of Object.entries(STRATS))r[k]=+(s.perMin(f)*min).toFixed(4);rows.push(r);}return rows;}
// ---- ASSUMED degradation profiles for negative controls (NOT real ASR behaviour) ----
function degrade(text,profile){let i=0;return String(text).split('\n').map(line=>{i++;let l=line;
  if(profile.dropNegationEvery&&i%profile.dropNegationEvery===0)l=l.replace(/\b(n[aã]o|nenhum[a]?|sem)\b\s*/i,'');
  if(profile.dropDoseEvery&&i%profile.dropDoseEvery===0)l=l.replace(/\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|ml)\b/i,'');
  if(profile.swapDrugEvery&&i%profile.swapDrugEvery===0)l=l.replace(/losartana/i,'losartan');return l;}).join('\n');}
const PROFILES={identical:{},drops_negation:{dropNegationEvery:3},drops_dose:{dropDoseEvery:2},swaps_drug_name:{swapDrugEvery:1}};
// Selective planning is driven by the LIVE text, so an error that hides a critical token also hides the window that would have corrected it. Measured on the ASSUMED profiles.
function missedCriticalSegments(refSegs,liveSegs){const refCrit=new Set(criticalSegments(refSegs).map(s=>s.t)),liveCrit=new Set(criticalSegments(liveSegs).map(s=>s.t));let miss=0;for(const t of refCrit)if(!liveCrit.has(t))miss++;return{reference_critical:refCrit.size,missed:miss};}
function run(){
  const refs=Object.entries(SCEN).map(([k,sc])=>({k,minutes:sc.minutes,segs:sc.u.map(x=>({t:x[0],text:x[1]+': '+x[2]})),text:sc.u.map(x=>x[1]+': '+x[2]).join('\n')}));
  const corpus=refs.map(r=>r.text).join('\n'),base=score(corpus,corpus);
  const profiles={};for(const [n,p] of Object.entries(PROFILES))profiles[n]={...gate(base,score(corpus,degrade(corpus,p))),score:score(corpus,degrade(corpus,p))};
  const fr={};const per=refs.map(r=>{const w=planWindows(r.segs,r.minutes*60);return{scenario:r.k,minutes:r.minutes,fraction:+w.fraction.toFixed(3),windows:w.windows.length};});
  for(const m of [3,4,5,10]){const xs=per.filter(p=>p.minutes===m);fr[m]=xs.reduce((a,x)=>a+x.fraction,0)/xs.length;}
  const missed={};for(const [n,p] of Object.entries(PROFILES)){let rc=0,ms=0;for(const r of refs){const live=degrade(r.text,p).split('\n').map((x,i)=>({t:r.segs[i].t,text:x}));const m=missedCriticalSegments(r.segs,live);rc+=m.reference_critical;ms+=m.missed;}missed[n]={reference_critical_segments:rc,missed_by_live_driven_selection:ms};}
  return{note:'SIMULATED/ESTIMATED. Error profiles are assumptions. Corpus sizes below the 150-token minimum make any ELIGIBLE verdict impossible (INSUFFICIENT_SAMPLE).',
    prices:P,min_tokens_per_category:MIN_TOKENS_PER_CATEGORY,corpus_token_counts:Object.fromEntries(CRITICAL.map(k=>[k,base.recall[k].n])),
    gate_negative_controls:Object.fromEntries(Object.entries(profiles).map(([k,v])=>[k,{verdict:v.verdict,reasons:v.reasons}])),
    selective_windows:per,selective_blind_spot:missed,cost_per_consult_usd:costTable(fr),strategies:Object.fromEntries(Object.entries(STRATS).map(([k,v])=>[k,v.desc]))};
}
module.exports={missedCriticalSegments,tokens,score,gate,wer,polarityFlips,planWindows,criticalSegments,degrade,PROFILES,STRATS,P,run,MIN_TOKENS_PER_CATEGORY};
if(require.main===module)console.log(JSON.stringify(run(),null,1));
