# NEXA S9.3 - encryption at rest of the legacy local clinical stores

Scope: browser-local persistence only. No remote call, no audio change, no pilot change. Flag: `APP_CONFIG.localAtRestEncryption` (shipped `true`; `false` = exact previous behavior).

## What changed
`nexa-local-seal-s93.js` is a thin adapter over the EXISTING per-owner vault key (`nexa-audio-checkpoint-p0.js` `encryptRecord`/`decryptRecord`, AES-GCM, non-extractable, AAD = owner|queue|record id|seq). It creates no key, stores no key, and every `seal()` is decrypt-verified before anything is persisted (encrypt -> verify -> persist). The vault module and key are loaded and usable for every authenticated owner (the vault script is unconditional; the pilot only gates recording/remote behavior), so the protection does not depend on the pilot.

## Inventory (every writer found by grepping `localStorage`/`sessionStorage`/`indexedDB` in `index.html` and `nexa-*.js`)
| Store | Clinical text? | Status | Evidence |
|---|---|---|---|
| IndexedDB `nexa-encounter-autosave-v18101` / `encounters` (full record: fields, radar, hypotheses, plan, destination) | yes | COVERED. New writes go to `nexa-encounter-autosave-s93`; the legacy DB is no longer written | e2e raw scan: 0 marker hits in every IndexedDB, legacy store 0 rows |
| IndexedDB `nexa-encounter-conflict-archive-v1` / `snapshots` (local + remote full copies) | yes | COVERED. New archives go to `nexa-encounter-conflict-archive-s93`; legacy DB no longer written; write failure refuses the resolution | e2e (conflict fixture): 0 hits, both copies recoverable through the decrypted API |
| `localStorage nexa-active-clinical-session-v370` | normally no (pointer: owner, encounter id, state, stage); fallback branch (autosave module absent, logout) stored the FULL snapshot | COVERED: fallback is sealed (`{sealed:{iv,ct}}`) or the logout is cancelled; pointer carries no text | e2e: written value has no marker, restore decrypts it |
| `localStorage nexa-destination-state-v18915` and `destinationState` injected into the pointer | yes (`reason`, free text rationale) | COVERED: `reason` is no longer written to localStorage; it lives in memory and in the encrypted autosave record and is recovered from there on restore | e2e: pointer `reason` is empty, 0 hits |
| IndexedDB `nexa-audit-outbox-v18919` / `items` (audit snapshots with full fields) | yes | COVERED (found by the scan, not in the brief). New rows in `nexa-audit-outbox-s93`; legacy DB no longer written | e2e: sealed rows present, legacy 0 rows, 0 hits |
| `sessionStorage ACTIVE:<userId>`, `nexa-audit-open-encounter-v18919`, `nexa.vaultPilot.*`, `nexa.vault.used`, `nexa-audit-sent-v18-5` (ids), conflict snooze (timestamp), theme/role/mode keys | no (UUIDs, ids, flags) | not covered, nothing to protect. Encounter ids are random UUIDv4 (`crypto.randomUUID`), so they stay in clear as IndexedDB keys | - |
| `localStorage nexa-v1897-history-<uid>` (mirror of up to 120 history rows incl. `fields`) and `nexa-v1897-auditqueue-<uid>` (rows awaiting audit) in `nexa-history-style-audit-v18.9.7.js` | YES | NOT COVERED (largest residual). Synchronous read/write API (`readJson`/`writeJson`/`localRows`); sealing needs an async hydrate and, if the key is lost, would hide unsynced `_local_pending` rows. Changing it a few days before clinical use was judged riskier than the exposure. Recommended S9.4 | listed, not scanned as covered |
| `nexa-audit-autosave-v18.5.js` (`nexa-audit-retry-v18-5`) | yes | dead code: not loaded by `index.html` or `nexa-hotfix.js` (only referenced by lab allowlists/contract test) | grep |
| `nexa_rx_manual_favs_<uid>` (prescription favorites) | physician templates, not patient data | not covered | `index.html` `saveManualFavorite` |
| `nexa-v33-conducts-local-v1` (legacy conduct templates, migrated to the server then removed) | physician templates | not covered | `migrateLegacyConducts` |
| `nexa-capture-queue-v516` (S9.1), vault DB | yes | already encrypted by S9.1 (pilot) | s91 e2e |
| `nexa-audio-backup-queue-v514`, vault audio chunks | audio bytes | out of scope (vault P0) | - |
| Supabase auth tokens (`nexa-auth-session-v1`) | credentials | out of scope | - |

