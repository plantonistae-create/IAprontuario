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
See the final report; counts are copied from the actual run logs.
