// Separation of purposes: preservation records are ASSISTENTIAL. They carry no training/evaluation/export rights, and this module
// has no way to mint a core rights grant or a core capture record. Rights must come from a separate, explicit grant outside this module.
import { PURPOSE, NO_RIGHTS } from './manifest.mjs';

export const makePreservationRecord = ({ handle, chunkCount, sealed }) => Object.freeze({
  schema_version: 'nexa-pres-record-v1', purpose: PURPOSE, handle, chunk_count: chunkCount, sealed: !!sealed,
  rights: Object.freeze({ ...NO_RIGHTS }), grants: Object.freeze([]),
});
export { PURPOSE, NO_RIGHTS };
