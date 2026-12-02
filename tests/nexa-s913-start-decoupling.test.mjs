// S9.13: text preservation (capture RPCs) must start without the audio-backup queue; audio backup needs its own flag and still fails closed on an incompatible queue.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = globalThis;
await import('../nexa-preservation-adapters-v523.js');
const P = window.nexaPreservationAdaptersV523;
const sb = { rpc: async () => ({ data: null }), auth: { getSession: async () => ({ data: { session: null } }) } };
const mk = () => { const calls = []; window.nexaAssistAuthorityV514 = { transport: () => ({}) }; window.nexaAudioCheckpointP0 = { chunkBuffers: () => {} };
  window.nexaCaptureV516 = { configure: (c) => calls.push(['cap.configure', Object.keys(c.transport).sort().join(',')]), resume: async () => calls.push(['cap.resume']) };
  window.nexaAudioBackupQueueV514 = { configure: (c) => { calls.push(['queue.configure']); if (typeof c.sync !== 'function') throw new Error('BACKUP_QUEUE_CONFIG_INVALID'); }, resume: async () => calls.push(['queue.resume']) }; return calls; };
const args = (flags) => ({ sb, supabaseUrl: 'https://x.supabase.co', anonKey: 'k', flags, owner: () => 'o' });
test('flags off => nothing starts', () => { const c = mk(); assert.equal(P.start(args({})).reason, 'FLAG_OFF'); assert.equal(P.start(args({ remotePreservation: true })).reason, 'AUTHORITY_REQUIRED'); assert.deepEqual(c, []); });
test('remotePreservation + assistAuthority starts TEXT capture only (no audio queue touched)', () => { const c = mk(); const r = P.start(args({ remotePreservation: true, assistAuthority: true })); assert.deepEqual(r, { started: true, reason: null }); assert.deepEqual(c.map((x) => x[0]), ['cap.configure', 'cap.resume']); assert.equal(c[0][1], 'append,readChain,verifyChain'); });
test('audio backup is separate, explicit, and fails closed (capture NOT configured) on the known incompatible queue interface', () => { const c = mk(); const r = P.start(args({ remotePreservation: true, assistAuthority: true, remoteAudioBackup: true })); assert.equal(r.started, false); assert.equal(r.reason, 'BACKUP_QUEUE_CONFIG_INVALID'); assert.ok(!c.some((x) => x[0] === 'cap.configure')); });
