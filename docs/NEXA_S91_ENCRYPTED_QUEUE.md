# NEXA S9.1 — Encrypted capture queue (LOCAL CANDIDATE, NOT DEPLOYED)

Problem: the capture queue (`nexa-capture-v516.js`, IndexedDB `nexa-capture-queue-v516`) held transcript, Radar suggestions/answers, physician edits and field snapshots in
**plaintext** in the browser profile. With the pilot-only local-only mode (S9.0) it records more. Unacceptable on shared computers.

## What changed (served files: `nexa-capture-v516.js`, `nexa-audio-checkpoint-p0.js`, `nexa-local-export-s90.js`, `index.html` cache-buster only)
* **Vault, additive API** (`nexa-audio-checkpoint-p0.js`): `encryptRecord({ownerId,queue,recordId,seq,plaintext})` and `decryptRecord({...,iv,ct})`.
  Same per-owner AES-256-GCM key (non-extractable, in the vault's IndexedDB). **No second key store.** AAD = `nexa-record-v1|ownerId|queue|recordId|seq`.
  `decryptRecord` never creates a key. Nothing in the existing audio path changed.
* **Queue**: DB version 2. New store `enc` (+ `meta` seq counter). Every record is encrypted **before** `add()`; there is no plaintext fallback.
  Clear metadata only: `rid` (random id), `seq`, `oh` (SHA-256 of owner id), `kind` (one of 8 fixed names), `size` (ciphertext bytes), `day` (UTC date),
  `attempts`, `lastError` (sanitized code), `iv`, `ct`, `v`. Encounter id, text, payload and queued-at are inside the ciphertext. `kind` and owner are cross-checked
  against the authenticated plaintext on every read.
* **Owner isolation**: reads select by `oh` and decrypt with the active owner's key; other owners' rows are invisible. `events(ownerId)` (used by the local export) throws
  `CAPTURE_OWNER_NOT_ACTIVE` unless that owner is the signed-in one. A row moved to another owner/id/seq/kind fails AES-GCM or the cross-check: it is counted
  (`state().unreadableRecords`), never returned, never deleted.
* **Fail closed** (capture only): any open/blocked/quota/encryption error makes `record()` return `false` (never throw, never block the recorder or UI), writes nothing,
  sets `nexaCaptureV516.captureStorageFailed === true` (also `state()`, `document.documentElement.dataset.nexaCaptureStorageFailed`, one `console.warn` per episode,
  `nexa:capture-state` event `storage_failed`). The flag clears on the next successful write. Network failure behaviour is unchanged (records stay queued, attempts counted).
* **Logout / account switch**: `lock()` (called by the export module's `sync()` when the pilot becomes inactive or the owner changes) stops timers and drops in-memory migration
  state. Nothing decrypted is ever cached (each read decrypts and returns; nothing is retained). Encrypted rows are **not** deleted.
* **Export**: `nexa-local-export-s90.js` still calls `nexaCaptureV516.events(ownerId)`; it now receives decrypted records through the vault. Format unchanged.

## Legacy plaintext migration (S9.0 pilot builds: store `events`, DB v1)
* The v1 store is kept untouched as the legacy store. On first use by an owner (first `record`/read, or explicit `migrateLegacy()`), that owner's legacy rows are copied into `enc`
  in original order, **decrypted back and compared by SHA-256 to the original**; only then is the legacy row marked `migrated:{rid,sha256,day}`.
* Idempotent (deterministic `rid`; a crash between copy and mark resumes without duplicating). Invalid rows get `migrationError` and are left alone. Other owners' rows are untouched.
* **Never deleted automatically.** `purgeLegacyPlaintext({confirm:true})` (never called by the app) deletes only the active owner's rows whose encrypted copy re-verifies at that moment
  and whose plaintext is unchanged; anything unverifiable is kept and reported (`keptUnverified`). Until purge, the legacy plaintext remains on disk: **the physician/owner must confirm purge**.
  IndexedDB deletion does not guarantee secure erasure from disk.

## Key custody and residual risks
The key is the vault's non-extractable owner key, persisted in the same browser profile. Not protected: same-origin script (XSS or a malicious script can call the vault API while the owner
is signed in), a person using the **signed-in** session, loss/clearing of the profile or device (queued data and key are lost together), and a hostile browser extension/OS-level attacker.
Encryption protects against another person reading the profile files or inspecting storage while the owner is signed out. Recovery path: the owner-initiated export encrypted to the owner's
**offline** recovery public key (S9.0). Metadata leakage: record count, kinds, sizes, UTC day and owner hash are visible. Out of scope here: the encounter autosave store and other app stores
keep working-copy clinical text in plaintext by design (the e2e proves this with a positive control).

## Tests
* `node --test tests/nexa-s91-encrypted-queue.test.mjs` (real modules, in-memory IndexedDB `tests/helpers/fake-idb.mjs`): AAD binding, tamper, isolation, migration, crash points, idempotence, purge, fail-closed, transport mode.
* `node tests/nexa-s91-encrypted-queue.e2e.cjs [chromium|webkit|both]` (real page; raw IndexedDB scan with unique markers; export verify/import/compare; storage failure; two owners; reload; legacy; pilot OFF == previous page).
Emulated browsers only: not evidence for Safari app / iOS / Android.
