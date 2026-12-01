// S91: cross-owner isolation, idempotency under concurrency, and containment proof (unmodified production file).
import { assert, assertEquals } from "./stubs/assert.ts";
import { A, B, E, TOK_A, TOK_B, boot, callJson, restore, seedSource, stdBody } from "./stubs/world.ts";

const rows = (w: any) => w.tables.audit_cases;

Deno.test("CONTAINMENT: unmodified production file returns 423 AUDIT_GATE_C_NO_GO for every request type, before lookup/AI/write", async () => {
  const { world, probe, handler } = await boot("prod");
  try {
    seedSource(world);
    const bodies: Array<[unknown, string | null]> = [
      [stdBody(), TOK_A], [stdBody(), TOK_B], [{ ...stdBody(), fields: { hda: "x" } }, TOK_B], [{}, TOK_A], [stdBody(), null],
      [{ source_consultation_id: "bad" }, TOK_A], [{ ...stdBody(), core_context: { a: 1 } }, TOK_A],
    ];
    for (const [b, t] of bodies) {
      const r = await callJson(handler, b, t);
      assertEquals(r.status, 423);
      assertEquals(r.json, { error: "AUDIT_GATE_C_NO_GO", audit_submitted: false });
    }
    const noJson = await handler(new Request("http://x.invalid/", { method: "POST", headers: { Authorization: "Bearer " + TOK_A }, body: "not json" }));
    assertEquals(noJson.status, 423);
    assertEquals((await handler(new Request("http://x.invalid/", { method: "GET" }))).status, 405);
    assertEquals(probe.openaiCalls, 0);
    assertEquals(world.log.length, 0); // no auth/lookup/rpc/write of any kind
    assertEquals(rows(world).length, 0);
  } finally { restore(); }
});

Deno.test("CONTAINMENT: no env flag or header bypasses the production STOP", async () => {
  const { world, probe, handler } = await boot("prod", { NEXA_AUTHORITY_STRICT: "1", NEXA_AUDIT_SUBMIT_DISABLED: "0", NEXA_AUDIT_GATE_C: "1" });
  try {
    seedSource(world);
    const res = await handler(new Request("http://x.invalid/", { method: "POST", headers: { Authorization: "Bearer " + TOK_A, "x-nexa-gate-c": "ok", "x-bypass": "1" }, body: JSON.stringify(stdBody()) }));
    assertEquals(res.status, 423);
    assertEquals(probe.openaiCalls, 0);
    assertEquals(rows(world).length, 0);
  } finally { restore(); }
});

Deno.test("P0: B with client fields on A's encounter -> 404 SOURCE_NOT_FOUND, 0 AI calls, 0 rows (default flags)", async () => {
  const { world, probe, handler } = await boot("current");
  try {
    seedSource(world);
    const r = await callJson(handler, { ...stdBody(), fields: { hda: "B-supplied synthetic text" }, core_context: { x: 1 } }, TOK_B);
    assertEquals(r.status, 404);
    assertEquals(r.json.error, "SOURCE_NOT_FOUND");
    assertEquals(probe.openaiCalls, 0);
    assertEquals(rows(world).length, 0);
    assertEquals(world.count("insert", "audit_cases"), 0);
    assertEquals(world.count("update", "audit_cases"), 0);
  } finally { restore(); }
});

Deno.test("P0: B vs an existing audit case of A -> rejected, same body, no AI, no mutation", async () => {
  const { world, probe, handler } = await boot("current");
  try {
    seedSource(world);
    assertEquals((await callJson(handler, stdBody(), TOK_A)).status, 200);
    const snap = JSON.stringify(rows(world));
    const ai = probe.openaiCalls;
    const r = await callJson(handler, { ...stdBody(), fields: { hda: "B text" }, audit_priority: 2 }, TOK_B);
    assertEquals(r.status, 404);
    assertEquals(r.json, { error: "SOURCE_NOT_FOUND" });
    assertEquals(probe.openaiCalls, ai);
    assertEquals(JSON.stringify(rows(world)), snap);
  } finally { restore(); }
});

