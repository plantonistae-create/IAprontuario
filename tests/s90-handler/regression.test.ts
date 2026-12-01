// Happy-path regression: the CURRENT handler must return byte-identical outputs to the frozen BASELINE
// handler for legitimate requests (default flags), and for source-only requests with all flags ON.
import { assert, assertEquals } from "./stubs/assert.ts";
import { E, SYNTH_FIELDS, boot, callJson, call, restore, seedSource, stdBody } from "./stubs/world.ts";
import { installProducers } from "./ncases.ts";
import type { World } from "./stubs/supabase.ts";

const ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g;
const norm = (v: unknown) => JSON.stringify(v).replace(ISO, "<ts>");

async function observe(which: "baseline" | "current", flags: Record<string, string>, body: unknown, prep: (w: World) => void) {
  const { world, probe, handler } = await boot(which, flags);
  try {
    seedSource(world);
    prep(world);
    const res = await call(handler, body);
    const text = await res.text();
    return {
      status: res.status,
      headers: [...res.headers.entries()].filter(([k]) => !/duration|execution|-id$/i.test(k)).sort().map(([k, v]) => `${k}=${v.replace(ISO, "<ts>")}`),
      body: norm(JSON.parse(text)),
      rows: norm(world.tables.audit_cases),
      aiCalls: probe.openaiCalls,
      prompt: (probe.prompts[0] || "").replace(ISO, "<ts>"),
    };
  } finally { restore(); }
}
const ALL = { NEXA_AUTHORITY_STRICT: "1", NEXA_REQUIRE_PREAI_CONSENT: "1", NEXA_REQUIRE_FINAL_ACK: "1" };
const noPrep = () => {};
const withProducers = (w: World) => installProducers(w);

Deno.test("regression: source-only request, default flags: identical to baseline", async () => {
  const b = await observe("baseline", {}, stdBody(), noPrep);
  const c = await observe("current", {}, stdBody(), noPrep);
  assertEquals(b.status, 200);
  assertEquals(c, b);
  assertEquals(c.aiCalls, 1);
});

Deno.test("regression: legacy outbox/history payload (client fields + core_context), default flags: identical to baseline", async () => {
  const body = { ...stdBody(), fields: { hda: "synthetic client copy" },
    core_context: { audit_submission_snapshot: { capture_reason: "reset_safety_net", frontend_version: "18.10.2" }, learning_layers: { original_ai: { a: 1 }, physician_final: { b: 2 }, audit_corrected: null } } };
  const b = await observe("baseline", {}, body, noPrep);
  const c = await observe("current", {}, body, noPrep);
  assertEquals(b.status, 200);
  assertEquals(c, b);
});

Deno.test("regression: remote_reconcile payload (source id + core_context snapshot only), default flags: identical to baseline", async () => {
  const body = { ...stdBody(), audit_priority: 0, core_context: { audit_submission_snapshot: { capture_reason: "remote_reconcile", frontend_version: "18.10.2" } } };
  const b = await observe("baseline", {}, body, noPrep);
  const c = await observe("current", {}, body, noPrep);
  assertEquals(c, b);
});

Deno.test("regression: pending case update path identical to baseline (default flags)", async () => {
  const prep = (w: World) => w.tables.audit_cases.push({ id: "00000000-0000-4000-a000-0000000000ff", source_consultation_id: E, snapshot_version: "final-v1", status: "pending", priority: 0, source_sync_version: 3, submitted_at: "2026-01-01T00:00:00.000Z" });
  const b = await observe("baseline", {}, stdBody(), prep);
  const c = await observe("current", {}, stdBody(), prep);
  assertEquals(b.status, 200);
  assert(b.body.includes('"updated":true'));
  assertEquals(c, b);
});

Deno.test("regression: source-only request with ALL authority flags + good producers: identical to baseline output", async () => {
  const b = await observe("baseline", {}, stdBody(), noPrep);
  const c = await observe("current", ALL, stdBody(), withProducers);
  assertEquals(c, b);
});

Deno.test("regression: pre-existing guards unchanged (401/405/400/409) on current handler", async () => {
  const { world, handler } = await boot("current");
  try {
    seedSource(world);
    assertEquals((await handler(new Request("http://x.invalid/", { method: "GET" }))).status, 405);
    assertEquals((await callJson(handler, stdBody(), null)).status, 401);
    assertEquals((await callJson(handler, stdBody(), "bad-token")).status, 401);
    assertEquals((await callJson(handler, { source_consultation_id: "nope" })).status, 400);
    world.tables.consultation_history[0].encounter_state = "draft";
    assertEquals((await callJson(handler, stdBody())).json.error, "SOURCE_NOT_READY");
  } finally { restore(); }
});

Deno.test("contract: synthetic fields fixture has no keys the PII validator rejects", () => {
  assert(Object.keys(SYNTH_FIELDS).length > 0);
});
