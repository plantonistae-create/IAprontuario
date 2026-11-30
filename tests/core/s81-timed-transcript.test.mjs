import test from 'node:test';
import assert from 'node:assert/strict';
import { TIMED_SCHEMA, scoreTimedTranscript } from '../../core/bench/timed-transcript.mjs';

const sample = (...turns) => ({
  schema: TIMED_SCHEMA, synthetic: true, audio_sha256: 'f'.repeat(64), duration_ms: 6000,
  turns: turns.map(([speaker, start_ms, end_ms, text = '']) => ({ speaker, start_ms, end_ms, text })),
});

test('renamed clusters, chronological ordering and overlapping speech score zero on an exact synthetic result', () => {
  const r = sample(['P', 0, 3000, 'Nego alergia'], ['M', 2000, 4000, 'A senhora usa losartana']);
  const h = sample(['2', 2000, 4000, 'A senhora usa losartana'], ['1', 0, 3000, 'Nego alergia']);
  const s = scoreTimedTranscript(r, h);
  assert.equal(s.wer.rate, 0);
  assert.equal(s.cer.rate, 0);
  assert.deepEqual(s.diarization, { reference_speaker_ms: 5000, miss_ms: 0, false_alarm_ms: 0, confusion_ms: 0, rate: 0 });
});

test('one reused speaker cluster cannot match both reference speakers even if the words match', () => {
  const r = sample(['P', 0, 2000, 'Tomo losartana'], ['M', 2000, 4000, 'Pode repetir']);
  const h = sample(['1', 0, 2000, 'Tomo losartana'], ['1', 2000, 4000, 'Pode repetir']);
  assert.deepEqual(scoreTimedTranscript(r, h).diarization, {
    reference_speaker_ms: 4000, miss_ms: 0, false_alarm_ms: 0, confusion_ms: 2000, rate: 0.5,
  });
});

test('counts missed time, false alarms and omissions, without double-counting a cluster in overlapping duplicate segments', () => {
  const r = sample(['P', 0, 2000, 'Nego alergia à penicilina']);
  const h = sample(['1', 1000, 3000, 'alergia à penicilina'], ['1', 1500, 2000]);
  const scored = scoreTimedTranscript(r, h);
  assert.ok(scored.wer.rate > 0);
  assert.equal(scored.critical_tokens.negacao.recall, 0);
  assert.deepEqual(scored.diarization, { reference_speaker_ms: 2000, miss_ms: 1000, false_alarm_ms: 1000, confusion_ms: 0, rate: 1 });
  assert.equal(scoreTimedTranscript(r, sample()).diarization.rate, 1);
});

test('rejects unlabelled, different-audio, and impossible timelines', () => {
  const valid = sample(['P', 0, 500]);
  assert.throws(() => scoreTimedTranscript(valid, { ...valid, synthetic: false }), { code: 'TIMED_TRANSCRIPT_INVALID' });
  assert.throws(() => scoreTimedTranscript(valid, { ...valid, audio_sha256: 'b'.repeat(64) }), { code: 'TIMED_AUDIO_MISMATCH' });
  assert.throws(() => scoreTimedTranscript(valid, sample(['P', 2000, 8000])), { code: 'TIMED_TURN_INVALID' });
});