Deno.test("P0: existing case submitted_by someone else is never idempotent/updatable for the caller (no source row at all)", async () => {
  const { world, probe, handler } = await boot("current");
  try {
    world.tables.audit_cases.push({ id: world.nextId(), source_consultation_id: E, snapshot_version: "final-v1", status: "pending", priority: 0, source_sync_version: 0, submitted_by: A });
    const snap = JSON.stringify(rows(world));
    const r = await callJson(handler, { ...stdBody(), fields: { hda: "B text" } }, TOK_B);
    assertEquals(r.status, 404);
    assertEquals(r.json.error, "SOURCE_NOT_FOUND");
    assertEquals(probe.openaiCalls, 0);
    assertEquals(JSON.stringify(rows(world)), snap);
  } finally { restore(); }
});

Deno.test("legit: A on own encounter works (legacy client-fields payload)", async () => {
  const { world, probe, handler } = await boot("current");
  try {
    seedSource(world);
    const r = await callJson(handler, { ...stdBody(), fields: { hda: "client copy" } }, TOK_A);
    assertEquals(r.status, 200);
    assertEquals(rows(world).length, 1);
    assertEquals(rows(world)[0].submitted_by, A);
    assertEquals(probe.openaiCalls, 1);
  } finally { restore(); }
});

Deno.test("legit: client fields for an encounter that does not exist server-side yet still works (outbox path)", async () => {
  const { world, probe, handler } = await boot("current");
  try {
    const r = await callJson(handler, { ...stdBody(), fields: { hda: "Paciente sintetico, dor lombar ha 3 dias." } }, TOK_B);
    assertEquals(r.status, 200);
    assertEquals(rows(world)[0].submitted_by, B);
    assertEquals(probe.openaiCalls, 1);
  } finally { restore(); }
});

Deno.test("concurrency: two identical concurrent requests -> exactly 1 AI call, 1 row; 2nd gets 409", async () => {
  const { world, probe, handler } = await boot("current");
  try {
    seedSource(world);
    const [r1, r2] = await Promise.all([callJson(handler, stdBody()), callJson(handler, stdBody())]);
    assertEquals(probe.openaiCalls, 1);
    assertEquals(rows(world).length, 1);
    assertEquals([r1.status, r2.status].sort(), [200, 409]);
    const r3 = await callJson(handler, stdBody());
    assertEquals(r3.json.error, "ALREADY_SUBMITTED");
    assertEquals(probe.openaiCalls, 1);
  } finally { restore(); }
});

Deno.test("concurrency: key is released after a failed AI call (retry possible)", async () => {
  const { world, handler } = await boot("current");
  try {
    seedSource(world);
    const real = globalThis.fetch;
    globalThis.fetch = (() => Promise.resolve(new Response("x", { status: 500 }))) as typeof fetch;
    assertEquals((await callJson(handler, stdBody())).status, 502);
    globalThis.fetch = real;
    assertEquals((await callJson(handler, stdBody())).status, 200);
  } finally { restore(); }
});

Deno.test("concurrency: different keys are not blocked by each other", async () => {
  const { world, handler } = await boot("current");
  try {
    seedSource(world);
    const [r1, r2] = await Promise.all([callJson(handler, stdBody()), callJson(handler, { ...stdBody(), snapshot_version: "final-v2" })]);
    assertEquals([r1.status, r2.status], [200, 200]);
  } finally { restore(); }
});

Deno.test("lab copy differs from production only by the STOP constant and import paths", async () => {
  const prod = await Deno.readTextFile(new URL("../../supabase/functions/submit-audit-case/index.ts", import.meta.url));
  const lab = await Deno.readTextFile(new URL("./lab/index.lab.ts", import.meta.url));
  assertEquals(prod.split("const auditSubmissionBlockedPendingGateC=true;").length - 1, 1);
  const norm = lab.replace("const auditSubmissionBlockedPendingGateC=false; // LAB COPY ONLY", "const auditSubmissionBlockedPendingGateC=true;")
    .replaceAll('"../../../supabase/functions/submit-audit-case/', '"./').replaceAll('"../../../supabase/functions/_shared/', '"../_shared/');
  assert(norm === prod);
});
