/* NEXA Radar Studio Sync 1.0 — persistência durável e sincronização entre dispositivos, isolada por médico.
 * Contrato de armazenamento remoto (adapter): pull() -> {rev, state, digest}|null ; push(expectedRev, state, digest) -> {ok:true, rev} | {ok:false, conflict:true, rev}
 * O servidor (proposta Supabase em supabase/proposals/RS11) aplica RLS por médico, exige administrador, bloqueia chaves de dados de paciente,
 * faz compare-and-swap por revisão e guarda histórico imutável. NADA aqui é aplicado em ambiente hospedado.
 * Exportação/importação: apenas configuração clínica (versões, decisões); nunca prontuário, transcrição, nome ou identificador de paciente.
 */
(function (root, factory) { var api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.NexaRadarStudioSync = api; })(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  var BUNDLE = 'nexa-radar-studio-bundle-1', KEY = function (o) { return 'nexa.radarstudio.v1:' + o; }, META = function (o) { return 'nexa.radarstudio.sync.v1:' + o; }, BAK = function (o) { return 'nexa.radarstudio.backup.v1:' + o; };
  var PATIENT_KEYS = /(^|_)(patient|paciente|transcri\w*|audio|cpf|rg|nome|full_?name|email|phone|telefone|prontuario|hda|mrn|dob|birth|nascimento|endereco|address)(_|$)/i;
  function clone(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }
  function core() { var c = root.NexaRadarStudio || null; if (!c && typeof require === 'function') c = require('./nexa-radar-studio-core.js'); return c; }
  function scanPatientKeys(o, path, out) { out = out || []; path = path || '$'; if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { if (PATIENT_KEYS.test(k)) out.push(path + '.' + k); scanPatientKeys(o[k], path + '.' + k, out); }); return out; }

  function create(o) {
    var C = o.core || core(), storage = o.storage, owner = o.owner, seed = o.seed, remote = o.remote, now = o.now || function () { return new Date().toISOString(); };
    if (!owner) throw new Error('OWNER_REQUIRED');
    var rd = function (k) { try { var r = storage.getItem(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } }, wr = function (k, v) { storage.setItem(k, JSON.stringify(v)); };
    var meta = function () { return rd(META(owner)) || { rev: 0, digest: null, synced_at: null }; };
    var localState = function () { return rd(KEY(owner)); };
    var digestOf = function (S) { return C.digest(S || { empty: true }); };
    function backup(reason) { var S = localState(); if (!S) return null; var b = rd(BAK(owner)) || []; b.push({ at: now(), reason: reason, digest: digestOf(S), state: S }); wr(BAK(owner), b.slice(-5)); return b[b.length - 1].digest; }
    function verifyChain(S) { var tmp = C.memStorage(); tmp.setItem(KEY(S.owner), JSON.stringify(S)); try { return C.createStore({ seed: seed, owner: S.owner, isAdmin: false, storage: tmp }).verifyAudit(); } catch (e) { return { ok: false, error: String(e && e.message || e) }; } }
    function diffVersions(a, b) { var da = {}, db = {}; (a.versions || []).forEach(function (v) { da[C.digest(strip(v))] = v.version; }); (b.versions || []).forEach(function (v) { db[C.digest(strip(v))] = v.version; });
      return { only_local: Object.keys(da).filter(function (d) { return !db[d]; }).map(function (d) { return da[d]; }), only_remote: Object.keys(db).filter(function (d) { return !da[d]; }).map(function (d) { return db[d]; }), active_local: a.active || null, active_remote: b.active || null }; }
    function strip(v) { var c = clone(v); delete c.changes; delete c.tests; delete c.approvals; delete c.state; delete c.version; delete c.parent; delete c.high_risk_validation; return c; }
    // perda de conexão nunca derruba o Studio: a configuração local segue valendo e o envio fica pendente (dirty)
    function guarded(p) { return p.catch(function (e) { var m = String(e && e.message || e); if (/NETWORK|OFFLINE|Failed to fetch|timeout/i.test(m)) return { ok: false, offline: true, pending_local_changes: api.status().dirty }; throw e; }); }
    var api = {
      status: function () { var S = localState(), m = meta(); return { owner: owner, last_synced_rev: m.rev, dirty: !!S && digestOf(S) !== m.digest, local_digest: S ? digestOf(S) : null }; },
      backup: backup,
      backups: function () { return (rd(BAK(owner)) || []).map(function (b) { return { at: b.at, reason: b.reason, digest: b.digest, audit_ok: verifyChain(b.state).ok }; }); },
      /** recupera o backup mais recente cuja cadeia de auditoria esteja íntegra (ou o índice informado) */
      recover: function (idx) { var b = rd(BAK(owner)) || [], i = idx != null ? idx : b.length - 1; for (; i >= 0; i--) { if (verifyChain(b[i].state).ok) { backup('antes_da_recuperacao'); wr(KEY(owner), b[i].state); return { ok: true, from: b[i].at, digest: b[i].digest }; } if (idx != null) break; } return { ok: false, reason: 'NO_VALID_BACKUP' }; },
      push: function () { return guarded(Promise.resolve().then(function () { var S = localState(); if (!S) return { ok: false, reason: 'NOTHING_TO_PUSH' }; if (S.owner !== owner) return { ok: false, reason: 'OWNER_MISMATCH' };
        var bad = scanPatientKeys(S); if (bad.length) return { ok: false, reason: 'PATIENT_DATA_KEYS', keys: bad.slice(0, 5) };
        if (!verifyChain(S).ok) return { ok: false, reason: 'AUDIT_CHAIN_BROKEN' };
        var m = meta(); return remote.push(m.rev, S, digestOf(S)).then(function (r) { if (r.ok) { wr(META(owner), { rev: r.rev, digest: digestOf(S), synced_at: now() }); return { ok: true, rev: r.rev }; } return { ok: false, conflict: true, remote_rev: r.rev }; }); })); },
      pull: function () { return guarded(Promise.resolve().then(function () { return remote.pull(); }).then(function (r) { var m = meta(), S = localState();
        if (!r) return { ok: true, empty: true };
        if (S && digestOf(S) !== m.digest && r.rev !== m.rev) return { ok: false, conflict: true, remote_rev: r.rev, diff: diffVersions(S, r.state) };
        if (S && digestOf(S) !== m.digest) return { ok: true, unchanged: true, dirty: true };
        if (r.digest !== digestOf(r.state)) return { ok: false, reason: 'REMOTE_DIGEST_MISMATCH' };
        if (r.state.owner !== owner) return { ok: false, reason: 'OWNER_MISMATCH' };
        if (!verifyChain(r.state).ok) return { ok: false, reason: 'REMOTE_AUDIT_CHAIN_BROKEN' };
        backup('antes_do_pull'); wr(KEY(owner), r.state); wr(META(owner), { rev: r.rev, digest: digestOf(r.state), synced_at: now() }); return { ok: true, rev: r.rev }; })); },
      /** vista de conflito: local x remoto, sem alterar nada */
      conflict: function () { return Promise.resolve().then(function () { return remote.pull(); }).then(function (r) { var S = localState(); return r ? { remote_rev: r.rev, diff: diffVersions(S || { versions: [] }, r.state), options: ['keep_remote', 'keep_local', 'merge_as_drafts'] } : null; }); },
      resolve: function (choice) { return Promise.resolve().then(function () { return remote.pull(); }).then(function (r) { var S = localState(); if (!r) return { ok: false, reason: 'NO_REMOTE' };
        if (choice === 'keep_remote') { backup('conflito_keep_remote'); wr(KEY(owner), r.state); wr(META(owner), { rev: r.rev, digest: digestOf(r.state), synced_at: now() }); return { ok: true, choice: choice, rev: r.rev }; }
        if (choice === 'keep_local') { backup('conflito_keep_local'); return remote.push(r.rev, S, digestOf(S)).then(function (p) { if (!p.ok) return { ok: false, conflict: true }; wr(META(owner), { rev: p.rev, digest: digestOf(S), synced_at: now() }); return { ok: true, choice: choice, rev: p.rev }; }); }
        if (choice === 'merge_as_drafts') { backup('conflito_merge'); var M = clone(r.state), have = {}; (M.versions || []).forEach(function (v) { have[C.digest(strip(v))] = 1; }); var added = [];
          (S.versions || []).forEach(function (v) { var d = C.digest(strip(v)); if (have[d]) return; var c = clone(v); c.version = ++M.seq; c.parent = null; c.state = 'draft'; c.tests = null; c.approvals = []; c.high_risk_validation = null; c.changes = (c.changes || []).concat([{ at: now(), by: owner, note: 'mesclado de outro dispositivo como rascunho', origin: 'sync_merge' }]); M.versions.push(c); added.push(c.version); });
          var prev = M.audit.length ? M.audit[M.audit.length - 1].hash : 'genesis', e = { n: M.audit.length + 1, at: now(), actor: owner, action: 'sync_merge', detail: { added: added, remote_rev: r.rev }, prev: prev }; e.hash = C.sha256(prev + C.canon(e)); M.audit.push(e);
          (S.decisions ? Object.keys(S.decisions) : []).forEach(function (k) { M.decisions = M.decisions || {}; if (!M.decisions[k]) M.decisions[k] = S.decisions[k]; });
          return remote.push(r.rev, M, digestOf(M)).then(function (p) { if (!p.ok) return { ok: false, conflict: true }; wr(KEY(owner), M); wr(META(owner), { rev: p.rev, digest: digestOf(M), synced_at: now() }); return { ok: true, choice: choice, added: added, rev: p.rev }; }); }
        return { ok: false, reason: 'BAD_CHOICE' }; }); },
      exportBundle: function (opts) { var S = localState(); if (!S) throw new Error('NOTHING_TO_EXPORT'); opts = opts || {}; var vs = (S.versions || []).filter(function (v) { return opts.only_active ? v.version === S.active : true; }).map(function (v) { var c = clone(v); c.owner = null; return c; });
        var b = { schema: BUNDLE, exported_at: now(), seed_digest: seed.digest || C.digest(seed.families), owner_ref: C.sha256(owner).slice(0, 12), versions: vs, active_version: S.active || null, decisions: opts.decisions === false ? {} : clone(S.decisions || {}), clinical_config_only: true };
        var bad = scanPatientKeys(b); if (bad.length) throw new Error('PATIENT_DATA_KEYS:' + bad[0]); var scrub = function (o) { if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { if (o[k] === owner) o[k] = 'proprietario'; else scrub(o[k]); }); }; scrub(b); b.checksum = C.digest(b); return b; },
      /** importa como RASCUNHOS (nunca ativa); recusa checksum divergente, seed diferente, chaves de paciente e config inválida; exige administrador */
      importBundle: function (bundle, store) { if (!bundle || bundle.schema !== BUNDLE) return { ok: false, reason: 'BAD_SCHEMA' }; var chk = bundle.checksum, c2 = clone(bundle); delete c2.checksum; if (C.digest(c2) !== chk) return { ok: false, reason: 'CHECKSUM_MISMATCH' };
        if (bundle.seed_digest !== (seed.digest || C.digest(seed.families))) return { ok: false, reason: 'SEED_MISMATCH' }; var bad = scanPatientKeys(bundle); if (bad.length) return { ok: false, reason: 'PATIENT_DATA_KEYS', keys: bad.slice(0, 5) };
        var imported = []; try { (bundle.versions || []).forEach(function (v) { imported.push(store.importDraft(v, 'importado de pacote autorizado')); }); } catch (e) { return { ok: false, reason: String(e && e.message || e), imported: imported }; }
        return { ok: true, imported: imported, activated: false }; }
    };
    return api;
  }
  function memoryRemote() { var rows = {}; return { _rows: rows, forOwner: function (owner, admin) { return { pull: function () { var r = rows[owner]; return Promise.resolve(r ? { rev: r.rev, state: JSON.parse(JSON.stringify(r.state)), digest: r.digest } : null); }, push: function (exp, state, digest) { if (!admin) return Promise.reject(new Error('ADMIN_REQUIRED')); var cur = rows[owner] ? rows[owner].rev : 0; if (exp !== cur) return Promise.resolve({ ok: false, conflict: true, rev: cur }); rows[owner] = { rev: cur + 1, state: JSON.parse(JSON.stringify(state)), digest: digest }; return Promise.resolve({ ok: true, rev: cur + 1 }); } }; } }; }
  /** Remoto de LABORATÓRIO: persiste no próprio storage do navegador (compartilhado entre abas = 'dois dispositivos'). Chave de offline simula perda de conexão. */
  function labRemote(storage, owner, admin) { var K = 'nexa.radarstudio.labremote.v1:' + owner, OFF = 'nexa.radarstudio.laboffline';
    var off = function () { if (storage.getItem(OFF) === '1') throw new Error('NETWORK_OFFLINE'); };
    var rd = function () { try { return JSON.parse(storage.getItem(K) || 'null'); } catch (e) { return null; } };
    return { pull: function () { return Promise.resolve().then(function () { off(); var r = rd(); return r ? { rev: r.rev, state: r.state, digest: r.digest } : null; }); },
      push: function (exp, state, digest) { return Promise.resolve().then(function () { off(); if (!admin) throw new Error('ADMIN_REQUIRED'); var cur = rd(), c = cur ? cur.rev : 0; if (exp !== c) return { ok: false, conflict: true, rev: c }; storage.setItem(K, JSON.stringify({ rev: c + 1, state: JSON.parse(JSON.stringify(state)), digest: digest })); return { ok: true, rev: c + 1 }; }); },
      setOffline: function (v) { if (v) storage.setItem(OFF, '1'); else storage.removeItem(OFF); }, isOffline: function () { return storage.getItem(OFF) === '1'; } }; }
  /** adapter para o cliente Supabase (RPCs da proposta RS11). Não é usado até haver migração autorizada. */
  function supabaseRemote(sb) { return { pull: function () { return sb.rpc('radar_studio_pull').then(function (r) { if (r.error) throw new Error(r.error.message); var row = Array.isArray(r.data) ? r.data[0] : r.data; return row ? { rev: Number(row.rev), state: row.state, digest: row.state_digest } : null; }); }, push: function (exp, state, digest) { return sb.rpc('radar_studio_push', { p_expected_rev: exp, p_state: state, p_digest: digest }).then(function (r) { if (r.error) throw new Error(r.error.message); var row = Array.isArray(r.data) ? r.data[0] : r.data; return row.ok ? { ok: true, rev: Number(row.rev) } : { ok: false, conflict: true, rev: Number(row.rev) }; }); } }; }
  return { BUNDLE: BUNDLE, create: create, labRemote: labRemote, memoryRemote: memoryRemote, supabaseRemote: supabaseRemote, scanPatientKeys: scanPatientKeys };
});
