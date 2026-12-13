// REVIEW-ONLY: never imported by index.html, service worker or Edge.
// Requires explicitly injected frozen experimental motor, synthetic data and
// an explicit scope. Its projection is diagnostic, not a replacement UI state.
const VERSION='nexa-radar22-shadow-bridge-v1';
const CONTRACT='nexa-radar-input-contract-2.2.0';
const safeId=x=>typeof x==='string'&&x.length>0&&x.length<=160;
const sameScope=(a,b)=>!!a&&!!b&&a.owner===b.owner&&a.encounter===b.encounter;
export function createRadar22Shadow(assess22){
 if(typeof assess22!=='function')throw Error('MOTOR_REQUIRED');
 let scope=null,active=false,revision=0;
 const clear=()=>{revision++;scope=null;active=false};
 return Object.freeze({
  begin(identity){clear();if(identity?.synthetic!==true||!safeId(identity.owner)||!safeId(identity.encounter))throw Error('SYNTHETIC_SCOPE_REQUIRED');scope={owner:identity.owner,encounter:identity.encounter};active=true;},
  setEnabled(on){revision++;active=on===true&&scope!==null;},
  end:clear,
  async compare(input){
   const ticket=++revision;
   if(!active||input?.synthetic!==true||!sameScope(scope,input))return {status:'withheld',reason:'INACTIVE_OR_SCOPE'};
   if(!Array.isArray(input.facts)||!safeId(input.family)||!Array.isArray(input.operationalItems)||!Array.isArray(input.responses))throw Error('INPUT_CONTRACT');
   // No caller-supplied profile or arbitrary context override. No guessed date, role or inferred age.
   const ctx={profile:'operational',reference_date:input.reference_date??null,age_years:input.age_years??null,age_band:input.age_band??null,sex:input.sex??null,
    responses:structuredClone(input.responses)};
   const r=await assess22(structuredClone(input.facts),input.family,ctx);
   if(ticket!==revision||!active||!sameScope(scope,input))return {status:'withheld',reason:'STALE_SCOPE'};
   if(r?.contract!==CONTRACT||r.profile!=='operational'||r.consultive_only!==true||r.writes_to_record!==false||!Array.isArray(r.questions)||!Array.isArray(r.alerts)||r.questions.length>3)throw Error('OUTPUT_CONTRACT');
   // A readiness label is NEVER clinical permission. No generated question text,
   // alert text, severity, note fields or ledger changes are exposed to the UI.
   // Compare exact IDs only; mismatched concepts are not silently translated.
   const approvedForComparison=r.questions.filter(x=>x.readiness?.status==='operational_candidate'&&safeId(x.id));
   const existing=new Set(input.operationalItems.map(i=>i.id).filter(safeId));
   const candidateIds=[...new Set(approvedForComparison.map(q=>q.id))];
   return Object.freeze({status:'experimental',version:VERSION,contract:CONTRACT,clinicalActivation:false,writeToRecord:false,
    candidateCount:r.questions.length,withheldCount:r.questions.length-approvedForComparison.length+(r.withheld?.length??0),
    overlap:candidateIds.filter(id=>existing.has(id)),
    differences:candidateIds.filter(id=>!existing.has(id)),
    essentialGapCount:r.essential_missing?.length??0,alertCount:r.alerts.length,
    activation:(r.activation??[]).map(x=>({track:x.track,state:x.state})),
    clinicalRulesEnabled:0});
  }
 });
}
