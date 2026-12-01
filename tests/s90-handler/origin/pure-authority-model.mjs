// Synthetic, in-memory contract model. Never import the Edge handler or clients.
// A positive model result is NOT permission to call AI or write PostgreSQL.
const clinicalClientKeys = [
  'fields', 'core_context', 'reviewed_documentation', 'learning_layers',
  'destination', 'processing_meta', 'protocol_usage', 'consent_recorded_at',
  'sync_version', 'digest', 'submitted_by', 'owner_user_id'
];
const deny = code => Object.freeze({status:'STOP', code, simulatedEligible:false,
  externalAiAuthorized:false, privilegedWriteAuthorized:false,
  stateTransitionAuthorized:false});
const same = (value, expected) => value === expected;

export function assessPreAi({actor, capabilities, body, source, consent, ack,
  receipt, observed} = {}) {
  if (!actor?.serverVerified || !actor?.id) return deny('AUTH_UNVERIFIED');
  if (!capabilities?.serverVerified || capabilities.actorId !== actor.id ||
      capabilities.activeClinicalAccess !== true) return deny('ACCESS_UNVERIFIED');
  if (!body || clinicalClientKeys.some(key =>
      Object.prototype.hasOwnProperty.call(body,key))) return deny('CLIENT_CLINICAL_CLAIM');
  if (body.snapshot_version !== 'final-v1' || !body.source_consultation_id)
    return deny('REQUEST_INVALID');
  if (!source || !same(source.encounterId,body.source_consultation_id))
    return deny('SOURCE_MISSING');
  if (!same(source.ownerId,actor.id)) return deny('OWNER_MISMATCH');
  if (source.state !== 'ready_for_audit' ||
      !Number.isSafeInteger(source.syncVersion) || source.syncVersion < 1 ||
      !source.digest) return deny('SOURCE_UNATTESTED');
  if (!observed || observed.encounterId !== source.encounterId ||
      observed.ownerId !== actor.id || observed.syncVersion !== source.syncVersion ||
      observed.digest !== source.digest) return deny('SOURCE_CHANGED');
  if (!consent?.serverVerified || !consent?.durable ||
      !consent?.precedesExternalProcessing || !consent?.externalAi || !consent?.audit ||
      consent.actorId !== actor.id || consent.encounterId !== source.encounterId)
    return deny('PREAI_CONSENT_UNVERIFIED');
  if (!ack?.serverVerified || !ack?.durable || !ack?.explicitPhysicianAction ||
      ack.actorId !== actor.id || ack.encounterId !== source.encounterId ||
      ack.syncVersion !== source.syncVersion || ack.digest !== source.digest)
    return deny('FINAL_ACK_UNVERIFIED');
  if (!receipt?.serverVerified || !receipt?.singleUse ||
      receipt.actorId !== actor.id || receipt.encounterId !== source.encounterId ||
      receipt.syncVersion !== source.syncVersion || receipt.digest !== source.digest)
    return deny('RECEIPT_SCOPE_MISMATCH');
  return Object.freeze({status:'SIMULATED_ELIGIBLE', code:'MODEL_ONLY',
    simulatedEligible:true, externalAiAuthorized:false,
    privilegedWriteAuthorized:false, stateTransitionAuthorized:false});
}

// The ledger is a fictional Map. It represents an atomic uniqueness rule for
// contract discussion, not an implementation of database locks or RLS.
export function simulateCommit(input, ledger) {
  const pre = assessPreAi(input);
  if (!pre.simulatedEligible) return pre;
  if (!input.output?.serverVerified ||
      input.output.sourceDigest !== input.source.digest)
    return deny('OUTPUT_UNVERIFIED');
  const key = `${input.source.encounterId}|${input.body.snapshot_version}`;
  const prior = ledger.get(key);
  if (prior && prior.status !== 'pending') return deny('TERMINAL_IMMUTABLE');
  if (prior) return deny('IDEMPOTENT_DUPLICATE_DENIED');
  ledger.set(key, {status:'pending', actorId:input.actor.id,
    syncVersion:input.source.syncVersion, digest:input.source.digest});
  return Object.freeze({status:'SIMULATED_ACCEPTED', code:'MODEL_ONLY',
    simulatedEligible:true, externalAiAuthorized:false,
    privilegedWriteAuthorized:false, stateTransitionAuthorized:false});
}
