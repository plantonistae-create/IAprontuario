/* NEXA V5.24 (CANDIDATE, NOT DEPLOYED) — preservation of EVERY Radar suggestion that was published to the screen, with its origin, versions, the physician's response and any later correction.
 * Append-only capture records of kind `radar`, discriminated by payload.event:
 *   suggestion_displayed / suggestion_changed — a question, alert or confirm item first published (or whose text/reason/priority/origin/evidence changed)
 *   physician_response — the physician's answer/acknowledgement (ledger entry), with `previous` and `is_correction` when it replaces an earlier one
 *   physician_response_undone — an undo; the retracted entry is kept in `previous`
 *   alert_status — pending/reviewed/… transitions of an alert, with the physician's reason
 * Nothing here is a label, a Core review or training data; the origin (`source`: rule / ai / evidence_library …) is kept so machine suggestions can never be mistaken for physician findings.
 * Idempotent across reloads: an event is marked as seen only AFTER the capture queue accepted it (so nothing is lost while capture is unconfigured, nothing is duplicated after a reload). */
(()=>{
'use strict';
if(window.nexaRadarCaptureV524)return;
const stable=v=>{if(Array.isArray(v))return'['+v.map(stable).join(',')+']';if(v&&typeof v==='object')return'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';return JSON.stringify(v)};
// S10.3: 53-bit cyrb53 + length as LOCAL dedupe key only (replaces 32-bit djb2: a collision would silently drop an event). Integrity is proven by the M2 digest chain, never by this key.
const h=s=>{let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return(4294967296*(2097151&h2)+(h1>>>0)).toString(36)+'.'+s.length.toString(36)};
const SCHEMA='nexa.radar.event.v2';
// Classification of what the physician actually recorded. never_negative: NSA / does-not-know are NOT clinical negatives.
function answerClass(cur){const a=String(cur?.action||''),v=String(cur?.value||'').trim();
  if(a==='not_applicable')return{answer_class:'not_applicable',clinical_negative:false};
  if(a==='does_not_know')return{answer_class:'does_not_know',clinical_negative:false};
  if(a==='dismissed')return{answer_class:'dismissed',clinical_negative:false};
  if(a==='evaluated')return{answer_class:'evaluated_elsewhere',clinical_negative:false};
  if(a==='answer'){if(/^(?:sim)\b/i.test(v))return{answer_class:'yes',clinical_negative:false};if(/^(?:n[aã]o)\s*[.,!]?$/i.test(v))return{answer_class:'no',clinical_negative:true};if(/^n[aã]o (?:sei|sabe)\b/i.test(v))return{answer_class:'does_not_know',clinical_negative:false};return{answer_class:'free_text',clinical_negative:false}}
  return{answer_class:'other',clinical_negative:false}}
const LISTS=['items','alerts','confirm'],clip=(v,n)=>String(v==null?'':v).slice(0,n);
function suggestionPayload(list,it,state,ctx){
  return{schema:SCHEMA,event:'suggestion_displayed',list,suggestion_id:clip(it.id,80),concept:clip(it.concept,80),category:clip(it.category||it.kind||'',60),priority:clip(it.priority,20),red_flag:it.redFlag===true,
    question:clip(it.question,400),reason:clip(it.reason,400),status:clip(it.status||'',30),target_section:clip(it.targetSection||'',40),answer_type:clip(it.answerType||'',20),
    source:clip(it.source||(list==='alerts'?it.kind:'')||'unreported',40),
    evidence:(Array.isArray(it.evidence)?it.evidence:[]).slice(0,4).map(e=>({quote:clip(e?.quote,240),section:clip(e?.section,50),state:clip(e?.state,30),temporal:clip(e?.temporal,30)})),
    // Radar 3.3: origin of the question (library|engine_rule|ai), pathway+version and response kind; additive, absent for legacy items
    ...(it.origin?{question_origin:clip(it.origin,20)}:{}),...(it.pathway&&it.pathway.id?{pathway:{id:clip(it.pathway.id,60),version:clip(it.pathway.version,16)}}:{}),...(it.response&&it.response.kind?{response_kind:clip(it.response.kind,20)}:{}),
    related:(Array.isArray(it.related)?it.related:[]).slice(0,12).map(x=>clip(x,60)),
    radar_state_version:state.version??null,radar_meta:state.radarMeta&&typeof state.radarMeta==='object'?JSON.parse(JSON.stringify(state.radarMeta)):null,evidence_library_version:ctx.evidenceLibraryVersion||null,
    view_mode:ctx.viewMode||null,transcript_status:clip(state.transcriptStatus,20),displayed_at:ctx.at,transcript_revision:ctx.transcriptRevision??null,generated_by:/^ai|openai|nexa-core/i.test(String(it.source||''))?'ai':'local_rule',ai_output_is_clinical_truth:false};
}
const suggestionKey=(list,it)=>'s|'+list+'|'+it.id+'|'+h(stable([it.question,it.reason,it.priority,it.source,it.evidenceKey||it.evidence,it.status]));
/** Pure: compares the published state with what is already recorded; returns [{key,payload}] in a deterministic order. `memory` = {entries:Map(ledger id->entry JSON), alerts:Map(id->status|reason), sugg:Map(list|id -> key)}. */
function diff(state,seen,memory,ctx){
  const out=[];if(!state||typeof state!=='object')return out;
  for(const list of LISTS)for(const it of Array.isArray(state[list])?state[list]:[]){
    if(!it||typeof it.id!=='string'||!it.id)continue;const key=suggestionKey(list,it);if(seen.has(key))continue;
    const slot=list+'|'+it.id,had=memory.sugg.get(slot),p=suggestionPayload(list,it,state,ctx);if(had&&had!==key)p.event='suggestion_changed';out.push({key,payload:p,commit:()=>memory.sugg.set(slot,key)});
  }
  const ledger=state.ledger&&typeof state.ledger==='object'?state.ledger:{};
  const present=new Set();for(const list of LISTS)for(const it of Array.isArray(state[list])?state[list]:[])if(it&&typeof it.id==='string')present.add(list+'|'+it.id);
  const clarified=new Set((Array.isArray(state.clarified)?state.clarified:[]).map(c=>c&&c.id).filter(Boolean));
  if(state.hasContext!==false&&ctx.allowRemoval!==false)for(const [slot] of [...memory.sugg]){
    if(present.has(slot))continue;const id=slot.slice(slot.indexOf('|')+1);
    const reason=ledger[id]?'answered_by_physician':clarified.has(id)?'clarified_by_evidence':'no_longer_indicated';
    const key='x|'+slot+'|'+h(reason+'|'+stable(memory.sugg.get(slot)));if(seen.has(key)){memory.sugg.delete(slot);continue}
    out.push({key,payload:{schema:SCHEMA,event:'suggestion_removed',list:slot.slice(0,slot.indexOf('|')),suggestion_id:clip(id,80),removal_reason:reason,ignored_is_not_incorrect:true,removed_at:ctx.at,transcript_revision:ctx.transcriptRevision??null},commit:()=>memory.sugg.delete(slot)});
  }
  for(const id of Object.keys(ledger).sort()){
    const cur=ledger[id],js=stable(cur),prev=memory.entries.get(id);if(prev===js)continue;
    const key='r|'+id+'|'+h(js);if(seen.has(key)){memory.entries.set(id,js);continue}
    out.push({key,payload:{schema:SCHEMA,...answerClass(cur),transcript_revision:ctx.transcriptRevision??null,event:'physician_response',suggestion_id:clip(id,80),action:clip(cur?.action,30),value:clip(cur?.value,2000),section:clip(cur?.section,40),responded_at:clip(cur?.at,40),
      previous:prev?JSON.parse(prev):null,is_correction:!!prev,superseded:cur?.superseded?JSON.parse(JSON.stringify(cur.superseded)):null,evidence_key:clip(cur?.evidenceKey,300),
      // Radar 3.3: who answered (manual physician vs recognised), structured pain (qualitative and numeric kept apart) and how many earlier answers are preserved
      ...(cur?.origin?{origin:clip(cur.origin,30),validated_by_physician:cur.validated_by_physician===true}:{}),...(cur?.pain?{pain:JSON.parse(JSON.stringify(cur.pain))}:{}),...(Array.isArray(cur?.revisions)&&cur.revisions.length?{revisions:cur.revisions.length}:{})},commit:()=>memory.entries.set(id,js)});
  }
  for(const [id,js] of [...memory.entries])if(!(id in ledger)){
    const key='u|'+id+'|'+h(js);if(seen.has(key)){memory.entries.delete(id);continue}
    out.push({key,payload:{schema:SCHEMA,event:'physician_response_undone',suggestion_id:clip(id,80),previous:JSON.parse(js),undone_at:ctx.at},commit:()=>memory.entries.delete(id)});
  }
  for(const a of Array.isArray(state.alertJournal)?state.alertJournal:[]){
    if(!a||typeof a.id!=='string')continue;const sig=clip(a.status,20)+'|'+clip(a.reason,300),key='a|'+a.id+'|'+h(sig),prev=memory.alerts.get(a.id);
    if(prev===sig||seen.has(key)){memory.alerts.set(a.id,sig);continue}
    if(prev===undefined&&a.status==='active'){memory.alerts.set(a.id,sig);continue}   // first appearance as active is already covered by suggestion_displayed
    out.push({key,payload:{schema:SCHEMA,event:'alert_status',suggestion_id:clip(a.id,80),status:clip(a.status,20),reason:clip(a.reason,300),previous_status:prev?prev.split('|')[0]:null,first_seen:clip(a.firstSeen,40),changed_at:ctx.at},commit:()=>memory.alerts.set(a.id,sig)});
  }
  return out;
}
/** Pure. Guided Radar log → one append-only event per NEW entry. Separate from diff(): the guided answers are not ledger entries and must never look like undone ones. The heard sentence is not in the log. */
function diffGuided(detail,seen,ctx){
  const out=[];for(const x of Array.isArray(detail?.registro)?detail.registro:[]){
    if(!x||!Number.isSafeInteger(x.seq)||typeof x.ref!=='string')continue;const key='g|'+x.seq+'|'+h(stable(x));if(seen.has(key))continue;
    out.push({key,commit(){},payload:{schema:SCHEMA,event:'guided_entry',library_id:'nexa.radar.roteiros',library_version:clip(detail.roteiros,16),seq:x.seq,at:clip(x.at,40),kind:clip(x.tipo,20),ref:clip(x.ref,160),
      value:x.valor==null?null:clip(x.valor,200),detail:x.extra==null?null:clip(x.extra,200),vital_class:x.classe??null,origin:clip(x.origem,30),needs_confirmation:x.confirmar===true,revises:x.revisa??null,retracted:x.valor==null,
      validated_by_physician:x.origem==='physician_manual'&&x.valor!=null&&['perfil','vital','resposta','hipotese'].includes(x.tipo),transcript_revision:ctx.transcriptRevision??null}});
  }
  return out;
}
function start({record,encounterId,ownerId=()=>null,transcriptRevision=()=>null,viewMode=()=>document.body?.dataset?.nexaRadarViewMode||null,evidenceLibraryVersion=()=>window.nexaRadar?.snapshot?.()?.evidence_library_version||null,storage=window.localStorage,throttleMs=0,target=window}){
  if(typeof record!=='function'||typeof encounterId!=='function')throw new Error('RADAR_CAPTURE_CONFIG_INVALID');
  const mem=new Map(),loadSeen=(owner,enc)=>{try{return new Set(JSON.parse(storage.getItem('nexa-radar-capture-seen:'+(owner||'-')+':'+enc)||'[]'))}catch{return new Set}},saveSeen=(owner,enc,s)=>{try{storage.setItem('nexa-radar-capture-seen:'+(owner||'-')+':'+enc,JSON.stringify([...s].slice(-1500)))}catch{}};
  const stats={published:0,recorded:0,failed:0,dropped_context_changed:0,by_encounter:{}};
  let chain=Promise.resolve();
  const clone=st=>{const o={};for(const k of ['version','radarMeta','items','alerts','confirm','ledger','alertJournal','transcriptStatus','clarified','hasContext']){try{o[k]=st&&st[k]!==undefined?structuredClone(st[k]):undefined}catch{o[k]=undefined}}return o};
  // S10.3: the encounter, the owner and the transcript revision are bound HERE, when the state is PUBLISHED, never when the async queue gets to it.
  // If the owner/encounter changed before the queued job runs, the job is NOT written under the new identity: it is counted as dropped_context_changed (visible in stats(), never silent).
  async function process(job){
    const {state,enc,owner,rev,at}=job;if(!enc)return;
    const key=(owner||'-')+':'+enc;
    if(!mem.has(key)){if(mem.size>8)mem.delete(mem.keys().next().value);mem.set(key,{memory:{entries:new Map(),alerts:new Map(),sugg:new Map()},seen:loadSeen(owner,enc)})}
    const m=mem.get(key),events=job.guided?diffGuided(job.guided,m.seen,{transcriptRevision:rev}):diff(state,m.seen,m.memory,{at,viewMode:viewMode(),evidenceLibraryVersion:evidenceLibraryVersion(),transcriptRevision:rev});
    const st=stats.by_encounter[enc]||(stats.by_encounter[enc]={recorded:0,failed:0});
    for(const e of events){
      if(encounterId()!==enc||(owner&&ownerId()!==owner)){stats.dropped_context_changed++;st.failed++;break}
      let ok=false;try{ok=(await record('radar',e.payload,enc,{expectedOwner:owner||undefined}))===true}catch{}
      if(!ok){stats.failed++;st.failed++;break}
      m.seen.add(e.key);e.commit();saveSeen(owner,enc,m.seen);stats.recorded++;st.recorded++;
    }
  }
  const handle=state=>{const enc=encounterId(),owner=ownerId();stats.published++;const job={state:clone(state),enc,owner,rev:transcriptRevision(),at:new Date().toISOString()};chain=chain.then(()=>process(job)).catch(()=>{});return chain};
  const handleGuided=detail=>{const job={guided:structuredClone(detail||{}),enc:encounterId(),owner:ownerId(),rev:transcriptRevision(),at:new Date().toISOString()};chain=chain.then(()=>process(job)).catch(()=>{});return chain};
  /** Closing summary: counts only (no clinical text). Recorded once per call; idempotent per (encounter,digest-of-counts). */
  function finish(state,preservation={}){
    const enc=encounterId(),owner=ownerId(),snap=clone(state||{}),items=snap.items||[],ledger=snap.ledger||{};
    const answered=Object.keys(ledger),pending=items.filter(i=>!ledger[i.id]).map(i=>i.id);
    const job={enc,owner,at:new Date().toISOString(),state:snap};
    const payload={schema:SCHEMA,event:'session_close',closed_at:job.at,transcript_revision:transcriptRevision(),
      answered_count:answered.length,answer_classes:answered.reduce((o,id)=>{const c=answerClass(ledger[id]).answer_class;o[c]=(o[c]||0)+1;return o},{}),
      pending_count:pending.length,pending_ids:pending.slice(0,40),pending_critical_count:items.filter(i=>!ledger[i.id]&&(i.redFlag||i.priority==='critical')).length,
      alerts_active:(snap.alerts||[]).length,alerts_pending_review:(snap.alertJournal||[]).filter(a=>a&&a.status==='pending').length,
      contradictions_open:(snap.confirm||[]).filter(i=>i&&i.category==='contradiction').length,
      capture_state:{recorded:stats.by_encounter[enc]?.recorded||0,failed:stats.by_encounter[enc]?.failed||0,...preservation},ignored_is_not_incorrect:true};
    chain=chain.then(async()=>{if(!enc||encounterId()!==enc)return false;let ok=false;try{ok=(await record('radar',payload,enc,{expectedOwner:owner||undefined}))===true}catch{}if(!ok)stats.failed++;else stats.recorded++;return ok}).catch(()=>false);return chain;
  }
  target.addEventListener('nexa:radar-state',e=>{void handle(e.detail?.state)});
  target.addEventListener('nexa:radar-guided',e=>{void handleGuided(e.detail)});
  return{handle,handleGuided,finish,stats:()=>JSON.parse(JSON.stringify(stats)),flush:()=>chain};
}
window.nexaRadarCaptureV524=Object.freeze({diff,diffGuided,start,answerClass,SCHEMA,mode:'candidate_not_deployed',trainingAuthorized:false});
})();
