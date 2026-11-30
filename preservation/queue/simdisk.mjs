// SimDisk: deterministic fsync-emulating in-memory disk for crash-safety tests. Each file has a VOLATILE content (what the process sees) and a DURABLE content
// (what survives power loss). write/append only change the volatile side; fsync(path) copies it to durable; fsyncDir() makes names (creation, rename, unlink) durable.
// crash(): resolves volatile state the pessimistic-but-realistic way: unsynced appends survive as a RANDOM PREFIX (torn write), unsynced rewrites may leave the old
// content, an empty file or a torn new one, unsynced creations may vanish, unsynced renames may be undone. crashAt(n) makes the n-th mutating op throw CrashError BEFORE applying it.
// This models the failure classes; it is NOT a model of any specific filesystem (ext4/APFS/NTFS differ) and says nothing about disks that lie about fsync.
import { CrashError, PresError } from '../util.mjs';

export class SimDisk {
  constructor({ rng }) { this.rng = rng; this.files = new Map(); this.durNames = new Set(); this.pending = []; this.ops = 0; this.crashAtOp = null; this.log = []; }
  crashAt(n) { this.crashAtOp = n; }
  #tick(name) { this.ops++; this.log.push(name); if (this.crashAtOp !== null && this.ops === this.crashAtOp) { this.crashAtOp = null; throw new CrashError(`disk:${name}#${this.ops}`); } }
  #f(p) { let f = this.files.get(p); if (!f) { f = { vol: Buffer.alloc(0), dur: null }; this.files.set(p, f); } return f; }
  exists(p) { return this.files.has(p); }
  readFile(p) { const f = this.files.get(p); if (!f) throw new PresError('ENOENT', p); return Buffer.from(f.vol); }
  appendFile(p, bytes) { this.#tick(`append:${p}`); const f = this.#f(p); f.vol = Buffer.concat([f.vol, Buffer.from(bytes)]); }
  writeFile(p, bytes) { this.#tick(`write:${p}`); const f = this.#f(p); f.vol = Buffer.from(bytes); f.rewritten = true; }
  fsync(p) { this.#tick(`fsync:${p}`); const f = this.files.get(p); if (!f) throw new PresError('ENOENT', p); f.dur = Buffer.from(f.vol); f.rewritten = false; }
  rename(a, b) { this.#tick(`rename:${a}>${b}`); const f = this.files.get(a); if (!f) throw new PresError('ENOENT', a); this.pending.push({ from: a, to: b, fEntry: f, replaced: this.files.get(b) ?? null }); this.files.delete(a); this.files.set(b, f); }
  unlink(p) { this.#tick(`unlink:${p}`); const f = this.files.get(p); if (f) this.pending.push({ from: p, to: null, fEntry: f, replaced: null }); this.files.delete(p); }
  fsyncDir() { this.#tick('fsyncdir'); this.pending = []; this.durNames = new Set(this.files.keys()); }
  /** Resolve a power loss. Deterministic given the seeded rng. */
  crash() {
    for (const m of [...this.pending].reverse()) if (this.rng.chance(0.5)) { // undo a not-yet-durable name change
      if (m.to !== null) { this.files.delete(m.to); if (m.replaced) this.files.set(m.to, m.replaced); }
      this.files.set(m.from, m.fEntry);
    }
    this.pending = [];
    for (const [p, f] of [...this.files]) {
      const neverDurable = f.dur === null && !this.durNames.has(p);
      if (neverDurable && this.rng.chance(0.5)) { this.files.delete(p); continue; }
      const dur = f.dur ?? Buffer.alloc(0), vol = f.vol;
      if (vol.length >= dur.length && vol.subarray(0, dur.length).equals(dur) && !f.rewritten) { f.vol = Buffer.concat([dur, vol.subarray(dur.length, dur.length + this.rng.int(0, vol.length - dur.length))]); } // torn append tail
      else { const pick = this.rng.int(0, 2); f.vol = pick === 0 ? Buffer.from(dur) : pick === 1 ? Buffer.alloc(0) : Buffer.from(vol.subarray(0, this.rng.int(0, vol.length))); }
      f.dur = Buffer.from(f.vol); f.rewritten = false;
    }
    this.durNames = new Set(this.files.keys());
  }
  /** Flip one bit in the DURABLE+volatile content (silent media corruption, for mid-file corruption tests). */
  corrupt(p, offset) { const f = this.files.get(p); f.vol[offset] ^= 1; if (f.dur) f.dur[offset] ^= 1; }
}
