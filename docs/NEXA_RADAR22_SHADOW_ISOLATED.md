# Radar 2.2 — isolated shadow bridge (review-only, NOT in the operational UI)

Status: **experimental, blocked for clinical use.** The operational Radar remains Radar 3.3. OpenAI stays the clinical processor; nothing here replaces it.

## What exists
- `labs/nexa-radar22/shadow-bridge.mjs` — a pure module that compares *exact question ids* proposed by the frozen Radar 2.2 candidate with the ids the operational Radar already shows. It is **never imported** by `index.html`, the service worker or any Edge function.
- `labs/nexa-radar22/verify-frozen.mjs <package-dir>` — verifies the frozen package (`integration/codex-radar22`, Core Lab 1.8): MANIFEST sha256 `5d14c1a4481425eea5fd1f8a45f7008e5277002f73ac3a838eaec66b1adac710`, every file hash/size, 77 of 176 rules still `blocked_pending_validation`, and runs the five synthetic examples through the bridge.
- `tests/nexa-radar22-shadow-bridge.test.mjs` — unit contract (runs in `npm test`).

## Safety properties (tested)
- Requires an injected motor, `synthetic:true` identity and an explicit `owner`/`encounter` scope; real input, other owner/encounter, logout, OFF and late (stale) results are all `withheld`.
- Forces profile `operational` (blocked rules withheld); no caller-supplied profile or context override; no guessed date, role or age.
- Output contract is checked (consultive only, `writes_to_record:false`, at most 3 questions) and fails closed.
- Exposes **only ids and counts** — no question text, alert text, severity, note fields or ledger changes. `clinicalRulesEnabled` is always 0.
- A readiness label is never clinical permission; NSA is never read as denial.

## Reversibility
Nothing to revert in the operational path: the bridge is not wired in. Removing `labs/nexa-radar22/` and its test restores the previous tree byte for byte.

## Independent release criteria (all required before any UI exposure)
1. Owner-signed clinical validation of each blocked rule family (77 rules) with grounded sources — not transferred from Radar 2.0/2.1 approvals.
2. Owner homologation of the `char:*` characterisation items and the Radar 2.2 adaptive tracks on the operational UI, on real-device runs.
3. A feature flag that is OFF by default, per-physician, with a documented kill switch and an append-only audit of activation.
4. Data/Audit/preservation/recovery/export impact assessed against `core/schemas/radar22-record.mjs` (covered in Core Lab 1.8; operational wiring is a gap).
5. Gate C stays NO-GO 0/19 (HTTP 423) until the owner decides otherwise.
