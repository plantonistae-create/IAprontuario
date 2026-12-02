// S10.3c — independent bridge: operational Radar events (nexa.radar.event.v2, Core data contract v1) -> the EXISTING categorical backup "nexa-radar-capture-v3"
// consumed by Audit 2.0 / Data v3 (sanitizeRadarCapture, compileRadarDatasetLabels). Pure, offline, no I/O. It only ever emits categorical fields: no quote, answer, question text, reason or evidence.
// It does NOT label anything: ai_output_is_clinical_truth stays false, an ignored/removed suggestion is never "incorrect", and human review (Audit) remains the only source of labels.
import {sanitizeRadarCapture} from '../supabase/functions/_shared/nexa-radar-capture-v3.mjs';
const STATUS_AFTER_ANSWER={yes:'answered',no:'answered',free_text:'answered',other:'answered',not_applicable:'covered',dismissed:'covered',evaluated_elsewhere:'covered',does_not_know:'asked'};
const STATUS_AFTER_REMOVAL={answered_by_physician:'answered',clarified_by_evidence:'covered',no_longer_indicated:'covered'};
export function radarEventsToCaptureV3(events,provenance={}){
  const items=new Map();let truncated=false;
  for(const e of Array.isArray(events)?events:[]){
    if(!e||e.schema!=='nexa.radar.event.v2')continue;const id=String(e.suggestion_id||'');if(!id)continue;
    if(e.event==='suggestion_displayed'){if(!items.has(id))items.set(id,{id,concept:String(e.concept||id),priority:e.priority,status:'to_ask',redFlag:e.red_flag===true||e.list==='alerts'});}
    else if(e.event==='physician_response'&&items.has(id))items.get(id).status=STATUS_AFTER_ANSWER[e.answer_class]||'asked';
    else if(e.event==='physician_response_undone'&&items.has(id))items.get(id).status='asked';      // undo returns the item to an unresolved state
    else if(e.event==='suggestion_removed'&&items.has(id))items.get(id).status=STATUS_AFTER_REMOVAL[e.removal_reason]||'covered';
  }
  if(items.size>150)truncated=true;
  return sanitizeRadarCapture({...provenance,items:[...items.values()],trace_truncated:truncated});
}
