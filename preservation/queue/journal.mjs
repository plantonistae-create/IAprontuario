// FramedJournal: append-only, checksummed, crash-safe line journal over an injected disk (SimDisk in tests; any object with the same 7 methods).
// Frame = `<byteLength>:<sha256 first 12 hex>:<payload>\n` (payload has no newline). Rules:
//  * append: write frame then fsync (mode 'always', default); mode 'batch' fsyncs on flush(); mode 'never' only for tests that prove why it is unsafe.
//  * readAll: valid frames in order. An invalid/incomplete frame at the TAIL is a torn write: the file is truncated back to the last good frame (rewrite + fsync + fsyncDir).
//    An invalid frame FOLLOWED by a valid frame is mid-file corruption: throws JOURNAL_CORRUPT_MIDDLE (never silently skipped); `salvage:true` returns the valid frames and moves the file aside.
//  * compact(lines): snapshot to <path>.compact, fsync, atomic rename over <path>, fsyncDir. A leftover .compact after a crash is discarded (the old journal is still whole).
import { PresError, sha256 } from '../util.mjs';

const frame = (payload) => { const b = Buffer.from(payload); return Buffer.concat([Buffer.from(`${b.length}:${sha256(b).slice(0, 12)}:`), b, Buffer.from('\n')]); };
function parse(buf) {
  const lines = []; let off = 0, goodEnd = 0, bad = false, validAfterBad = false;
  while (off < buf.length) {
    const m = /^(\d{1,9}):([0-9a-f]{12}):/.exec(buf.subarray(off, off + 40).toString('latin1')); let ok = false, next = off;
    if (m) { const hdr = m[0].length, len = +m[1], end = off + hdr + len; if (end < buf.length && buf[end] === 0x0a) { const payload = buf.subarray(off + hdr, end); if (sha256(payload).slice(0, 12) === m[2]) { ok = true; if (bad) validAfterBad = true; else { lines.push(payload.toString()); goodEnd = end + 1; } next = end + 1; } } }
    if (!ok) { bad = true; const nl = buf.indexOf(0x0a, off + 1); if (nl < 0) break; next = nl + 1; }
    off = next;
  }
  return { lines, goodEnd, bad, validAfterBad };
}

export class FramedJournal {
  constructor({ disk, path, mode = 'always' }) { Object.assign(this, { disk, path, mode }); this.tornRepaired = 0; this.cleaned = false; this.dirty = false; this.#init(); }
  #init() {
    if (this.disk.exists(`${this.path}.compact`)) { this.disk.unlink(`${this.path}.compact`); this.disk.fsyncDir(); } // crash during compaction: old journal is authoritative
    if (!this.disk.exists(this.path)) { this.disk.writeFile(this.path, Buffer.alloc(0)); this.disk.fsync(this.path); this.disk.fsyncDir(); }
  }
  append(payload) {
    if (/\n/.test(payload)) throw new PresError('JOURNAL_PAYLOAD_NEWLINE');
    this.disk.appendFile(this.path, frame(payload)); if (this.mode === 'always') this.disk.fsync(this.path); else this.dirty = true;
  }
  flush() { if (this.dirty) { this.disk.fsync(this.path); this.dirty = false; } }
  readAll({ salvage = false } = {}) {
    const buf = this.disk.readFile(this.path), r = parse(buf);
    if (r.bad && r.validAfterBad) {
      if (!salvage) throw new PresError('JOURNAL_CORRUPT_MIDDLE', `valid frames exist after a damaged one in ${this.path}`);
      this.disk.writeFile(`${this.path}.corrupt`, buf); this.disk.fsync(`${this.path}.corrupt`); this.#rewrite(r.lines); return r.lines;
    }
    if (r.bad || r.goodEnd !== buf.length) { this.tornRepaired++; this.#rewrite(r.lines); }
    return r.lines;
  }
  #rewrite(lines) { const tmp = `${this.path}.compact`; this.disk.writeFile(tmp, Buffer.concat(lines.map(frame))); this.disk.fsync(tmp); this.disk.rename(tmp, this.path); this.disk.fsyncDir(); }
  compact(lines) { this.#rewrite(lines); }
  sizeBytes() { return this.disk.readFile(this.path).length; }
}
