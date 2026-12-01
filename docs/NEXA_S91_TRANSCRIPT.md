# NEXA S9.1 - local preservation of the original and revised transcript (LOCAL, NOT DEPLOYED)

Branch `local/nexa-s91-transcript` (from `local/nexa-s90-local-export`). Frontend-only. **No hosted change is required.**

## Sources found (file:line of this branch)
| Item | Where |
|---|---|
| Final transcript is produced server-side (`final_transcript`, internal) | `supabase/functions/process-consultation/index.ts` ~1216-1350 (audio path) and ~1617-1707 (verified segments) |
| Returned ONLY if request header `x-nexa-capture-transcript` is exactly `1` | `shapeResult()` index.ts:14-18; used at :1849 (JSON) and :2015 (multipart) |
| Default response: `fields`, `provider`, `model`, `stages`, `medication_review`, ... - **no transcript** | same functions; byte-identical when the header is absent |
| CORS | `cors()` index.ts:90-107: `Access-Control-Allow-Headers: authorization, apikey, content-type, x-nexa-encounter-id, x-nexa-capture-transcript` (named, no wildcard); `Allow-Origin` = the single `ALLOWED_ORIGIN` env value (echoed only on equality, else empty; default `https://plantonistae-create.github.io`); no `Allow-Credentials`; non-matching origin -> 403 (:1799-1812) |
| Auth / isolation | `requireUser()` (:944-995) + assistance gate before any processing; the transcript is derived from the caller's own upload and is returned only to that authenticated caller, never stored by this function |
| Hosted version | The coordinator verified the deployed v33 file has sha256 `d577687c...` = this repository's file (`d577687ccbefd72ce522d130c2b28651dc96a55963f6fe61a66039ec425fc1f1`, unchanged here), i.e. the hosted CORS already allows the header |
| Client | `index.html`: `nexaCaptureHeader()` (sent for fetch of audio and of JSON segments), `processAudio` records `transcript_final` from `payload.transcript`; review panel `nexa-transcript-v524.js` (the physician's edit of the transcript -> `transcript_corrected`) |

Cause of the gap: the header was sent only when the capture queue had a real transport (`configured()`); the S9.0 pilot queue is local-only, so no header, no transcript, nothing to record.

## Change (frontend only)
* `index.html`: `nexaCaptureAsk()` = pilot active for the signed-in physician AND queue in local-only mode; `nexaCaptureHeader()` now also returns the header in that case. Non-pilot users: unchanged request (no header).
* `nexa-capture-v516.js`: read-only `localOnlyActive()`.
* Explicit review: `nexaCaptureReview()` runs only from the physician's click on **"Salvar revisao"** (`saveHistory`, after the local checkpoint is verified) and only while the pilot is active. It records the current fields as `physician_edit` (deduplicated) plus a `physician_edit` payload `{physician_review:true, explicit_action:'salvar_revisao', reviewed_at, fields, fields_digest}`. No automatic path marks anything reviewed. (`physician_edit` is an existing server-allowed kind with a free payload, so a future remote transport needs no schema change.)
* Provenance event additionally says `transcript_requested/transcript_returned` (pilot only). `provider`/`model`/`pipeline_version` stay `unreported` unless present in the response; `app_version` always.
* `nexa-local-export-s90.js`: `final_reviewed.status` = `attested_by_physician_action` (with `reviews[]`) when such a click exists, else `present_unattested` as before.
* Revised transcript: the physician edits it in the existing panel; each "Registrar correcao" is a separate `transcript_corrected` record (`version`, `base_digest` = original, `previous_digest`). The original `transcript_final` is never altered. If an old server returns no transcript, nothing is invented (export: `transcript.original` = missing + reason).

## CORS analysis
No CORS change. The header is already in the deployed allow-list, only for the single allowed origin, without credentials or wildcard. The test fixture rejects any process-consultation request header outside that exact list (emulating the preflight), so an additional header would fail the e2e.

## Tests
* `tests/nexa-s91-transcript-optin.deno.test.ts` (Deno, stubs, no network): slices the real `shapeResult`/`cors`/`ALLOWED_ORIGIN` out of the function file; header absent/other value -> default shape; `1` -> `transcript`, `transcript_source`, `transcript_is_training_label:false`; cap 150000; CORS list exact, no wildcard, foreign origin gets empty `Allow-Origin`, no credentials.
* `tests/nexa-s91-transcript.e2e.cjs` (Chromium + WebKit, real page, pilot helper, export tool verify/import): see the e2e header.

## Deployment block
* Backend: **none**. `supabase/functions/process-consultation/index.ts` unchanged, sha256 `d577687ccbefd72ce522d130c2b28651dc96a55963f6fe61a66039ec425fc1f1`; no env change; no redeploy.
* Frontend files changed: `index.html`, `nexa-capture-v516.js`, `nexa-local-export-s90.js` (publishing them is a separate, not yet authorized step; sha256: index.html `328424fc42826f74cc4b31d90f51d508ef7596aa6fab53c40c3a5199d77d0dfc`, nexa-capture-v516.js `e62d0fd3f8d9099b79b20c6e742cb2505acc57d34a9ae4d22f1010c4be05d9cb`, nexa-local-export-s90.js `3e517610d5faad1256983055ddb213e771bb0c64af8794ddf618d153d362b560` (as of the last code commit; recompute before publishing)).
* Effects: only pilot-listed physicians (hash allow-list, `vaultPilot`) send the opt-in header and record locally; others identical to before.
* Rollback: revert the commit / republish the previous frontend files, or the physician's pilot switch / `vaultPilot.enabled:false`. Locally queued records are never deleted by rollback.

## Test results (this branch)
Deno 5/5; S9.1 e2e chromium+webkit PASS; S9.0 export e2e both PASS; audio-preservation both PASS; ten-visits chromium 10 default nohdr PASS; V5.24 transcript-capture both PASS; inline syntax PASS; scripts/test-offline.sh 1184/1184. Emulated browsers + synthetic microphone only.
