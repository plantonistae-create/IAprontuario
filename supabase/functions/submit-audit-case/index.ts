import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.8";
import { capabilityProviderFromEnv, executeCapability, withTechnicalExecutionHeaders } from "../_shared/nexa-ai-capability.mjs";
import { isPlainObject, normalizeSnapshotVersion, safeCoreContext, validateDeidentifiedEnvelope } from "./audit-contract.mjs";
import { canonicalDigest, clientClaimKeys, evaluateAck, evaluateConsent, sourceDrifted } from "./authority-contract.mjs";
import { sanitizeRadarFeedback } from "../_shared/nexa-radar-feedback.mjs";
import { sanitizeRadarCapture } from "../_shared/nexa-radar-capture-v3.mjs";

const env=(name:string)=>Deno.env.get(name)||'';
// S90 Gate C authority flags (default OFF = legacy behavior). Read per request. See docs/NEXA_S90_HANDLER_AUTHORITY.md.
const flag=(name:string)=>['1','true','on'].includes(env(name).trim().toLowerCase());
const SUPABASE_URL=env('SUPABASE_URL');
const SUPABASE_ANON_KEY=env('SUPABASE_ANON_KEY');
const SERVICE_KEY=env('SUPABASE_SERVICE_ROLE_KEY');
const AI_KEY=env('OPENAI_API_KEY');
const MODEL=env('AUDIT_DEID_MODEL')||'gpt-5.6-luna';
const AUDIT_PROVIDER=capabilityProviderFromEnv('audit.submit',(name)=>Deno.env.get(name));
const ORIGIN=env('ALLOWED_ORIGIN')||'https://plantonistae-create.github.io';
const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8'}});
function outputText(payload:any){if(typeof payload?.output_text==='string')return payload.output_text;for(const item of payload?.output||[])for(const content of item?.content||[])if(content?.type==='output_text'&&typeof content?.text==='string')return content.text;return''}

function sourceCoreContext(body:any,source:any){
  const base=isPlainObject(body?.core_context)?body.core_context:{};
  const autosave=isPlainObject(source?.processing_meta?.encounter_autosave)?source.processing_meta.encounter_autosave:{};
  const merged={
    ...base,
    speaker_attribution:isPlainObject(base.speaker_attribution)?base.speaker_attribution:
      (isPlainObject(source?.processing_meta?.speaker_attribution)?source.processing_meta.speaker_attribution:{}),
    schema_version:'3',
    clinical_plan:isPlainObject(base.clinical_plan)?base.clinical_plan:(isPlainObject(autosave.clinicalPlan)?autosave.clinicalPlan:{}),
    protocol_usage:Array.isArray(source?.protocol_usage)?source.protocol_usage:(Array.isArray(base.protocol_usage)?base.protocol_usage:[]),
    radar_learning:isPlainObject(base.radar_learning)?base.radar_learning:(isPlainObject(autosave.radar)?{items:Array.isArray(autosave.radar.items)?autosave.radar.items:[],answers:isPlainObject(autosave.radar.ledger)?autosave.radar.ledger:{}}:{}),
    destination:isPlainObject(base.destination)?base.destination:(isPlainObject(autosave.destination)?autosave.destination:{}),
    audit_submission_snapshot:{
      ...(isPlainObject(base.audit_submission_snapshot)?base.audit_submission_snapshot:{}),
      captured_at:new Date().toISOString(),
      source_consultation_id:String(source?.encounter_id||body?.source_consultation_id||''),
      source_updated_at:String(source?.updated_at||''),
      source_sync_version:Math.max(0,Number(source?.sync_version||0)),
      immutable_submission:false,
      capture_reason:String(body?.core_context?.audit_submission_snapshot?.capture_reason||'automatic_handoff'),
      frontend_version:String(body?.core_context?.audit_submission_snapshot?.frontend_version||'18.10.1'),
    },
  };
  return {...safeCoreContext(merged),radar_capture:sanitizeRadarCapture({...merged.radar_learning,frontend_version:merged.audit_submission_snapshot.frontend_version})};
}

// S91: per-isolate in-flight reservation (one AI call per key per isolate; cross-isolate duplicates are stopped only by the DB unique key).
const inflight=new Set<string>();

