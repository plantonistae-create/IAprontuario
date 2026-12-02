/* NEXA S10.3 — adaptive Radar cadence (EXPERIMENTAL, OFF by default: APP_CONFIG.radarAdaptiveCadence=false; legacy = fixed gap).
 * Pure scheduling math, no I/O, no clinical text stored. The controller already guarantees one request in flight, epoch invalidation of stale answers and no automatic retry after a failure for the same evidence.
 * This module only decides HOW LONG to wait (see nextDelay). The intervals are experimental defaults, NOT clinically validated. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.NexaRadarCadence=factory()})(typeof self!=='undefined'?self:this,function(){
  'use strict';
  const DEFAULTS=Object.freeze({groupMs:4000,normalGapMs:10000,priorityGapMs:3500,maxWaitMs:12000,minGapMs:1500});
  const clamp=(v,lo,hi,d)=>{v=Number(v);return Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d};
  function config(c){c=c&&typeof c==='object'?c:{};const minGapMs=clamp(c.minGapMs,1500,120000,DEFAULTS.minGapMs);
    const groupMs=clamp(c.groupMs,300,60000,DEFAULTS.groupMs),normalGapMs=Math.max(minGapMs,clamp(c.normalGapMs,1500,120000,DEFAULTS.normalGapMs)),
      priorityGapMs=Math.min(normalGapMs,Math.max(minGapMs,clamp(c.priorityGapMs,1500,120000,DEFAULTS.priorityGapMs))),maxWaitMs=Math.max(normalGapMs,clamp(c.maxWaitMs,1000,120000,DEFAULTS.maxWaitMs));
    return{groupMs,normalGapMs,priorityGapMs,maxWaitMs,minGapMs}}
  // Terms whose arrival should not wait for the full grouping window. Conservative, accent-insensitive; this only changes WHEN the request is sent, never what is asked.
  const RELEVANT=/\b(?:dor (?:toracica|no peito|precordial)|falta de ar|dispneia|sem ar|cianose|saturacao|spo2|desmai|sincope|convuls|rebaixamento|confus|sangue|sangramento|hemorragia|melena|hematemese|vomit\w* (?:com )?sangue|alergi\w*|anafila\w*|gestante|gravida|febre|temperatura|\d{2}(?:[.,]\d)?\s*(?:graus|°)|\d+\s*(?:mg|mcg|ml|g)\b|cortic\w*|anticoag\w*|insulina|hipertens\w*|diabet\w*|asma|dpoc|cardiop\w*|rigidez de nuca|deficit|fraqueza (?:em|no|na)|nega\w*|nao tem|sem )\b/;
  const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
  function isRelevantChange(prevCtx,nextCtx){
    const a=String(prevCtx?.transcript||''),b=String(nextCtx?.transcript||'');
    const delta=b.startsWith(a)?b.slice(a.length):b;
    let fieldsChanged=false;const pf=prevCtx?.fields||{},nf=nextCtx?.fields||{};
    for(const k of ['comorbidades','alergias','medicacoes','sinais_vitais','exame_fisico']){if(String(pf[k]||'')!==String(nf[k]||''))fieldsChanged=true}
    return fieldsChanged||RELEVANT.test(fold(delta));
  }
  /** Delay (ms) until the next remote request. All times are epoch ms.
   *  Window model (not a trailing debounce, so continuous speech cannot postpone it): the batch opens at the FIRST unprocessed change.
   *  normal  : send at max(first+groupMs, lastRequestAt+normalGapMs)      -> idle start waits groupMs; steady speech is throttled to one request per normalGapMs
   *  relevant: send at max(first+0,      lastRequestAt+priorityGapMs)     -> priority, still never denser than priorityGapMs
   *  both    : never later than first+maxWaitMs, never denser than minGapMs (floor 1500). force => 0. */
  function nextDelay({now,lastRequestAt=0,firstDirtyAt,relevant=false,force=false},cfg){
    const c=config(cfg);if(force)return 0;
    const first=firstDirtyAt??now;
    const target=relevant?Math.max(first,lastRequestAt+c.priorityGapMs):Math.max(first+c.groupMs,lastRequestAt+c.normalGapMs);
    return Math.max(0,Math.max(Math.min(target,first+c.maxWaitMs),lastRequestAt+c.minGapMs)-now);
  }
  return{DEFAULTS,config,isRelevantChange,nextDelay,fold};
});
