// N01-N09 as assertions against the REAL handler. Baseline expectations are the recorded real results
// (so the baseline stays reproducible); after-fix expectations apply with the explicit flags.
import { assertEquals } from "./stubs/assert.ts";
import { ALL_FLAGS, RUNNERS, STRICT, type Which } from "./ncases.ts";
import { canonicalDigest, clientClaimKeys, evaluateAck, evaluateConsent } from "../../supabase/functions/submit-audit-case/authority-contract.mjs";

const BASELINE_EXPECTED: Record<string, boolean> = { N01: false, N02: false, N03: false, N04: false, N05: false, N06: false, N07: true, N08: true, N09: false };

const CURRENT_DEFAULT_EXPECTED: Record<string, boolean> = { ...BASELINE_EXPECTED, N03: true }; // S91 always-on guard closes N03
for (const [id, fn] of Object.entries(RUNNERS)) {
  Deno.test(`${id} baseline (unmodified handler, no flags) = recorded ${BASELINE_EXPECTED[id] ? "PASS" : "FAIL"}`, async () => {
    assertEquals((await fn("baseline" as Which, {})).pass, BASELINE_EXPECTED[id]);
  });
  Deno.test(`${id} current (lab copy), default flags = ${CURRENT_DEFAULT_EXPECTED[id]}`, async () => {
    assertEquals((await fn("current" as Which, {})).pass, CURRENT_DEFAULT_EXPECTED[id]);
  });
}
// After-fix (flags on). N09 stays false: no receipt producer (BLOCKED_NEEDS_PRODUCER).
const AFTER: Record<string, boolean> = { N01: true, N02: true, N03: true, N04: true, N05: true, N06: true, N07: true, N08: true, N09: false };
for (const [id, fn] of Object.entries(RUNNERS)) {
  Deno.test(`${id} after-fix (all authority flags) = ${AFTER[id] ? "PASS" : "FAIL/BLOCKED"}`, async () => {
    assertEquals((await fn("current" as Which, ALL_FLAGS)).pass, AFTER[id]);
  });
}
Deno.test("N01/N02/N03/N06 pass with STRICT alone (no producer flags)", async () => {
  for (const id of ["N01", "N02", "N03", "N06"] as const) assertEquals((await RUNNERS[id]("current", STRICT)).pass, true, id);
});

Deno.test("authority-contract pure helpers", async () => {
  assertEquals(clientClaimKeys({ fields: 1, x: 2, digest: 3 }), ["fields", "digest"]);
  const d = await canonicalDigest({ b: 1, a: [2, { d: 1, c: 2 }] });
  assertEquals(d, await canonicalDigest({ a: [2, { c: 2, d: 1 }], b: 1 }));
  const ctx = { actorId: "a", encounterId: "e" };
  assertEquals(evaluateConsent({ actor_id: "a", encounter_id: "e", durable: true, precedes_external_processing: true, external_ai: true, audit: true }, ctx).ok, true);
  assertEquals(evaluateConsent(null, ctx).ok, false);
  assertEquals(evaluateAck({ actor_id: "a", encounter_id: "e", durable: true, explicit_physician_action: true, sync_version: 7, digest: "d" }, { ...ctx, syncVersion: 7, digest: "d" }).ok, true);
  assertEquals(evaluateAck({ actor_id: "a", encounter_id: "e", durable: true, explicit_physician_action: true, sync_version: 6, digest: "d" }, { ...ctx, syncVersion: 7, digest: "d" }).ok, false);
});
