// TEST SUPPORT: a 3-"vendor" world built from the S8.0 adapters. Vendor A = S3-like primary storage + custodian A; vendor B = Storage-like secondary + custodian B;
// vendor C = custodian C only; owner = offline VSS shares. Everything is in-process (memory transports) unless a test opts into loopback HTTP.
import { FakeClock, Rng, sha256 } from '../../../preservation/util.mjs';
import { MemoryProvider } from '../../../preservation/providers.mjs';
import { ManifestSigner } from '../../../preservation/manifest.mjs';
import { Replicator } from '../../../preservation/replicator.mjs';
import { PreservationSession } from '../../../preservation/session.mjs';
import { newSessionKey } from '../../../preservation/envelope.mjs';
import { FakeCustodian } from '../../../preservation/custody/custodian.mjs';
import { createOwnerVss, ownerRecipientFromVss, buildKeyringCustody } from '../../../preservation/custody/service.mjs';
import { makeS3Memory, makeStorageMemory } from './factories.mjs';

export const SALT = 'vendor-world-salt-0123456789';
export function createVendorWorld({ seed = 'vw', ownerK = 3, ownerN = 5, devices = ['dev-A', 'dev-B', 'ops'], s3Principal = 'ops', s3Cfg = {}, s3FakeOpts = {} } = {}) {
  const clock = new FakeClock(), rng = new Rng(seed);
  const s3 = makeS3Memory({ clock, principal: s3Principal, cfg: s3Cfg, fakeOpts: s3FakeOpts }), st = makeStorageMemory({ clock });
  const custodians = { a: new FakeCustodian({ id: 'cust-a', provider: 'vendor-a', allow: devices }), b: new FakeCustodian({ id: 'cust-b', provider: 'vendor-b', allow: devices }), c: new FakeCustodian({ id: 'cust-c', provider: 'vendor-c', allow: devices }) };
  const owner = createOwnerVss({ k: ownerK, n: ownerN });
  const w = { clock, rng, s3, st, primary: s3.provider, secondary: st.provider, custodians, owner, local: new MemoryProvider('local'), sessions: [] };
  w.custodianList = () => Object.values(custodians);
  /** Open a session on a given device. Distinct session ids => distinct handles => no key collisions between devices. */
  w.open = async (device, sessionId, { nChunks = 0, journal = null, local = w.local, remotes = { primary: w.primary, secondary: w.secondary }, resume = null, hook = null } = {}) => {
    const ids = { owner: 'own-vw', encounter: `enc-${sessionId}`, session: sessionId }, handle = PreservationSession.handleFor(SALT, ids), signer = resume?.signer ?? new ManifestSigner(), dek = resume?.dek ?? newSessionKey();
    const replicator = new Replicator({ handle, local, remotes, signer, clock, rng: rng.fork(`rep/${sessionId}/${w.sessions.length}`), journal, hook, backoff: { baseMs: 200, capMs: 5000, jitter: 0.2 } });
    const keyring = buildKeyringCustody({ dek, handle, custodians: w.custodianList(), owner: owner.publicRecipient });
    const session = await PreservationSession.open({ ids, handleSalt: SALT, keyring, replicator, signer, dek });
    const s = { device, ids, handle, signer, dek, replicator, session, plain: new Map() }; w.sessions.push(s); return s;
  };
  w.add = async (s, seq, size = 64) => { const pt = new Rng(`${s.ids.session}/${seq}`).bytes(size); s.plain.set(seq, pt); return s.session.addChunk(seq, pt); };
  w.fill = async (s, n) => { for (let i = 0; i < n; i++) await w.add(s, i); await s.session.seal(n); return s.replicator.drain(); };
  w.ownerUnwrap = (n = ownerK) => ownerRecipientFromVss('owner-recovery', owner.shares.slice(0, n), owner.commitments);
  w.digestAll = () => ({ a: s3.fake.rawBytes().map(sha256), b: st.fake.rawBytes().map(sha256) });
  return w;
}
