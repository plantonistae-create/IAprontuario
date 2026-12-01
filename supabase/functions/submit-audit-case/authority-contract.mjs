// S90 Gate C authority contract helpers for submit-audit-case. PURE: no I/O, no env, no network.
// Mirrors the hash-verified model gate-c-origem/pure-authority-model.mjs (N01-N09).
// The consent / ACK producers referenced here (RPCs nexa_preai_consent_status and
// nexa_final_ack_status) DO NOT EXIST YET: the handler only consumes them behind explicit
// feature flags and fails closed when they are absent. See docs/NEXA_S90_HANDLER_AUTHORITY.md.

// Body keys that are client claims over clinical/authority state (same list as the model).
export const CLIENT_CLAIM_KEYS = Object.freeze([
  'fields','core_context','reviewed_documentation','learning_layers','destination',
  'processing_meta','protocol_usage','consent_recorded_at','sync_version','digest',
  'submitted_by','owner_user_id'
]);

export function clientClaimKeys(body){
  if(!body||typeof body!=='object'||Array.isArray(body))return[];
  return CLIENT_CLAIM_KEYS.filter(k=>Object.prototype.hasOwnProperty.call(body,k));
}

export function stableStringify(value){
  if(Array.isArray(value))return'['+value.map(stableStringify).join(',')+']';
  if(value&&typeof value==='object')return'{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stableStringify(value[k])).join(',')+'}';
  return JSON.stringify(value===undefined?null:value);
}

// Provisional digest contract: sha256 hex of the key-sorted JSON of consultation_history.fields.
export async function canonicalDigest(fields){
  const bytes=new TextEncoder().encode(stableStringify(fields));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
}

// Durable, specific, pre-AI consent record produced by a trusted backend.
export function evaluateConsent(rec,{actorId,encounterId}){
  const ok=!!rec&&typeof rec==='object'&&rec.durable===true&&rec.precedes_external_processing===true&&
    rec.external_ai===true&&rec.audit===true&&rec.actor_id===actorId&&rec.encounter_id===encounterId;
  return ok?{ok:true}:{ok:false,code:'PREAI_CONSENT_UNVERIFIED'};
}

// Final physician ACK bound to the exact source version and digest.
export function evaluateAck(rec,{actorId,encounterId,syncVersion,digest}){
  const ok=!!rec&&typeof rec==='object'&&rec.durable===true&&rec.explicit_physician_action===true&&
    rec.actor_id===actorId&&rec.encounter_id===encounterId&&
    Number(rec.sync_version)===Number(syncVersion)&&typeof rec.digest==='string'&&rec.digest===digest;
  return ok?{ok:true}:{ok:false,code:'FINAL_ACK_UNVERIFIED'};
}

export function sourceDrifted(before,after){
  if(!before||!after)return true;
  return Number(before.sync_version||0)!==Number(after.sync_version||0)||
    String(before.updated_at||'')!==String(after.updated_at||'')||before.digest!==after.digest;
}
