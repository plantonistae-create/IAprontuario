#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { scoreTimedTranscript } from '../core/bench/timed-transcript.mjs';

const [ack, audioPath, referencePath, hypothesisPath, extra] = process.argv.slice(2);
if (ack !== '--synthetic-only' || !audioPath || !referencePath || !hypothesisPath || extra) {
  throw Error('USAGE: node scripts/nexa-s81-score-synthetic-audio.mjs --synthetic-only audio.wav reference.json hypothesis.json');
}

function localFile(path, maximum) {
  const stat = statSync(path);
  if (!stat.isFile() || stat.size < 1 || stat.size > maximum) throw Error('BENCH_FILE_INVALID');
  return readFileSync(path);
}

function waveDuration(audio) {
  if (audio.length < 44 || audio.toString('ascii', 0, 4) !== 'RIFF' ||
      audio.toString('ascii', 8, 12) !== 'WAVE' || audio.readUInt32LE(4) + 8 !== audio.length) {
    throw Error('BENCH_WAVE_REQUIRED');
  }
  let formatSeen = false, dataBytes = null;
  for (let offset = 12; offset < audio.length;) {
    if (offset + 8 > audio.length) throw Error('BENCH_WAVE_TRUNCATED');
    const id = audio.toString('ascii', offset, offset + 4);
    const size = audio.readUInt32LE(offset + 4), start = offset + 8;
    offset = start + size + (size % 2);
    if (offset > audio.length) throw Error('BENCH_WAVE_TRUNCATED');
    if (id === 'fmt ') {
      if (formatSeen || size < 16 || audio.readUInt16LE(start) !== 1 ||
          audio.readUInt16LE(start + 2) !== 1 || audio.readUInt32LE(start + 4) !== 16000 ||
          audio.readUInt32LE(start + 8) !== 32000 || audio.readUInt16LE(start + 12) !== 2 ||
          audio.readUInt16LE(start + 14) !== 16) {
        throw Error('BENCH_PCM16_MONO_16KHZ_REQUIRED');
      }
      formatSeen = true;
    }
    if (id === 'data') {
      if (dataBytes !== null || size < 2 || size % 2) throw Error('BENCH_WAVE_DATA_INVALID');
      dataBytes = size;
    }
  }
  if (!formatSeen || dataBytes === null) throw Error('BENCH_WAVE_DATA_INVALID');
  return Math.round(dataBytes / 32);
}

const audio = localFile(audioPath, 58 * 1024 * 1024);
const durationMs = waveDuration(audio);
const ref = JSON.parse(localFile(referencePath, 128 * 1024));
const hyp = JSON.parse(localFile(hypothesisPath, 128 * 1024));
const audioHash = createHash('sha256').update(audio).digest('hex');
if (ref.audio_sha256 !== audioHash || hyp.audio_sha256 !== audioHash) throw Error('BENCH_AUDIO_HASH_MISMATCH');
if (ref.duration_ms !== durationMs || hyp.duration_ms !== durationMs) throw Error('BENCH_AUDIO_DURATION_MISMATCH');
console.log(JSON.stringify(scoreTimedTranscript(ref, hyp), null, 2));
