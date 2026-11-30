// Recovery on a "new device": needs ONLY provider handles (+ manifest on them) and >=1 unwrap-capable key recipient. No local profile.
// Output: a report listing verified / missing / corrupt chunks precisely, plus the recovered plaintexts (kept out of the report).
import { PresError, sha256 } from './util.mjs';
import { readManifest, verifyManifest, detectFork, discoverHandles } from './manifest.mjs';
import { unwrapKeyring, openCtx, openChunk } from './envelope.mjs';
import { chunkKey } from './replicator.mjs';

/**
 * @param {{providers:Record<string,object>, handle:string, recipients:object[], pinnedFingerprint?:string|null, anchor?:{index:number,hash:string}|null}} o
 * @returns {Promise<{report:object, data:Map<number,Buffer>, ctx:object|null}>}
 */
export async function recoverSession({ providers, handle, recipients, pinnedFingerprint = null, anchor = null }) {
  const names = Object.keys(providers), report = { handle, providers: {}, manifest: { status: 'none' }, key: { status: 'none' }, chunks: [], verified: [], missing: [], corrupt: [], undecryptable: [], recovered_unmanifested: [], expected: null, sealed: false, complete: false, warnings: [], rights: 'none (assistential preservation only)' };
  const data = new Map(); let ctx = null;

  // 1. manifest from every reachable provider
  const chains = {};
  for (const n of names) {
    try {
      const recs = await readManifest(providers[n], handle);
      const v = verifyManifest(recs, { handle, pinnedFingerprint, anchor });
      chains[n] = v; report.providers[n] = { reachable: true, manifest_records: recs.length, manifest_valid_prefix: v.prefix.length, manifest_errors: v.errors.map((e) => e.code) };
    } catch (e) { report.providers[n] = { reachable: false, error: e.code ?? 'ERROR' }; }
  }
  const usable = Object.entries(chains).filter(([, v]) => v.prefix.length > 0);
  if (!usable.length) { report.manifest = { status: 'NO_VALID_MANIFEST' }; return { report, data, ctx }; }
  for (let i = 0; i < usable.length; i++) for (let j = i + 1; j < usable.length; j++) {
    const f = detectFork(usable[i][1].prefix, usable[j][1].prefix);
    if (f.forked) { report.manifest = { status: 'FORKED', at: f.at, between: [usable[i][0], usable[j][0]] }; return { report, data, ctx }; }
  }
  usable.sort((a, b) => b[1].prefix.length - a[1].prefix.length);
  const [bestName, best] = usable[0];
  if (!best.init) { report.manifest = { status: 'NO_INIT' }; return { report, data, ctx }; }
  report.manifest = { status: best.ok ? 'OK' : 'PARTIAL', source: bestName, records: best.prefix.length, errors: best.errors, signer_pinned: !!pinnedFingerprint };
  if (!pinnedFingerprint) report.warnings.push('SIGNER_NOT_PINNED: init record trusted on first use');
  for (const [n, v] of usable) if (v.prefix.length < best.prefix.length) report.providers[n].behind_by = best.prefix.length - v.prefix.length;
  report.sealed = best.sealed; report.expected = best.expected;

  // 2. key
  let dek = null;
  try { const r = unwrapKeyring([...(best.keyrings ?? [best.init.keyring])].reverse().flat(), handle, recipients, { revoked: best.revoked }); dek = r.dek; report.key = { status: 'OK', recipient: r.recipient_id }; ctx = openCtx(dek, handle, best.init.ctx_enc); }
  catch (e) { report.key = { status: 'UNRECOVERABLE', reasons: e.reasons ?? { error: e.code } }; dek = null; }

  // 3. chunks: every provider checked, first verified copy wins
  const seqs = new Set(best.chunks.keys());
  const orphans = new Map();
  for (const n of names) if (report.providers[n].reachable) {
    try { for (const k of await providers[n].list(`c/${handle}/`)) { const s = Number(k.split('/')[2]); if (!seqs.has(s)) orphans.set(s, [...(orphans.get(s) ?? []), n]); } } catch { /* provider went away */ }
  }
  for (const seq of [...seqs].sort((a, b) => a - b)) {
    const m = best.chunks.get(seq), copies = {}; let good = null;
    for (const n of names) {
      if (!report.providers[n].reachable) { copies[n] = 'unreachable'; continue; }
      try {
        const obj = await providers[n].get(chunkKey(handle, seq));
        if (!obj) { copies[n] = 'missing'; continue; }
        if (sha256(obj) !== m.digest) { copies[n] = 'corrupt'; continue; }
        copies[n] = 'ok'; good ??= obj;
      } catch (e) { copies[n] = e.code === 'PROVIDER_UNAVAILABLE' ? 'unreachable' : 'error'; }
    }
    let status;
    if (!good) status = Object.values(copies).every((v) => v === 'missing' || v === 'unreachable') && !Object.values(copies).includes('corrupt') ? 'missing' : 'corrupt';
    else if (!dek) status = 'present_encrypted_no_key';
    else { try { data.set(seq, openChunk(dek, ctx, seq, good)); status = 'verified'; } catch { status = 'undecryptable'; } }
    report.chunks.push({ seq, status, copies });
    if (status === 'verified') report.verified.push(seq); else if (status === 'missing') report.missing.push(seq); else if (status === 'corrupt') report.corrupt.push(seq); else if (status === 'undecryptable') report.undecryptable.push(seq);
  }
  // 4. sealed but manifest lacks chunks (truncated tail): list them; try authenticated orphans (GCM+AAD proves they are genuine)
  if (best.sealed) for (let s = 0; s < best.expected; s++) if (!seqs.has(s) && !report.missing.includes(s)) report.missing.push(s);
  for (const [seq, where] of orphans) {
    if (!dek) { report.warnings.push(`ORPHAN_CHUNK_${seq}_NO_KEY`); continue; }
    for (const n of where) { try { const obj = await providers[n].get(chunkKey(handle, seq)); data.set(seq, openChunk(dek, ctx, seq, obj)); report.recovered_unmanifested.push(seq); report.missing = report.missing.filter((x) => x !== seq); break; } catch { /* next */ } }
  }
  report.missing.sort((a, b) => a - b); report.recovered_unmanifested.sort((a, b) => a - b);
  report.complete = !!dek && best.ok && best.sealed && report.verified.length === best.expected && !report.missing.length && !report.corrupt.length && !report.undecryptable.length;
  return { report, data, ctx };
}

/** Find sessions on a fresh device with no local profile: opaque handles listed straight from the providers. */
export async function discoverSessions(providers) {
  const all = new Set();
  for (const p of Object.values(providers)) { try { for (const h of await discoverHandles(p)) all.add(h); } catch { /* provider down */ } }
  return [...all].sort();
}
export { PresError };
