'use strict';
// S10.3 cost projection for REAL consultation lengths (3/4/5/10 min) and weekly volumes. SIMULATED/ESTIMATED — not measured billing.
// Radar call counts come from the cadence benchmark on the REAL controller (synthetic consultations). All other quantities are explicit assumptions listed in ASSUMPTIONS.
const {SCEN}=require('../tests/fixtures/s103-synthetic-consults.cjs');const {run,MODES}=require('./s103-cadence-benchmark.cjs');
const P={luna:{in:.20,cached:.02,out:1.20},terra:{in:2,cached:.20,out:12},transcribe:.006,miniTranscribe:.003,rtAudioIn:10,rtAudioCached:.30};
const ASSUMPTIONS={words_per_min:130,tokens_per_word:1.6,realtime_audio_tokens_per_min:600,doc_prompt_tokens:5000,style_examples_tokens:1500,doc_out_tokens:1800,assist_fixed_tokens:800,assist_docs_tokens:1500,assist_out_tokens:900,radar_fixed_tokens:2600,radar_out_tokens:350,
  note:'Realtime audio token rate, output sizes and style-example size are assumptions; OpenAI cached_tokens were never observed (no real traffic in logs) so prefix-cache scenarios are UNMEASURED.'};
const SCEN_FOR={3:'resp3',4:'gi4',5:'osteo5',10:'resp10'};
async function table(){
  const rows=[];
  for(const min of [3,4,5,10]){
    const sc=SCEN[SCEN_FOR[min]],leg=await run(sc,MODES.legacy_1500),ad=await run(sc,MODES.adaptive_default);
    const tTok=Math.round(min*ASSUMPTIONS.words_per_min*ASSUMPTIONS.tokens_per_word);
    const fin=min*P.transcribe,rtT=min*P.miniTranscribe,rtA=min*ASSUMPTIONS.realtime_audio_tokens_per_min*P.rtAudioIn/1e6;
    const docIn=ASSUMPTIONS.doc_prompt_tokens+ASSUMPTIONS.style_examples_tokens+tTok,asIn=ASSUMPTIONS.assist_fixed_tokens+ASSUMPTIONS.assist_docs_tokens+tTok;
    const terra=(cache=0,styleCut=0)=>(((docIn-styleCut)*(1-cache)*P.terra.in+(docIn-styleCut)*cache*P.terra.cached)+((asIn*(1-cache))*P.terra.in+asIn*cache*P.terra.cached)+(ASSUMPTIONS.doc_out_tokens+ASSUMPTIONS.assist_out_tokens)*P.terra.out)/1e6;
    const radar=(r,cache)=>((r.in_tokens*(1-cache)*P.luna.in+r.in_tokens*cache*P.luna.cached)+r.out_tokens*P.luna.out)/1e6;
    const fixed=fin+rtT+rtA,out={minutes:min,transcript_tokens:tTok,radar_calls_legacy:leg.calls,radar_calls_adaptive:ad.calls};
    out.components={final_transcription:fin,realtime_transcription:rtT,realtime_audio_tokens:rtA,radar_legacy_nocache:radar(leg,0),radar_adaptive_nocache:radar(ad,0),radar_adaptive_cache80_unmeasured:radar(ad,.8),documentation_assistance_nocache:terra(0),documentation_assistance_cache50_unmeasured:terra(.5),style_examples_cut_saving:(1500*P.terra.in)/1e6};
    out.per_consult={
      A_current_legacy_radar:fixed+radar(leg,0)+terra(0),
      B_adaptive_radar:fixed+radar(ad,0)+terra(0),
      C_adaptive_plus_style_examples_1_of_5:fixed+radar(ad,0)+terra(0,1200),
      D_adaptive_plus_cache_unmeasured:fixed+radar(ad,.8)+terra(.5,1200)};
    rows.push(out);
  }
  const volumes=[30,60,90,120,150],weekly={};
  for(const r of rows){weekly[r.minutes]={};for(const [k,v] of Object.entries(r.per_consult)){weekly[r.minutes][k]=Object.fromEntries(volumes.map(n=>[n,+(v*n).toFixed(2)]))}}
  return{prices:P,assumptions:ASSUMPTIONS,rows,weekly,volumes};
}
module.exports={table,ASSUMPTIONS,P};
if(require.main===module)table().then(t=>{console.log(JSON.stringify(t,null,1))});
