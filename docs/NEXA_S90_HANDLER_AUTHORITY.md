# NEXA S90 - Gate C authority tests N01-N09 against the real `submit-audit-case` handler

Local, synthetic, offline. No hosted call, no real credential, no clinical data. Base: `8e658a0b`.
Run: `scripts/test-handler-authority.sh` (Deno 2.9.8, `--no-remote --deny-net`). Results: `docs/evidence/s90-handler-n01-n09.json`.

## Harness
- Real handler `supabase/functions/submit-audit-case/index.ts` (+ `audit-contract.mjs`, `_shared/*`) loaded under Deno via `tests/s90-handler/import_map.json`.
  Only two remote imports are replaced: `std/http/server` (captures the handler) and `supabase-js` (in-memory stub with explicit RLS, self-tested in `stub.test.ts`).
- External AI: the handler's only egress is `fetch(api.openai.com)`; it is replaced by a counter that never sends anything. STOP-before-AI cases must show 0 calls.
- Baseline = `baseline/index.baseline.ts`, a frozen copy of main's handler where only the 4 relative import paths differ.
- Model (`origin/`, sha256 verified against the original) passes 9/9 under node and deno.

## Results (baseline -> after fix)
| Case | Baseline | After fix | Notes |
|---|---|---|---|
| N01 no source + `body.fields` | FAIL (200, AI called, case written) | PASS with `NEXA_AUTHORITY_STRICT=1` | |
| N02 forged `core_context`/claims | FAIL (`core_context` reaches AI prompt; other keys ignored, not rejected) | PASS (strict) | |
| N03 other physician | FAIL only via client `fields` (case written with `submitted_by`=B on A's encounter); plain request already stopped (400) | PASS (strict) | |
| N04 pre-AI durable consent | FAIL | BLOCKED_NEEDS_PRODUCER | gate implemented, flag `NEXA_REQUIRE_PREAI_CONSENT=1` |
| N05 final ACK on version+digest | FAIL | BLOCKED_NEEDS_PRODUCER | flag `NEXA_REQUIRE_FINAL_ACK=1` |
| N06 drift before commit | FAIL (commits stale version) | PASS (strict: re-read, 409 `SOURCE_CHANGED`) | AI call already made is not undone |
| N07 duplicate | PASS sequential | PASS | extra: two concurrent identical requests both call AI (2 egress), DB unique key stops 2nd insert (constraint assumed, not verified) |
| N08 terminal states | PASS (all 5 case statuses and 3 source states, 0 AI) | PASS | static prediction of "partial" not confirmed |
| N09 receipt replay | BLOCKED_NEEDS_PRODUCER | BLOCKED_NEEDS_PRODUCER | no receipt exists; physician/encounter scope facets stop |

## What changed in the handler (all opt-in, default OFF = byte-identical legacy behavior, proven by regression tests)
- `NEXA_AUTHORITY_STRICT=1`: any of the model's client-claim keys in the body -> 400 `CLIENT_CLINICAL_CLAIM`; source must exist and `user_id===caller` (404/403); fields/context only from the persisted source; `body.audit_priority` ignored; post-AI re-read, mismatch of sync_version/updated_at/fields digest/state -> 409 `SOURCE_CHANGED` with no write.
- `NEXA_REQUIRE_PREAI_CONSENT=1` / `NEXA_REQUIRE_FINAL_ACK=1`: before AI, call RPC `nexa_preai_consent_status(p_encounter_id)` / `nexa_final_ack_status(p_encounter_id)` through the caller's client; error, missing or mismatched record -> 403, fail closed.
  The RPCs are a **contract only**. Missing producer: server-issued durable consent record (specific, external-AI + audit, precedes egress) and ACK record bound to `sync_version` and `digest` = sha256 of key-sorted JSON of `consultation_history.fields` (digest format is provisional). No table was invented. Enabling these flags today stops every request (correct fail-closed).
- New pure helper `authority-contract.mjs`.

## Findings (not silently changed)
1. **Frontend depends on the legacy path.** `nexa-audit-outbox-v18.9.19.js` `buildSnapshot` and `nexa-history-style-audit-v18.9.7.js` send `fields` + `core_context` (learning_layers, destination, ...) from the client; the outbox encounter may not yet be persisted. `submitRemoteEncounter` sends `core_context.audit_submission_snapshot`. STRICT would 400 all of them, so it must NOT be enabled until the clients drop those keys and the source is always persisted first. Default stays legacy.
2. Baseline lets physician B create an audit case for physician A's encounter id with client `fields` (N03 variant).
3. Concurrent identical requests duplicate external AI egress (N07 extra).
4. Handler's PII validator `PHONE` regex matches a UUID whose adjacent segments are all digits (e.g. `1111-1111`), so `audit_submission_snapshot.source_consultation_id` can yield `DEIDENTIFICATION_PII_REMAINS` 502 for such ids. Harness uses a lettered UUID.
5. N06 STOP cannot recall an AI call already made (as the model states).

## Not covered
Real RLS/policies, real unique constraint, transactions/locks, hosted function, real AI. Handler type-check was not run (`--no-check`).
