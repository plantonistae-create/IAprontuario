// Simulation world: fake clock, seeded RNG, local vault + two independent faulty remotes, three custody recipients, restartable replicator.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeClock, Rng, sha256, pad } from '../util.mjs';
import { MemoryProvider, FaultyProvider } from '../providers.mjs';
import { newSessionKey, KmsLikeRecipient, createOwnerRecovery, ownerRecipientFromShares } from '../envelope.mjs';
import { ManifestSigner, readManifest, verifyManifest, manifestKey } from '../manifest.mjs';
import { Replicator, chunkKey } from '../replicator.mjs';
import { PreservationSession } from '../session.mjs';
import { recoverSession } from '../recovery.mjs';

export const HANDLE_SALT = 'sim-handle-salt-0123456789';
export const plaintextFor = (seed, sessionNo, seq, size = 48) => new Rng(`${seed}/pt/${sessionNo}/${seq}`).bytes(size);

export async function createWorld({ seed = 'seed', faultsA = {}, faultsB = {}, dir = null } = {}) {
  const rng = new Rng(seed), clock = new FakeClock(), root = dir ?? mkdtempSync(join(tmpdir(), 'nexa-sim-'));
  const raw = { local: new MemoryProvider('local'), a: new MemoryProvider('remote-a'), b: new MemoryProvider('remote-b') };
  const A = new FaultyProvider(raw.a, { clock, rng: rng.fork('A'), ...faultsA }), B = new FaultyProvider(raw.b, { clock, rng: rng.fork('B'), ...faultsB });
  const kmsA = new KmsLikeRecipient({ id: 'kms-a', provider: 'cloud-a' }), kmsB = new KmsLikeRecipient({ id: 'kms-b', provider: 'cloud-b' });
  const owner = createOwnerRecovery({ id: 'owner-recovery', k: 2, n: 3 });
  const w = { seed, rng, clock, root, raw, A, B, kmsA, kmsB, owner, prefixOk: {}, violations: [], confirmEvents: [], sessions: [], hookFn: null, crashed: 0 };
  w.recipients = [kmsA, kmsB, owner.publicRecipient];
  w.ownerUnwrap = (shares = owner.shares.slice(0, 2)) => ownerRecipientFromShares('owner-recovery', shares);
  /** Open a session (own journal, signer, ids). Returns a handle object that can be crashed/restarted. */
  w.createSession = (no, { nChunks = 0 } = {}) => {
    const ids = { owner: 'own-sim', encounter: `enc-${no}`, session: `ses-${no}` }, signer = new ManifestSigner(), journalPath = join(root, `journal-${no}.jsonl`);
    const handle = PreservationSession.handleFor(HANDLE_SALT, ids);
    const s = { no, ids, signer, journalPath, handle, plain: new Map(), nChunks, dek: newSessionKey() };
    s.makeReplicator = () => new Replicator({ handle, local: raw.local, remotes: { primary: A, secondary: B }, signer, clock, rng: rng.fork(`rep${no}/${w.crashed}`), journalPath, hook: (n) => w.hookFn?.(n), onConfirm: (ev) => onConfirm(s, ev), backoff: { baseMs: 500, capMs: 30_000, jitter: 0.25 } });
    w.sessions.push(s); w.reopen(s); return s;
  };
  w.openSession = async (no, o) => w.createSession(no, o).ready();
  /** Simulated process crash + restart: new Replicator over the same journal/providers; session resumes with its DEK from the "vault". */
  w.reopen = (s) => { s.replicator = s.makeReplicator(); s.ready = async () => { s.session = await PreservationSession.open({ ids: s.ids, handleSalt: HANDLE_SALT, recipients: w.recipients, replicator: s.replicator, signer: s.signer, dek: s.dek }); return s; }; };
  w.restart = async (s) => { w.crashed++; w.reopen(s); return s.ready(); };
  w.add = async (s, seq) => { const pt = plaintextFor(seed, s.no, seq); s.plain.set(seq, pt); return s.session.addChunk(seq, pt); };
  // independent invariant check at confirmation time, reading RAW stores (no fault wrappers, no replicator state)
  async function onConfirm(s, ev) {
    const c = s.replicator.chunks.get(ev.seq), lk = chunkKey(s.handle, ev.seq), probs = [];
    if (!ev.localVerified) probs.push('local-flag');
    const firstTime = !w.confirmEvents.some((e) => e.session === s.no && e.seq === ev.seq); // local must be intact when a chunk is FIRST reported preserved; later upgrades to redundant may be repaired from a verified remote
    const lb = await raw.local.get(lk); if (firstTime && (!lb || sha256(lb) !== c.digest)) probs.push('local-missing-at-confirm');
    const remoteRaw = { primary: raw.a, secondary: raw.b };
    if (!ev.remotes.length) probs.push('no-remote');
    for (const R of ev.remotes) {
      const rb = await remoteRaw[R].get(lk); if (!rb || sha256(rb) !== c.digest) probs.push(`${R}-chunk-bad`);
      if (c.mindex < 200 || w.confirmEvents.length % 100 === 0) { // full signature-chain verification (sampled for very long sessions to keep the sim fast)
        const v = verifyManifest(await readManifest(remoteRaw[R], s.handle), { handle: s.handle, pinnedFingerprint: s.signer.fingerprint });
        if (!v.chunks.has(ev.seq) || v.chunks.get(ev.seq).digest !== c.digest) probs.push(`${R}-manifest-missing`);
      } else { // cheap check: contiguous prefix 0..mindex present on the raw remote and the record naming this chunk carries the right digest
        const pk = `${s.no}/${R}`, have = (w.prefixOk[pk] ??= 0);
        let n = have; while (n <= c.mindex && remoteRaw[R]._raw.has(manifestKey(s.handle, n))) n++;
        w.prefixOk[pk] = n; const rec = n > c.mindex ? JSON.parse(remoteRaw[R]._raw.get(manifestKey(s.handle, c.mindex)).toString()) : null;
        if (!rec || rec.type !== 'chunk' || rec.body.seq !== ev.seq || rec.body.digest !== c.digest) probs.push(`${R}-manifest-missing`);
      }
    }
    w.confirmEvents.push({ session: s.no, ...ev }); if (probs.length) w.violations.push({ session: s.no, seq: ev.seq, probs });
  }
  /** Recover from RAW remote stores only (no local, no replicator state, no fault wrappers) given a key recipient. */
  w.recoverRemoteOnly = (s, { recipients = [w.ownerUnwrap()], providers = { a: raw.a, b: raw.b }, pinned = true } = {}) =>
    recoverSession({ providers, handle: s.handle, recipients, pinnedFingerprint: pinned ? s.signer.fingerprint : null });
  w.recoverSessionWith = async (s, recipients) => (await w.recoverRemoteOnly(s, { recipients })).report;
  return w;
}
export { pad };
