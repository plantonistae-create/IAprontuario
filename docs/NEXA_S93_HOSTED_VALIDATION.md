# NEXA S93 - Strictly synthetic hosted validation (harness only; nothing executed hosted)

Harness: `scripts/s93-hosted-validation.mjs` (zero deps, Node >= 20). Tests: `node --test tests/s93-hosted-validation.test.mjs` (local stub on 127.0.0.1 only).
Default run is a DRY-RUN: prints the plan, no network, no credentials read.

## Owner procedure
1. Create two isolated test accounts A and B (owner-provided, with active clinical access, not real users).
2. Create the creds file outside the repo, never paste it in chat:
   ```
   umask 077
   mkdir -p ~/.nexa-s93 && cat > ~/.nexa-s93/creds.json   # then paste JSON, Ctrl-D
   chmod 600 ~/.nexa-s93/creds.json
   ```
   JSON: `{"supabaseUrl":"https://<ref>.supabase.co","anonKey":"...","A":{"email":"...","password":"..."},"B":{"email":"...","password":"..."}}`
3. Run (all three flags/env are mandatory):
   ```
   NEXA_S93_CREDS_FILE=~/.nexa-s93/creds.json NEXA_S93_EXPECT_REF=<ref> \
   node scripts/s93-hosted-validation.mjs --execute --i-have-authorization --accept-unproven-cost
   ```
   Optional `NEXA_S93_ORIGIN` (default `https://plantonistae-create.github.io`). Needs macOS `say` with a pt-BR voice and `afconvert`.
4. Delete the creds file afterwards (`rm ~/.nexa-s93/creds.json`) and rotate/disable A and B.

Refusals (no network): not 0600 / not owned by user, URL host != `<NEXA_S93_EXPECT_REF>.supabase.co` (https, no port/userinfo), missing flags.

## What is written / cleaned
- Up to 3 rows (hard cap 20) in `consultation_history` as A, `id = s93-test-<run>-<n>`, `encounter_id` = random uuid (the column is uuid, so the `s93-test-` prefix is on `id`; ASSUMPTION: `id` is text, as the v18.10.1 migration regex-matches it - if the insert is rejected the run stops and cleanup is still attempted). Payload mirrors `remotePayload()` in `nexa-encounter-autosave-v18.10.1.js`; fields are fictional; `processing_meta.s93_test=true`.
- Steps: preflight OPTIONS; sign in A/B; insert; readback ACK (`updated_at`, `sync_version`); CAS idempotency (same `sync_version` resent = 0 rows, duplicate insert rejected); send-drop-resend (single application); B read/update/delete of A rows through RLS must affect 0 rows; row size <= 64 KiB; one `process-consultation` multipart call (`audio`, header `x-nexa-capture-transcript: 1`, Origin of the Pages site) with <= 12 s synthetic audio, no retry.
- Cleanup (always attempted, even after failure): DELETE only the ids created by this run as A, verify 0 remain. `s93-test-*` rows from other runs are counted but not touched. Audio is generated in a temp dir and removed. `pg_database_size` is not available to clients and is skipped.
- Report: sanitized JSON on stdout (counts, statuses, durations, sha256+length of transcript, allowlisted response headers). Never tokens, emails, passwords or clinical text; the report is suppressed if any secret value appears in it.
- Note: the paid call may also hit server side effects outside the harness's control (assist gate may answer 423/403, default style-example lookup, server usage telemetry). It is not retried.

## Cost bound: UNPROVEN
Path (supabase/functions/process-consultation/index.ts, defaults, overridable by server env): `gpt-4o-transcribe` (audio) -> `gpt-5.6-terra` structuring (`/v1/responses`, strict json_schema, reasoning low) -> `gpt-5.6-terra` assistance. `AI_PROVIDER` may instead be gemini (`gemini-3.6-flash`).
Why it cannot be proven for the US$0.25 cap:
- No price table exists in repo docs; `docs/NEXA_S80_COST_DIAGNOSTICS.md` states no dollar value is asserted. No prices are invented here.
- The two structuring calls set no `max_output_tokens`; output is bounded only by the schema.
- Up to 5 default admin style examples may be added to the prompt (size unknown); deployed models/provider are not visible from the repo.
Mitigations enforced: one paid call, no retries, audio hard-trimmed to 12 s, 120 s timeout. `--execute` refuses unless `--accept-unproven-cost` is given. The owner should check the provider dashboard before/after (and may set a provider-side spend limit).

## Rollback
Re-run cleanup manually if the run is interrupted: as A, delete `consultation_history` rows where `id like 's93-test-%'` (RLS limits to A's own rows). Disable A/B and remove the creds file. No schema, function or config is changed by the harness.
