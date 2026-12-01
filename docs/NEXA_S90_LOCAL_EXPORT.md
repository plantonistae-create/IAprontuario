# NEXA S9.0 — encrypted local export of consultations (candidate, NOT deployed)

Purpose: the physician can, on demand, take an **encrypted, verifiable copy** of one owner's locally preserved consultations (text, structured fields, Radar, provenance and the audio held by the local vault) **out of the browser**, in a layout the future NEXA Core can read. It is preservation only: `trainingAuthorized:false` everywhere, `trainingEligibility.status = not_assessed`, no network, nothing deleted or altered, no default flag changed (`vaultPilot` disabled, `remotePreservation` false, `vaultTimesliceMs` 10000, `radarChunkBackoff` false).

**A file that exists is not a backup.** The criterion is: `nexa-export-tool verify` says `integrity: ok` **and** an independent `import` + `compare` succeeds **and** the file was moved to an approved independent destination by the responsible person.

## 1. Data inventory (what exists today)

"Local" = readable by the export on the physician's device with the vault pilot active. "Hosted only" = exists only on the server path (needs `remotePreservation` + server grants; not used in this scenario). "Missing" = not stored anywhere today.

| Item | Where it lives today | In the export |
|---|---|---|
| Encounter id, created/saved/consent timestamps, state | Local: IndexedDB `nexa-encounter-autosave-v18101` (+ hosted `consultation_history`) | `timestamps`, `encounter_state` |
| Structured fields (queixa, HDA, antecedentes, comorbidades, medicações, alergias, exame físico, hipótese=avaliação, conduta, sinais vitais) | Local (autosave) + hosted | `structured_fields` (named keys + `fields_all` verbatim + `fields_sha256`) |
| Original AI output | Local: `processing_meta.originalNexaFields` (snapshot taken when the structured output was filled in; may contain the physician's earlier manual input merged by the app) | `ai_output_original` |
| Physician correction vs AI output | Derived from the two items above (keys that differ) | `physician_correction` (`changed_keys`) |
| Final reviewed version | **No explicit sign-off flag exists**; the saved fields are the latest state | `final_reviewed` = `present_unattested` + hash of the fields |
| Radar questions/answers | Local: Radar snapshot inside `processing_meta.encounter_autosave.radar` (items, ledger) and — from S9.0 on, pilot only — Radar capture events in the local queue | `radar.snapshot`, `radar.events` |
| Original (final) transcript | **Missing locally.** The server returns it only when the request carries `x-nexa-capture-transcript`, which is sent only when capture has a real transport (`remotePreservation`) and which the currently hosted CORS allow-list does not accept. | `transcript.original = missing` (`final_transcript_not_captured`) → flagged **incomplete** |
| Provisional (live Radar) transcript | Local queue (S9.0) only if a live realtime session produced text | `transcript.provisional` |
| Revised transcript | Missing (the review panel only opens when a final transcript exists) | `transcript.revised = none_recorded` |
| Component versions / provenance | App version, provider, model name, pipeline version, stages, processing time, medication review, speaker attribution: local (`processing_meta`). Model *version*: not reported by the server | `provenance` (`model_version:"unreported"`, `vault_timeslice_ms`, recorder mime) |
| Authorization / purpose | Consent timestamp: local. Server grants (assistance authority): hosted only | `authorization` (`purpose: assistential_preservation`, grants `not_local`) |
| Change history | Local store keeps **only the latest revision**; earlier states survive only as `physician_edit` capture events (local queue, S9.0) and conflict-archive snapshots | `change_history` (with an explicit depth note) |
| Audio | Local vault (encrypted chunks, per-owner key, IndexedDB) | `audio` + one encrypted segment per chunk, per-chunk SHA-256, original order |

**Finding that motivated a small code change.** Before S9.0, with `remotePreservation:false` the capture queue was never configured, so `record()` returned `false` and *nothing* of transcript, Radar events or physician edits was written locally. S9.0 adds a `localOnly` capture mode (`nexa-capture-v516.js`), switched on by `index.html` only for the active vault-pilot physician: events are queued in IndexedDB `nexa-capture-queue-v516`, never sent, and are picked up by the real transport if remote preservation is ever started. `configured()` stays `false` in this mode, so no request header changes.

## 2. Package (`.nexa-export`)

```
'NXEXP1\0\0' | u32be headerLen | header (JSON, UTF-8) | segment 0 | segment 1 … n
segment = iv(12) | AES-256-GCM ciphertext | tag(16);  AAD = "nexa-export-v1|" + sha256(header bytes) + "|" + segment index
```

* Header (cleartext, no clinical data): format/version, `created_at`, `mode`, key material needed to derive the key (`recipient_fingerprint`, ephemeral public key, salt — or PBKDF2 parameters + key check), `owner_ref = sha256(owner id)`, counts, `chain_head`, exact `segment_lengths`.
* Segment 0 = `{manifest, records[]}`. Segments 1..n = the audio chunks in manifest order.
* Record (`nexa-export-record-v1`): the sections of the inventory above; every section has `status` = `present | missing | partial | none_recorded | present_unattested | not_local` and a `reason` code. Nothing is invented.
* Manifest (`nexa-export-manifest-v1`): counts, per-record SHA-256 over canonical JSON, per-chunk `{seq,size,sha256}`, `expected_chunks` (only known for finalized recordings; `null` otherwise), `incomplete[]`, and a hash chain `chain_i = sha256(chain_{i-1}:ref:sha256)` from `sha256("nexa-export-chain-v1|"+owner_ref)`; the head is also in the header.
* Core readiness: record fields use the same names as the Core capture record (`queixa_principal`, `hda`, …); labels are **not** generated (no `label_status`), so Core can ingest them as unreviewed material only after its own authorization/review steps.

## 3. Key custody

* **Recommended (ECIES-style):** a P-256 key pair is created once with `node scripts/nexa-export-tool.mjs keygen --out <private-key-file>` (file mode 0600, never overwritten). Only the **public key** (`nexapub1-…`) is pasted into the app (it may be remembered in `localStorage`; it is not secret). Each export uses a fresh ephemeral ECDH key → HKDF-SHA256 → AES-256-GCM key; **no decryption key is stored on the device.** The private key must live **offline** with the physician (and a second sealed copy somewhere independent): without it nobody can read the exports, including NEXA.
* **Fallback:** a passphrase (≥ 12 characters), PBKDF2-SHA256 with 600 000 iterations (the tool refuses fewer). Weaker: an attacker who gets the file can brute-force a weak passphrase offline.
* Protection given: confidentiality and integrity of the file at rest/in transit (any altered, truncated, reordered or extended byte is rejected), binding to one owner, detection of a wrong key.
* Limits: it does not protect against malware on the device that reads the page while the physician is signed in, nor a wrong public key pasted by mistake (check the fingerprint printed by `keygen`), nor loss of the private key. **Browser-only storage is NOT a sufficient backup** (cleared site data, eviction under storage pressure, device loss). The exported file must be moved by the responsible person to an approved independent destination; this feature does not do that.

## 4. Procedure for the physician (3 steps)

1. **Once:** run `node scripts/nexa-export-tool.mjs keygen --out <file>` on a trusted computer; keep the private key offline; copy the printed `nexapub1-…` public key.
2. **After consultations (and always before clearing the browser / changing device):** on the home/consultation screen press **Exportar cópia cifrada**, paste the public key, press **Gerar arquivo cifrado**. The button exists only while the vault pilot is active for the signed-in physician. The message lists counts and any INCOMPLETE items.
3. **Move and verify:** move the `.nexa-export` file to the approved independent destination, then on a trusted computer run `node scripts/nexa-export-tool.mjs verify <file> --key <private-key-file>` (exit 0 = intact and complete, 3 = intact but incomplete data is declared, 2 = failure) and `import <file> --key … --out <dir>`. Only after a successful verify/import is the copy usable.

## 5. Tool (`scripts/nexa-export-tool.mjs`, Node, no dependencies)

`keygen`, `verify`, `import` (content-addressed objects + `index.json` + receipt written last; re-import changes nothing; a later export only adds new records/chunks; partial audio is stored as `*.partial` until complete), `compare --import <dir> --source <hashes.json> [--allow-prefix]` (hashes computed independently from the source stores). Output contains counts, encounter-id prefixes and hashes only — never clinical text.

## 6. Failure modes

| Situation | Result |
|---|---|
| Recording unfinished at export | Durable contiguous prefix exported, session `partial`, `expected_chunks:null`, listed in `incomplete` |
| Vault read fails / chunk gap | session `missing` with reason code; text still exported |
| No capture queue / no final transcript | Section `missing` with reason; flagged incomplete |
| Wrong key / wrong passphrase | `WRONG_KEY` before decryption |
| Any byte changed, truncated, appended, segments reordered/dropped | `AUTH_FAILED` / `TRUNCATED` / `TRAILING_BYTES` / `BAD_MAGIC`; import writes nothing |
| Manifest that hides incomplete data, wrong chain, foreign owner, training flag ≠ false | `verify` reports `integrity: failed` |
| Signed-in user ≠ requested owner | `EXPORT_OWNER_NOT_SIGNED_IN` (A can never export B) |
| Pilot off / user outside the pilot / device switched off | No button; the page behaves as before |
| Abrupt tab/browser death | Loss window = audio since the last durable chunk (see below); text since the last autosave debounce |
| Storage cleared or evicted before an export was taken | Data is gone: that is why exports must be taken regularly |

## 7. Measured loss window at abrupt close (default 10 s timeslice, unchanged)

`tests/nexa-vault-timeslice.e2e.cjs <browser> 10000 <seconds>`, real page, synthetic microphone, tab killed without unload handlers, a new page recovers a contiguous prefix. Audio recorded but not yet durable at the kill ("unconfirmed"):

| Browser | Recording length at kill | Durable chunks | Unconfirmed audio |
|---|---|---|---|
| Chromium | 12.1 s | 1 | 2.1 s |
| Chromium | 19.1 s | 1 | 9.1 s |
| Chromium | 25.2 s | 2 | 5.2 s |
| Chromium | 29.2 s | 2 | 9.2 s |
| WebKit | 19.1 s | 1 | 9.1 s |
| WebKit | 25.2 s | 2 | 5.2 s |

So the potential loss is up to about one timeslice (observed maximum 9.2 s, i.e. under 10 s) of audio, plus the text typed since the last autosave debounce. These are emulated browsers; Safari-app/iOS/Android behaviour (and an OS-level suspend) are not measured.

## 8. Tests (all offline, synthetic data)

`tests/nexa-export-tool.test.mjs` (node:test; runs the real browser module under Node WebCrypto against the Node tool), `tests/nexa-local-export.e2e.cjs` (real page, Chromium + WebKit, synthetic microphone). Numbers are in the S9.0 report. Browsers are emulated: **not** evidence for Safari-app, iOS or Android.
