// Metrics for independently annotated synthetic audio and local inference results.
import { aggregateCritical, cer, criticalScores, wer } from '../eval/metrics.mjs';
import { CoreError } from '../lib/util.mjs';

export const TIMED_SCHEMA = 'nexa-s81-timed-transcript-v1';

function validate(input, reference) {
  if (input?.schema !== TIMED_SCHEMA || input.synthetic !== true ||
      !/^[a-f0-9]{64}$/.test(input.audio_sha256 ?? '') ||
      !Number.isSafeInteger(input.duration_ms) || input.duration_ms < 1 || input.duration_ms > 1_800_000 ||
      !Array.isArray(input.turns) || input.turns.length > 256 || (reference && input.turns.length === 0)) {
    throw new CoreError('TIMED_TRANSCRIPT_INVALID');
  }
  let textSize = 0;
  for (const turn of input.turns) {
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(turn?.speaker ?? '') || !Number.isSafeInteger(turn.start_ms) ||
        !Number.isSafeInteger(turn.end_ms) || turn.start_ms < 0 || turn.end_ms <= turn.start_ms ||
        turn.end_ms > input.duration_ms || typeof turn.text !== 'string') {
      throw new CoreError('TIMED_TURN_INVALID');
    }
    textSize += turn.text.length;
  }
  const speakers = [...new Set(input.turns.map(({ speaker }) => speaker))].sort();
  if (textSize > 8000 || speakers.length > (reference ? 3 : 8)) throw new CoreError('TIMED_TRANSCRIPT_LIMIT');
  return speakers;
}

function uniqueActive(turns, time, index) {
  const active = new Set();
  for (const turn of turns) {
    if (turn.start_ms <= time && time < turn.end_ms) active.add(index.get(turn.speaker));
  }
  return active;
}

// Find the global one-to-one label map maximizing correct speaker-time.
function bestAssignment(overlap, hypothesisCount, referenceIndex = 0, used = 0) {
  if (referenceIndex === overlap.length) return 0;
  let best = bestAssignment(overlap, hypothesisCount, referenceIndex + 1, used);
  for (let i = 0; i < hypothesisCount; i++) {
    const bit = 1 << i;
    if (!(used & bit)) {
      best = Math.max(best, overlap[referenceIndex][i] +
        bestAssignment(overlap, hypothesisCount, referenceIndex + 1, used | bit));
    }
  }
  return best;
}

function diarization(reference, hypothesis, refSpeakers, hypSpeakers) {
  const refIndex = new Map(refSpeakers.map((speaker, index) => [speaker, index]));
  const hypIndex = new Map(hypSpeakers.map((speaker, index) => [speaker, index]));
  const boundaries = [...new Set([...reference, ...hypothesis].flatMap((t) => [t.start_ms, t.end_ms]))].sort((a, b) => a - b);
  const overlaps = refSpeakers.map(() => hypSpeakers.map(() => 0));
  let referenceMs = 0, misses = 0, falseAlarm = 0, shared = 0;
  for (let i = 0; i + 1 < boundaries.length; i++) {
    const time = boundaries[i], interval = boundaries[i + 1] - time;
    const ref = uniqueActive(reference, time, refIndex);
    const hyp = uniqueActive(hypothesis, time, hypIndex);
    referenceMs += ref.size * interval;
    misses += Math.max(0, ref.size - hyp.size) * interval;
    falseAlarm += Math.max(0, hyp.size - ref.size) * interval;
    shared += Math.min(ref.size, hyp.size) * interval;
    for (const r of ref) for (const h of hyp) overlaps[r][h] += interval;
  }
  const confusion = shared - bestAssignment(overlaps, hypSpeakers.length);
  return { reference_speaker_ms: referenceMs, miss_ms: misses, false_alarm_ms: falseAlarm,
    confusion_ms: confusion, rate: (misses + falseAlarm + confusion) / referenceMs };
}

const transcript = ({ turns }) => [...turns].sort((a, b) => a.start_ms - b.start_ms).map(({ text }) => text).join(' ');

export function scoreTimedTranscript(reference, hypothesis) {
  const refSpeakers = validate(reference, true), hypSpeakers = validate(hypothesis, false);
  if (reference.audio_sha256 !== hypothesis.audio_sha256 || reference.duration_ms !== hypothesis.duration_ms) {
    throw new CoreError('TIMED_AUDIO_MISMATCH');
  }
  const ref = transcript(reference), hyp = transcript(hypothesis);
  return {
    schema: TIMED_SCHEMA, status: 'SYNTHETIC_NOT_CLINICALLY_VALIDATED', audio_sha256: reference.audio_sha256,
    wer: wer(ref, hyp), cer: cer(ref, hyp), critical_tokens: aggregateCritical([criticalScores(ref, hyp)]),
    diarization: diarization(reference.turns, hypothesis.turns, refSpeakers, hypSpeakers),
  };
}
