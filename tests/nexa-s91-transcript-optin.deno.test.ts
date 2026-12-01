// S9.1 — hosted-equivalent behavior of process-consultation's transcript opt-in (NO network, NO provider, stubs only).
// The real function file is read as text; ONLY its pure helpers (ALLOWED_ORIGIN, cors, shapeResult) are sliced out and imported, so the test exercises the deployed code, not a copy.
// Run: deno test --allow-read --allow-write --allow-env tests/nexa-s91-transcript-optin.deno.test.ts
import assert from "node:assert/strict";
const assertEquals = (a: unknown, b: unknown) => assert.deepEqual(a, b), assertStrictEquals = (a: unknown, b: unknown) => assert.equal(a, b);

const src = await Deno.readTextFile(new URL("../supabase/functions/process-consultation/index.ts", import.meta.url));
const cut = (from: string, to: string) => { const i = src.indexOf(from), j = src.indexOf(to, i); if (i < 0 || j < 0) throw new Error("slice marker missing: " + from); return src.slice(i, j); };
const mod = cut("function shapeResult", "function adminSecretKey") + "\n" + cut("const ALLOWED_ORIGIN", "function json(") + "\nexport { shapeResult, cors, ALLOWED_ORIGIN };\n";
Deno.env.set("ALLOWED_ORIGIN", "https://plantonistae-create.github.io");
const f = await Deno.makeTempFile({ suffix: ".ts" }); await Deno.writeTextFile(f, mod);
const { shapeResult, cors } = await import("file://" + f);

const result = { fields: { hda: "x" }, provider: "openai", model: "m", final_transcript: "Paciente refere cefaleia." };
const mk = (h: Record<string, string> = {}) => new Request("https://f.test/", { method: "POST", headers: { origin: "https://plantonistae-create.github.io", ...h } });

Deno.test("default response never carries the transcript (header absent)", () => {
  const out = shapeResult(mk(), { ...result }, "server_transcription");
  assertEquals(JSON.stringify(out), JSON.stringify({ fields: result.fields, provider: "openai", model: "m" }));
});
Deno.test("header value other than exactly '1' is not an opt-in", () => {
  for (const v of ["0", "true", "", "2"]) assert(!("transcript" in shapeResult(mk({ "x-nexa-capture-transcript": v }), { ...result }, "server_transcription")), v);
});
Deno.test("header '1' returns transcript + source, never a training label; other fields unchanged", () => {
  const out = shapeResult(mk({ "x-nexa-capture-transcript": "1" }), { ...result }, "server_transcription");
  assertEquals(out.transcript, "Paciente refere cefaleia."); assertEquals(out.transcript_source, "server_transcription"); assertStrictEquals(out.transcript_is_training_label, false);
  assertEquals(out.fields, result.fields); assertEquals(out.model, "m"); assert(!("final_transcript" in out));
  assertEquals(shapeResult(mk({ "x-nexa-capture-transcript": "1" }), { ...result }, "physician_confirmed_segments").transcript_source, "physician_confirmed_segments");
});
Deno.test("opt-in with no transcript produced returns the default shape; transcript capped at 150000", () => {
  assert(!("transcript" in shapeResult(mk({ "x-nexa-capture-transcript": "1" }), { fields: {}, final_transcript: "" }, "server_transcription")));
  assertEquals(shapeResult(mk({ "x-nexa-capture-transcript": "1" }), { fields: {}, final_transcript: "a".repeat(200000) }, "server_transcription").transcript.length, 150000);
});
Deno.test("CORS: the header is allow-listed by name only (no wildcard), single allowed origin, no credentials", () => {
  const h = cors(mk()) as Record<string, string>;
  assertEquals(h["Access-Control-Allow-Headers"], "authorization, apikey, content-type, x-nexa-encounter-id, x-nexa-capture-transcript");
  assert(!h["Access-Control-Allow-Headers"].includes("*"));
  assertEquals(h["Access-Control-Allow-Origin"], "https://plantonistae-create.github.io");
  assertEquals((cors(new Request("https://f.test/", { headers: { origin: "https://evil.example" } })) as Record<string, string>)["Access-Control-Allow-Origin"], "");
  assert(!("Access-Control-Allow-Credentials" in h));
});
