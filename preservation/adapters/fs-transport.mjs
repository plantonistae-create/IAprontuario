// Plain-filesystem secondary: a root-confined fs-like transport (node:fs only; no network) and the adapter on top of it.
// Semantics differ from both object stores: write-once via temp file + fsync + link() (atomic no-clobber), files made read-only (0o444) after
// write, directories fsynced, overwrite = replace via rename. Confinement: every path is resolved and must stay inside root (symlink escapes refused).
import { mkdirSync, openSync, writeSync, fsyncSync, closeSync, linkSync, unlinkSync, renameSync, readFileSync, readdirSync, statSync, chmodSync, lstatSync, realpathSync, existsSync } from 'node:fs';
import { join, dirname, resolve, sep } from 'node:path';
import { PresError, sha256 } from '../util.mjs';
import { checkKey, assertDeleteGuard } from '../providers.mjs';
import { AdapterGate } from './common.mjs';

export function createFsTransport(rootDir) {
  mkdirSync(rootDir, { recursive: true }); const root = realpathSync(rootDir); let n = 0;
  const abs = (key) => { const p = resolve(root, key); if (p !== root && !p.startsWith(root + sep)) throw new PresError('PATH_ESCAPE', key); return p; };
  const guardLinks = (p) => { let cur = p; while (cur !== root && cur.startsWith(root)) { if (existsSync(cur) && lstatSync(cur).isSymbolicLink()) throw new PresError('PATH_ESCAPE', 'symlink'); cur = dirname(cur); } };
  const fsyncDir = (d) => { try { const fd = openSync(d, 'r'); try { fsyncSync(fd); } finally { closeSync(fd); } } catch { /* some platforms refuse dir fsync */ } };
  return {
    kind: 'fs', root,
    exists: (key) => { const p = abs(key); guardLinks(p); return existsSync(p); },
    read: (key) => { const p = abs(key); guardLinks(p); return existsSync(p) ? readFileSync(p) : null; },
    /** Atomic no-clobber create. Returns false if the key already exists. */
    createExclusive: (key, bytes) => {
      const p = abs(key); guardLinks(dirname(p)); mkdirSync(dirname(p), { recursive: true }); const tmp = `${p}.tmp-${process.pid}-${++n}`;
      const fd = openSync(tmp, 'wx', 0o600); try { writeSync(fd, bytes); fsyncSync(fd); } finally { closeSync(fd); }
      try { linkSync(tmp, p); } catch (e) { unlinkSync(tmp); if (e.code === 'EEXIST') return false; throw e; }
      unlinkSync(tmp); chmodSync(p, 0o444); fsyncDir(dirname(p)); return true;
    },
    replace: (key, bytes) => {
      const p = abs(key); guardLinks(dirname(p)); mkdirSync(dirname(p), { recursive: true }); const tmp = `${p}.tmp-${process.pid}-${++n}`;
      const fd = openSync(tmp, 'wx', 0o600); try { writeSync(fd, bytes); fsyncSync(fd); } finally { closeSync(fd); }
      chmodSync(tmp, 0o444); renameSync(tmp, p); fsyncDir(dirname(p));
    },
    remove: (key) => { const p = abs(key); guardLinks(p); if (!existsSync(p)) return false; unlinkSync(p); fsyncDir(dirname(p)); return true; },
    listAll: () => { const out = []; const walk = (rel) => { const d = join(root, rel); if (!existsSync(d)) return; for (const e of readdirSync(d)) { const r = rel ? `${rel}/${e}` : e; if (lstatSync(join(root, r)).isSymbolicLink()) continue; if (statSync(join(root, r)).isDirectory()) walk(r); else if (!e.includes('.tmp-')) out.push(r); } }; walk(''); return out.sort(); },
  };
}

export class PlainFsProvider {
  constructor(config, transport) {
    this.gate = new AdapterGate(config, transport, ['exists', 'read', 'createExclusive', 'replace', 'remove', 'listAll']);
    this.name = config.name ?? 'plain-fs'; this.capabilities = Object.freeze({ versioning: false, objectLock: false, putIfAbsent: true, nativeChecksum: false });
  }
  async put(key, bytes, { overwrite = false } = {}) {
    checkKey(key); const t = this.gate.open(); if (!(bytes instanceof Uint8Array)) throw new PresError('BAD_BYTES'); const b = Buffer.from(bytes), digest = sha256(b);
    if (t.createExclusive(key, b)) return { key, size: b.length, sha256: digest, existed: false };
    const cur = t.read(key); if (cur && cur.equals(b)) return { key, size: b.length, sha256: digest, existed: true };
    if (!overwrite) throw new PresError('EXISTS_DIFFERENT', key); t.replace(key, b); return { key, size: b.length, sha256: digest, existed: true };
  }
  async get(key) { checkKey(key); return this.gate.open().read(key); }
  async head(key) { const v = await this.get(key); return v ? { size: v.length, sha256: sha256(v) } : null; }
  async list(prefix = '') { return this.gate.open().listAll().filter((k) => k.startsWith(prefix)); }
  async delete(key, guard) { assertDeleteGuard(guard); checkKey(key); return this.gate.open().remove(key); }
  disable() { this.gate.disable(); }
}
