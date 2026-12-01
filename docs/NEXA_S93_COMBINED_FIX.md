# S9.3 combined tree: lost sync ack under encrypted autosave

## Symptom
On `local/nexa-s93-combined-wip`, `nexa-s91-encrypted-queue.e2e` (6/6) and `nexa-s91-transcript.e2e` failed: the physician edit and the explicit review were never in the capture queue.

## Cause (real product regression, not a test problem)
`preserve()` built a new local revision from the record it read (`buildLocal`) and then wrote it with a blind `store.put`. If the server acknowledgement of the previous revision landed in between (`putSyncResultIfCurrent` -> `synced`, `sync_version` 1), the new revision overwrote it with `sync_version` 0. Its sync then saw an existing server row with expected version 0 and ended in `SERVER_VERSION_CONFLICT`; every later save inherited `conflict`, so the record never synced again. `nexa:encounter-synced` stopped firing, so the `physician_edit` capture hook never ran, and the clinical record stopped reaching the server (a draft stuck in a false conflict).
The race exists with the flag off, but the encrypted write (async seal + decrypt verify) widens the window enough to hit it deterministically. The old async-`waitForFunction` no-op had hidden that the waits were never satisfied.

## Evidence
- Flag on (`localAtRestEncryption:true`): fails; flag off in a served copy: the same e2e passes.
- Event trace on the failing run: `encounter-synced rev4 sv1`, then `local-saved rev5 pending sv0`, `sync-conflict rev5 SERVER_VERSION_CONFLICT`, then `conflict` for rev6..rev9, with a page error `CAMPOS_ALTERADOS_DURANTE_SALVAMENTO` from the session autosave.
- Capture queue had radar/transcript/clinical_fields/one early physician_edit, but not the edit E (typed after the conflict) and no review.

## Fix (`nexa-encounter-autosave-v18.10.1.js`)
New revisions are written with compare-and-put against the record they were built from (`putBuilt`). On a lost race the revision is rebuilt from the fresh record (captured fields kept, ack kept), up to 8 times, then fails visibly (`LOCAL_REVISION_RACE`). Used by `preserve` and `prioritize`. Encryption stays on; assertions and timeouts untouched.

## Regression test
`tests/nexa-s93-autosave-encryption.test.mjs`: "preserve racing a sync ack" holds the seal of revision 2, completes the sync of revision 1, and expects `sync_version` 1, state `pending`, edit kept. Fails before the fix (`0 !== 1`), passes after.

## Results
Run on the fixed tree (exit codes and counts from the run logs; emulated browsers + synthetic microphone, not Safari-app/iOS/Android evidence):

| Check | Result |
| --- | --- |
| nexa-inline-syntax | PASS |
| scripts/test-offline.sh | 1221 tests, 1221 pass, 0 fail |
| node --test export-tool + s91-encrypted-queue + s93-autosave-encryption | 43 tests, 43 pass (incl. the new race test) |
| e2e nexa-s93-autosave-encryption (chromium+webkit) | pass |
| e2e nexa-s91-encrypted-queue, 6 consecutive runs each | chromium 6/6, webkit 6/6 |
| e2e nexa-s91-transcript, nexa-local-export, nexa-audio-preservation.app, nexa-transcript-capture (both) | pass |
| chromium: audio-vault-resilience, s90-bridge, cross-consultation-guard, history-audit-recovery, conflict-browser | pass |
| nexa-ten-visits.main chromium 10 default nohdr | TEN_VISITS_PASS |

Defaults unchanged: vaultPilot disabled, remotePreservation false, vaultTimesliceMs 10000, radarChunkBackoff false. `storeAdapter` (test seam) still uses plain put, so `nexa-encounter-autosave.contract.test.mjs` is unchanged.

## Addendum: pilot gate (V5.29 invariant)
CI `nexa-pilot-gate` ("pilot OFF never creates the vault") failed because `localAtRestEncryption:true` made the vault key/database get created for non-pilot users. Now the effective switch is `APP_CONFIG.localAtRestEncryption===true` AND the vault pilot active for the signed-in owner (`window.nexaLocalAtRestActive(ownerId)` in index.html; ownerId also matches owners whose pilot was active earlier in this page load, so a logout/reset hand-off finishing after `currentProf` is cleared is still sealed). Local stores await the pilot decision (`nexaLocalAtRestReady`) before choosing sealed vs previous flow.
- Non-pilot: legacy plaintext stores, no vault DB/key, no sealed DB (reads use the read-only `indexedDB.databases()` check). The inert script `nexa-local-seal-s93.js` is still requested, but creates nothing until activated.
- Pilot lost later: records already sealed stay readable and are updated sealed; nothing is deleted. Recovery of sealed rows needs `indexedDB.databases()` (not available on very old browsers: sealed rows would then not be listed; they are never deleted).
- Early window: before the pilot decision (a few hundred ms after login) nothing is sealed or written plaintext (stores wait); the destination free-text rationale is the exception, it is excluded from localStorage only once the pilot is known.
- The compare-and-put race fix stays on for everybody.
- `tests/nexa-s93-autosave-encryption.e2e.cjs`: the non-pilot scenario now asserts the previous plaintext flow with no sealed/vault DB; sealing scenarios run with the pilot ON. New unit test "pilot gate".