serve(async(req)=>{
 let reservedKey='';
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
 // P0 PROSPECTIVE AUDIT STOP: no trusted purpose-specific consent event or
 // final physician review ACK is bound to a synchronized source version/digest.
 // Client flags, browser timestamps and successful offline CI are NOT authority.
 // No environment switch, request header or client-supplied bypass exists.
 // A separately authorized authoritative Gate C must replace this STOP.
 const auditSubmissionBlockedPendingGateC=true;
 if(auditSubmissionBlockedPendingGateC)
  return json({error:'AUDIT_GATE_C_NO_GO',audit_submitted:false},423);
 try{
  const auth=req.headers.get('Authorization')||'';if(!auth.startsWith('Bearer '))return json({error:'UNAUTHORIZED'},401);
  const userClient=createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{global:{headers:{Authorization:auth}}});
  const {data:{user},error:userError}=await userClient.auth.getUser();if(userError||!user)return json({error:'UNAUTHORIZED'},401);
  const {data:caps,error:capsError}=await userClient.rpc('get_my_capabilities');if(capsError)return json({error:'CAPABILITIES_UNAVAILABLE'},403);
  const cap=Array.isArray(caps)?caps[0]:caps;if(!cap||cap.access_status!=='active'||!cap.clinical_access)return json({error:'CLINICAL_ACCESS_REQUIRED'},403);

  const body=await req.json().catch(()=>({}));
  const sourceId=String(body?.source_consultation_id||'');
  const snapshotVersion=normalizeSnapshotVersion(body?.snapshot_version);
  if(!/^[0-9a-f-]{36}$/i.test(sourceId))return json({error:'INVALID_PAYLOAD'},400);
  const strict=flag('NEXA_AUTHORITY_STRICT'),needConsent=flag('NEXA_REQUIRE_PREAI_CONSENT'),needAck=flag('NEXA_REQUIRE_FINAL_ACK');
  // N01/N02: in strict mode the clinical payload comes ONLY from the persisted source; any client claim is a STOP.
  if(strict&&clientClaimKeys(body).length)return json({error:'CLIENT_CLINICAL_CLAIM'},400);

  const {data:source,error:sourceError}=await userClient
    .from('consultation_history')
    .select('id,encounter_id,user_id,fields,encounter_state,audit_priority,updated_at,sync_version,processing_meta,protocol_usage')
    .eq('encounter_id',sourceId)
    .maybeSingle();
  if(sourceError)return json({error:'SOURCE_LOOKUP_FAILED'},500);

  // S91 always-on isolation guard (independent of STRICT): RLS hides other physicians' encounters from userClient,
  // so a null `source` is NOT proof the encounter is absent. Ask the service-role client; an encounter owned by
  // someone else is reported exactly like a missing one (no existence leak) BEFORE any AI call or write.
  const admin=createClient(SUPABASE_URL,SERVICE_KEY,{auth:{persistSession:false}});
  if(!source){
    const {data:foreign,error:foreignError}=await admin.from('consultation_history').select('id,user_id').eq('encounter_id',sourceId).maybeSingle();
    if(foreignError)return json({error:'SOURCE_LOOKUP_FAILED'},500);
    if(foreign&&foreign.user_id!==user.id)return json({error:'SOURCE_NOT_FOUND'},404);
  }

  if(source&&source.encounter_state!=='ready_for_audit'){
    return json({error:'SOURCE_NOT_READY'},409);
  }

  // N01/N03: strict (or any producer-backed gate) requires a persisted source visible to, and owned by, the caller.
  if((strict||needConsent||needAck)&&!source)return json({error:'SOURCE_NOT_FOUND'},404);
  if(strict&&source!.user_id!==user.id)return json({error:'OWNER_MISMATCH'},403);

  const fields=strict?source!.fields:(source?.fields??body?.fields);
  if(!isPlainObject(fields))return json({error:'INVALID_PAYLOAD'},400);

  const sourceSyncVersion=Math.max(0,Number(source?.sync_version||0));
  const sourcePriority=Math.max(0,Math.min(2,Number(source?.audit_priority||(strict?0:body?.audit_priority)||0)));
  const sourceUpdatedAt=source?.updated_at||null;
  const coreContext=sourceCoreContext(strict?{}:body,source);
  const requireLearningLayers=isPlainObject(body?.core_context?.learning_layers);

  const {data:existing,error:lookupError}=await admin.from('audit_cases')
    .select('id,status,source_sync_version,priority,submitted_at,submitted_by')
    .eq('source_consultation_id',sourceId)
    .eq('snapshot_version',snapshotVersion)
    .maybeSingle();
  if(lookupError)return json({error:'AUDIT_LOOKUP_FAILED'},500);

  // S91: a case owned by another physician is never treated as idempotent/updatable by this caller (no existence leak).
  if(existing&&existing.submitted_by&&existing.submitted_by!==user.id)return json({error:'SOURCE_NOT_FOUND'},404);
  if(existing&&existing.status!=='pending')return json({error:'ALREADY_REVIEWED',case_id:existing.id,status:existing.status},409);
  if(existing&&Number(existing.source_sync_version||0)>=sourceSyncVersion&&Number(existing.priority||0)>=sourcePriority){
    return json({error:'ALREADY_SUBMITTED',case_id:existing.id,status:existing.status},409);
  }

  // N04/N05 (BLOCKED_NEEDS_PRODUCER): durable pre-AI consent and final ACK come from trusted backend RPCs that
  // do not exist yet. Flag-gated; when ON and the producer is missing/errors/mismatches, STOP before any AI call.
  if(needConsent){
    const {data:c,error:cErr}=await userClient.rpc('nexa_preai_consent_status',{p_encounter_id:sourceId});
    if(cErr||!evaluateConsent(Array.isArray(c)?c[0]:c,{actorId:user.id,encounterId:sourceId}).ok)return json({error:'PREAI_CONSENT_UNVERIFIED'},403);
  }
  if(needAck){
    const {data:a,error:aErr}=await userClient.rpc('nexa_final_ack_status',{p_encounter_id:sourceId});
    if(aErr||!evaluateAck(Array.isArray(a)?a[0]:a,{actorId:user.id,encounterId:sourceId,syncVersion:sourceSyncVersion,digest:await canonicalDigest(source!.fields)}).ok)return json({error:'FINAL_ACK_UNVERIFIED'},403);
  }

  // S91: concurrent identical requests must not both reach the external AI.
  reservedKey=`${sourceId}:${snapshotVersion}`;
  if(inflight.has(reservedKey)){reservedKey='';return json({error:'SUBMISSION_IN_PROGRESS'},409)}
  inflight.add(reservedKey);

  const input={fields,core_context:coreContext};
  const prompt=`Retorne SOMENTE JSON com fields e core_context. Desidentifique completamente o caso, inclusive PII em texto livre. Preserve conteúdo clínico e preserve separadamente learning_layers.original_ai e learning_layers.physician_final; audit_corrected permanece null. Preserve destination, hypothesis_validation e audit_submission_snapshot. Preserve a lista radar_learning.items com os mesmos id e concept para auditoria das perguntas efetivamente sugeridas, inclusive as anteriores que já não são pendências. Preserve question e reason somente após remover qualquer identificação pessoal. Não invente perguntas, não gere retrospectivamente itens ausentes; se um texto não puder ser desidentificado com segurança deixe question/reason vazios. A seção radar_feedback, se presente, deve conter somente ações em conceitos clínicos, sem citações de falas nem dados pessoais. Não inclua identificadores do paciente ou médico. Não invente dados. Entrada: ${JSON.stringify(input).slice(0,48000)}`;
  const {value:deidExecution,metadata:auditExecutionMetadata}=await executeCapability({
    capability:'audit.submit',
    provider:AUDIT_PROVIDER,
    model:MODEL,
    execute:async()=>{
      const upstream=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${AI_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:MODEL,store:false,reasoning:{effort:'low'},input:prompt,text:{format:{type:'json_object'}}})});
      const raw=await upstream.text();if(!upstream.ok)return json({error:'DEIDENTIFICATION_FAILED'},502);
      const parsed=JSON.parse(raw),text=outputText(parsed);if(!text)return json({error:'EMPTY_DEIDENTIFICATION'},502);
      let deid:any;try{deid=JSON.parse(text)}catch{return json({error:'INVALID_DEIDENTIFICATION_JSON'},502)}
      const validation=validateDeidentifiedEnvelope(deid,{requireLearningLayers});if(!validation.ok)return json({error:validation.error},502);
      return {fields:deid.fields,core:safeCoreContext(deid.core_context)};
    },
    validate:(value: unknown)=>value instanceof Response||Boolean(value&&typeof value==='object'&&'fields' in value&&'core' in value),
  });
  if(deidExecution instanceof Response)return withTechnicalExecutionHeaders(deidExecution,auditExecutionMetadata);
  // Technical physician interactions are preserved after deidentification using
  // a strict allowlist. The external model cannot expand them to raw speech.
  const deidentifiedFields=deidExecution.fields;
  const deidentifiedCore={
    ...deidExecution.core,
    radar_feedback:sanitizeRadarFeedback(coreContext.radar_feedback),
    // Preserve categorical evidence independent of model deidentification, never raw text.
    radar_capture:sanitizeRadarCapture(coreContext.radar_capture)
  };
  const withAuditExecution=(response:Response)=>withTechnicalExecutionHeaders(response,auditExecutionMetadata);

  // N06: the AI call may already have run legitimately, but a source that changed meanwhile must not be committed.
  if(strict){
    const {data:reread,error:rereadError}=await userClient.from('consultation_history')
      .select('id,encounter_id,user_id,fields,encounter_state,updated_at,sync_version').eq('encounter_id',sourceId).maybeSingle();
    const drifted=rereadError||!reread||reread.user_id!==user.id||reread.encounter_state!=='ready_for_audit'||
      sourceDrifted({sync_version:source!.sync_version,updated_at:source!.updated_at,digest:await canonicalDigest(source!.fields)},
        {sync_version:reread.sync_version,updated_at:reread.updated_at,digest:await canonicalDigest(reread.fields)});
    if(drifted)return withAuditExecution(json({error:'SOURCE_CHANGED'},409));
  }

  if(existing){
    const {data,error}=await admin.from('audit_cases').update({
      deidentified_fields:deidentifiedFields,
      deidentified_core_context:deidentifiedCore,
      audit_schema_version:'3',
      priority:Math.max(Number(existing.priority||0),sourcePriority),
      source_sync_version:sourceSyncVersion,
      source_updated_at:sourceUpdatedAt,
      last_synced_at:new Date().toISOString(),
    }).eq('id',existing.id).eq('status','pending')
      .select('id,status,submitted_at,snapshot_version,priority,source_sync_version,last_synced_at').single();
    if(error)return withAuditExecution(json({error:'AUDIT_UPDATE_FAILED'},500));
    return withAuditExecution(json({ok:true,updated:true,case:data,audit_schema_version:'3',core_ready_after_review:true,radar_raw_transcript_saved:false}));
  }

  const {data,error}=await admin.from('audit_cases').insert({
    source_consultation_id:sourceId,snapshot_version:snapshotVersion,submitted_by:user.id,
    deidentified_fields:deidentifiedFields,deidentified_core_context:deidentifiedCore,
    audit_schema_version:'3',status:'pending',priority:sourcePriority,
    source_sync_version:sourceSyncVersion,source_updated_at:sourceUpdatedAt,last_synced_at:new Date().toISOString(),
  }).select('id,status,submitted_at,snapshot_version,priority,source_sync_version,last_synced_at').single();
  if(error){if(String(error.code)==='23505')return withAuditExecution(json({error:'ALREADY_SUBMITTED'},409));return withAuditExecution(json({error:'AUDIT_INSERT_FAILED'},500))}
  return withAuditExecution(json({ok:true,updated:false,case:data,audit_schema_version:'3',core_ready_after_review:true,radar_raw_transcript_saved:false}));
 }catch(error){
  console.error('submit-audit-case',error);
  return json({error:'INTERNAL_ERROR'},500);
 }finally{
  if(reservedKey)inflight.delete(reservedKey);
 }
});