## Row format and metadata kept in clear
Autosave row: `encounter_id` (random UUID), `owner_user_id`, `sync_state`, `local_revision`, `last_client_saved_at`, `enc_v`, `iv`, `ct`. The whole record is the ciphertext; on read the clear metadata is cross-checked against the authenticated plaintext (mismatch = tampered = unreadable). Archive row: `backup_id`, `owner_user_id`, `encounter_id`, `archived_at`, `choice`, ciphertext. Outbox row: idempotency key, owner, `state`, ciphertext. Compare-and-put (`idbComparePut` semantics) runs on the clear metadata inside ONE IndexedDB transaction, exactly as before; the ciphertext is produced and verified before the transaction opens.

## Behavior guarantees
- Owner isolation: another owner's rows are never decrypted; `get` returns an opaque stub (`hidden_other_owner`), `all` omits them. AAD binds owner, queue, id and revision, so a row relabelled to another owner fails authentication.
- Crash/reload: durable writes are single transactions; a killed page keeps the last committed version (e2e: page killed, recovered; unit: injected write failure leaves the previous row intact).
- Key loss or tampering: the row is flagged (`nexa:encounter-local-unreadable`, `integrity()`), a visible warning is shown, the ciphertext is never deleted and never overwritten (a write to that id is refused). New encounters work with a new key.
- Storage/encryption failure: fail closed for the new write (no plaintext fallback anywhere). The text stays on screen, the record is held in `memoryDrafts`, the existing visible alert (`nexa:encounter-local-save-failed`, status line "ATENCAO", toast) fires with a stable code. Logout is cancelled if the fallback snapshot cannot be sealed.
- Logout / account switch: `releaseMemory()` drops in-memory drafts; nothing decrypted is cached, nothing is deleted.
- Conflict archive: still written before any resolution mutates a copy; the read-back must decrypt or the resolution is refused.
- Local export (S9.0) reads the archive through `archiveRows()` (own owner only); unreadable archive rows make that section report unavailable instead of being silently omitted.

## Migration of legacy plaintext (explicit, idempotent, never automatic deletion)
On first use per owner (lazily from `all()`/`get()`, or `migrateLegacy()`): copy -> encrypt -> verify decrypt == original (SHA-256 of the canonical form) -> mark (`migrated_from_legacy`). The legacy databases are never modified by the app. A failed verification removes only our own unverifiable copy; the legacy row stays readable and is still served. `purgeLegacyPlaintext({confirm:true})` (never called by the app) deletes only legacy rows of the signed-in owner whose encrypted copy decrypts and is same-or-newer; everything else is kept. The audit outbox exposes the same on `nexaAuditOutbox18919`.

## Key custody and limits
Same as the vault: a non-extractable AES-GCM key kept in this browser's IndexedDB. Protects against raw-storage inspection, backups/forensic copies of the profile and other owners on the same device. It does NOT protect against same-origin script (XSS), a logged-in browser session, or loss of the key (then the ciphertext is unreadable; there is no server escrow). `navigator.storage.persist()` is best-effort. Legacy plaintext that already exists on a device stays there until `purgeLegacyPlaintext` is run deliberately.

## Default decision
`localAtRestEncryption: true` for every authenticated owner (pilot not required): the vault script/key are available to all, the new paths touch only local IndexedDB/WebCrypto, remote preservation/audio/pilot flags are unchanged. Proven non-breaking for non-pilot owners by the regression set listed in the report (pilot OFF is the shipped default for ten-visits, cross-consultation, history-audit, conflict, preservation suites) and by the S9.3 e2e in pilot-off mode. Environment caveat: needs `crypto.subtle` and IndexedDB (HTTPS or localhost); without them the new write fails closed with a visible warning instead of silently writing plaintext.

## Rollback
Set `localAtRestEncryption:false` (or deploy the previous build): the app returns to the legacy databases. Nothing is deleted either way: encrypted rows stay in the `-s93` databases (invisible to the old code, readable again when the flag is turned back on), legacy rows are untouched. Drafts written while the flag was on are not shown while it is off.

## Tests
`node --test tests/nexa-s93-autosave-encryption.test.mjs` (11 offline tests, in-memory IndexedDB); `node tests/nexa-s93-autosave-encryption.e2e.cjs [chromium|webkit|both]` (real page, raw scan of every IndexedDB + localStorage + sessionStorage with a positive control; pilot ON and OFF; A/B isolation, crash, key loss, storage failure, legacy migration + purge, sealed snapshot fallback, encrypted conflict archive). Emulated browsers: not evidence for Safari-app/iOS/Android.
