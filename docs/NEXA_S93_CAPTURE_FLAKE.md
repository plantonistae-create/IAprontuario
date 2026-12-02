# S9.3 — intermittent "marker E captured" in `nexa-s91-encrypted-queue.e2e.cjs`

Status: LAB evidence only (Chromium + WebKit emulated, synthetic microphone, synthetic data, no hosted call). Not Safari-app / iOS / Android evidence.

## Cause (demonstrated, test-side)

`page.waitForFunction(async predicate)` does not await the predicate on Playwright 1.62.1: the returned Promise is truthy, so the wait resolves at once.
Minimal check: `waitForFunction(async()=>false,null,{timeout:1500})` resolved in 9 ms; the same with a synchronous `()=>false` timed out.
Every "wait for the queue" in the test (`waitLocal`, and the wait for kinds + R + E in the decrypted API) was therefore a no-op.

Marker E is the physician edit typed in `exame_fisico`. Its `physician_edit` capture record is not written on typing: `index.html` writes it on `nexa:encounter-synced` (server-confirmed autosave), about 215 ms (Chromium) / 260 ms (WebKit) after the edit.
When the test read `events(owner)` before that, the record did not exist yet and the assertion failed. The assertion order, not the product, decided pass or fail.

## Evidence

Product-side instrumentation (temporary, reverted): every `record()` call was logged with its return value.

| Run set | Runs | Fail | Marker E `record()` call at assertion time | `record()` returned false | Dropped events |
| --- | --- | --- | --- | --- | --- |
| Chromium, instrumented, original test | 25 | 4 | not yet made in 4/4 failing runs | 0 (every call returned true) | 0 |

Clean original test (before), 20 runs per browser, Chromium and WebKit run concurrently: Chromium 8 fail / 12 pass (all 8: "marker E is captured"), WebKit 0 fail / 20 pass.
Earlier single runs on the candidate failed in 3 of 8 runs; the rate depends on load and on which side of ~200 ms the read lands.

After the fix (same conditions): Chromium 20/20, WebKit 20/20.

Per-marker accounting after the fix (temporary diagnostic, 10 Chromium + 10 WebKit runs, all green):

| Marker | Expected events | Visible in decrypted API at wait | Raw encrypted rows total | Recovered after reload |
| --- | --- | --- | --- | --- |
| H (HDA) | 1 | 1 | 23 (24 in 2 WebKit runs) | 1 |
| T (transcript) | 1 | 1 | same | 1 |
| R (Radar answer) | >=1 | 3 Chromium / 2 WebKit | same | same as visible |
| E (physician edit) | >=1 | 1 (2 in 2 WebKit runs) | same | same as visible |

E was never 0 in any run once the test waited for the real condition (latency edit to queue about 215-263 ms). The 2 WebKit runs with E=2 carry one extra `physician_edit` containing E (cause not investigated): over-capture, not loss. Raw encrypted rows equal decrypted events in every run and no marker appears in clear in the queue DB or the vault DB.

## Was a real loss possible?

Not demonstrated by this flake: in all instrumented failing runs the edit was in the local autosave record (`waitLocal` semantics) and the capture record was merely not yet written; every later `record()` call returned true, nothing was refused, deduplicated or skipped.
Design caveat (unchanged, not a regression): the `physician_edit` capture event is tied to the server-confirmed autosave or the explicit review action. If the tab were killed between the edit and that sync (~200 ms plus network), the edit exists in the local working record but its capture event does not. No clinical text is lost from the working record; the revision history entry would be. This is recorded here, not changed in this round.

## Change

- `tests/nexa-s91-encrypted-queue.e2e.cjs`, `tests/nexa-local-export.e2e.cjs`, `tests/nexa-s91-transcript.e2e.cjs`: `waitAsync(p, fn, arg, {timeout})` polls the real condition from Node (the same no-op pattern existed in all three, 8 call sites). No assertion removed, no timeout raised.
- Product code unchanged for the flake.

## Codex commits (Task 2)

- `9295d74` "Report capture records refused by the size limit": applied on the AES-GCM queue. Limit (200000 chars) kept; refused record sets `captureStorageFailed` / `storage_failed` (reason `CAPTURE_RECORD_TOO_LARGE`); rows already persisted untouched. Unit test added (red before, green after).
- `02c91ea` "Exercise explicit audio and synthetic import in integrated fixtures": already present semantically in `a92cfb37` (audio opt-in `setChecked`, `syntheticLab:true` import), skipped.
