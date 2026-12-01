# NEXA S9.2 - integration of the Codex emergency corrections onto main (S9.1)

Base: origin/main `da20d0a1` (merge of #200). Source: Codex bundle `codex/s90-review-final` (base `ec6ecad`, HEAD `03505534`) plus the S9.1 patches `5f73613` and `39f078f`. No Core/experimental model was imported. Defaults unchanged: vaultPilot disabled, remotePreservation false, vaultTimesliceMs 10000, radarChunkBackoff false, trainingAuthorized false. Synthetic data only, no hosted call.

| Codex commit | Subject | Status | Test |
| --- | --- | --- | --- |
| `c1c5c5d` | Audio opt-in in export; owner revalidated during export/download; restored bytes (incl. aggregated audio) confirmed; cleartext import needs explicit lab flag | APPLIED (clean, main had none of it) | `tests/nexa-export-tool.test.mjs` (20), `nexa-local-export.e2e.cjs` |
| `a456c40` | Recovery public key remembered per signed-in owner | APPLIED (clean) | `nexa-local-export.e2e.cjs` (A/B, key not prefilled, audio unchecked) |
| `3478513` | Write-failure warning stays for the session | ADAPTED: semantics re-applied on the S9.1 encrypted queue (`unconfirmedWrites` per owner forces the `storage_failed` badge; `captureStorageFailed` still recovers on the next good write, as S9.1 tests require). The AES-GCM queue code was not replaced | `nexa-s90-bridge.e2e.cjs` (adapted: store `enc`, ciphertext-at-rest check instead of cleartext, badge `storage_failed`, owner re-armed with `localOnly()` after reopen) |
| `0350553` | Restore serialized; damaged index refuses writes | APPLIED (clean) | `nexa-export-tool.test.mjs` (tampered index, child process lock) |
| `5f73613` (S9.1 patch) | Unreadable record never marked synced/confirmed | APPLIED with a 2-hunk merge (owner-aware badge) | `nexa-s91-encrypted-queue.test.mjs` (10) |
| `39f078f` (S9.1 patch) | Adapter bound to the active owner; timeslice verification | APPLIED (clean) | `nexa-s91-preservation-session.test.mjs` (6) |

Test adaptations to main files (not Codex semantics): S9.1 e2e tests now pass `{syntheticLab:true}` to `importPackage` and tick the audio opt-in explicitly; `nexa-local-export.e2e.cjs` waits for owner B's draft to be durable under B before exporting (autosave debounce).

Known flake (pre-existing on main, 1 of 6 runs on a clean copy of `da20d0a1`): `nexa-s91-encrypted-queue.e2e.cjs` "marker E is captured".
