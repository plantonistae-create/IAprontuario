// Server-side-minded sentinel + restore-from-versions. The sentinel runs with a READ-ONLY credential plus ONE extra permission (freeze): it cannot write or delete.
// It sweeps a provider, compares it with what the VERIFIED manifest says must exist (digests), and for versioned stores counts delete markers / extra versions
// since the previous sweep. Over threshold => calls the injected freeze() (bucket-policy emergency brake in a real deployment) and audits.
import { PresError, sha256 } from '../util.mjs';
import { readManifest, verifyManifest, manifestKey, encodeRecord, GENESIS } from '../manifest.mjs';
import { chunkKey } from '../replicator.mjs';

export class Sentinel {
  #prev = null;
  constructor({ provider, clock, audit = null, freeze, thresholds = {} }) { Object.assign(this, { provider, clock, audit, freezeFn: freeze }); this.t = { maxMissing: 3, maxMismatch: 2, maxDeleteMarkers: 5, maxNewVersions: 5, ...thresholds }; this.frozen = false; this.history = []; }
  /** expected: Map<objectKey, sha256> from a verified manifest. */
  async sweep({ handle, expected }) {
    const r = { missing: [], mismatch: [], delete_markers: 0, new_versions: 0, reasons: [] };
    for (const [key, sha] of expected) { const h = await this.provider.head(key); if (!h) r.missing.push(key); else if (h.sha256 !== sha) r.mismatch.push(key); }
    if (this.provider.listVersions) {
      const vs = await this.provider.listVersions(`c/${handle}/`).then(async (a) => [...a, ...(await this.provider.listVersions(`m/${handle}/`))]);
      const snap = new Map(); for (const v of vs) snap.set(`${v.key}@${v.versionId}`, v);
      if (this.#prev) for (const [id, v] of snap) if (!this.#prev.has(id)) { if (v.isDeleteMarker) r.delete_markers++; else if (vs.filter((x) => x.key === v.key && !x.isDeleteMarker).length > 1) r.new_versions++; }
      const vanished = this.#prev ? [...this.#prev.keys()].filter((id) => !snap.has(id)).length : 0; if (vanished) r.reasons.push('versions_vanished');
      this.#prev = snap;
    }
    if (r.missing.length > this.t.maxMissing) r.reasons.push('mass_missing'); if (r.mismatch.length > this.t.maxMismatch) r.reasons.push('mass_overwrite');
    if (r.delete_markers > this.t.maxDeleteMarkers) r.reasons.push('mass_delete_markers'); if (r.new_versions > this.t.maxNewVersions) r.reasons.push('mass_new_versions');
    if (r.reasons.length && !this.frozen) { this.frozen = true; this.audit?.append({ actor: 'sentinel', action: 'freeze', meta: { reason_code: r.reasons[0] } }); await this.freezeFn(r.reasons); }
    this.history.push({ t: this.clock.now(), ...r }); return r;
  }
}

/** Digests that must exist, from a verified manifest: chunk objects plus every manifest record object. */
export const expectedFromManifest = (handle, v, records) => { const m = new Map(); for (const [seq, c] of v.chunks) m.set(chunkKey(handle, seq), c.digest); for (const r of records) m.set(manifestKey(handle, r.index), sha256(encodeRecord(r))); return m; };

/**
 * Restore from versions on a versioned provider (needs listVersions/getVersion/restoreVersion = copy-forward, never destructive).
 * 1) manifest: for index 0.. choose, among current + older versions of m/<h>/<i>, the newest candidate that extends the verified chain (hash, prev, signature, handle);
 *    stop at the first index with no valid candidate; when an anchor is given the result must reach it.
 * 2) chunks: for every chunk named by the repaired manifest, restore a version whose digest matches.
 */
export async function restoreFromVersions({ provider, handle, anchor = null, pinnedFingerprint = null }) {
  const out = { manifest_restored: [], chunks_restored: [], chunks_unrecoverable: [], head: null, anchor_reached: anchor ? false : null };
  const chosen = [], versions = await provider.listVersions(`m/${handle}/`);
  for (let i = 0; ; i++) {
    const key = manifestKey(handle, i), cands = versions.filter((v) => v.key === key && !v.isDeleteMarker).reverse(); // newest first
    let pick = null;
    for (const c of cands) {
      const bytes = await provider.getVersion(key, c.versionId); let rec; try { rec = JSON.parse(bytes.toString()); } catch { continue; }
      if (verifyManifest([...chosen, rec], { handle, pinnedFingerprint }).ok) { pick = { rec, bytes, c }; break; }
    }
    if (!pick) break; chosen.push(pick.rec);
    const cur = await provider.get(key); if (!cur || !cur.equals(pick.bytes)) { await provider.restoreVersion(key, pick.c.versionId); out.manifest_restored.push(i); }
  }
  if (!chosen.length) throw new PresError('NO_RESTORABLE_MANIFEST');
  const v = verifyManifest(chosen, { handle, pinnedFingerprint }); out.head = { index: chosen.length - 1, hash: chosen[chosen.length - 1].hash };
  if (anchor) out.anchor_reached = out.head.index >= anchor.index && chosen[anchor.index]?.hash === anchor.hash;
  for (const [seq, c] of v.chunks) {
    const key = chunkKey(handle, seq), h = await provider.head(key); if (h && h.sha256 === c.digest) continue;
    let done = false; for (const ver of (await provider.listVersions(key)).filter((x) => x.key === key && !x.isDeleteMarker).reverse()) if (ver.sha256 === c.digest) { await provider.restoreVersion(key, ver.versionId); out.chunks_restored.push(seq); done = true; break; }
    if (!done) out.chunks_unrecoverable.push(seq);
  }
  return out;
}
export { GENESIS };
