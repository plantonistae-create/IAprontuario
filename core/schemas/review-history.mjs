import { defineSchema, validate, ID } from './engine.mjs';

export const ReviewEventSchema = defineSchema({
  nested: true, name: 'review-event', version: 'nexa-core-review-event-v1',
  fields: {
    seq: { type: 'integer', min: 1 }, at: { type: 'iso' }, actor: { type: 'string', minLength: 3, maxLength: 200 },
    actor_role: { type: 'enum', values: ['machine', 'physician', 'core_reviewer'] },
    action: { type: 'enum', values: ['machine_output', 'physician_edit', 'physician_approve', 'core_review_approve', 'core_review_reject'] },
    before_digest: { type: 'sha256', nullable: true }, after_digest: { type: 'sha256' },
  },
});
const ROLE_FOR = { machine_output: 'machine', physician_edit: 'physician', physician_approve: 'physician', core_review_approve: 'core_reviewer', core_review_reject: 'core_reviewer' };

/** Physician review/correction history: contiguous seq, digest-chained edits, role-appropriate actions. A physician correction is NOT a Core review. */
export const ReviewHistorySchema = defineSchema({
  name: 'review-history', version: 'nexa-core-review-history-v1',
  fields: { record_id: ID, events: { type: 'array', items: { type: 'schema', schema: ReviewEventSchema }, maxItems: 1000 } },
  refine(o, err) {
    let prev = null, prevAt = -Infinity;
    o.events.forEach((e, i) => {
      const p = `events[${i}]`;
      if (e.seq !== i + 1) err(`${p}.seq`, 'SEQ_GAP');
      if (ROLE_FOR[e.action] !== e.actor_role) err(`${p}.actor_role`, 'ROLE_ACTION_MISMATCH');
      if (i === 0 ? e.before_digest !== null : e.before_digest !== prev) err(`${p}.before_digest`, 'CHAIN_BROKEN');
      if (Date.parse(e.at) < prevAt) err(`${p}.at`, 'TIME_REGRESSION');
      if (e.action.startsWith('core_review') && !o.events.slice(0, i).some((x) => x.action === 'machine_output' || x.action.startsWith('physician'))) err(`${p}.action`, 'CORE_REVIEW_WITHOUT_PRIOR_OUTPUT');
      prev = e.after_digest; prevAt = Date.parse(e.at);
    });
  },
});
export const validateReviewHistory = (o) => validate(ReviewHistorySchema, o);
/** True only when the LAST event is a core_reviewer approval whose after_digest equals the given record digest. */
export const isCoreApproved = (h, digest) => { const e = h.events.at(-1); return !!e && e.action === 'core_review_approve' && e.after_digest === digest; };
