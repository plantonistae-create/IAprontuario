'use strict';
/* Budgets proven by the S80 harness (virtual 5 min, chunk endpoint answering 5xx for the whole visit). */
function check(results, assert, backoff) {
  const r = results.find(x => x.name === 'chunk5xx'); if (!r) return;
  assert.ok(!r.error, 'chunk5xx scenario ran: ' + r.error);
  const chunks = r.byKind['realtime-call/chunk'] || 0;
  if (backoff) assert.ok(chunks <= 12, 'with radarChunkBackoff the failing-chunk calls are bounded (got ' + chunks + ')');
  else assert.ok(chunks >= 30 && chunks <= 38, 'flag OFF keeps the original 8 s cadence (got ' + chunks + ')');
}
module.exports = { check };
