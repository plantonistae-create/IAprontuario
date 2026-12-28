import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { capabilityProviderFromEnv, resolveCapability } from "../supabase/functions/_shared/nexa-ai-capability.mjs";
import {
  TEXT_API_CONTRACT, createCoreTextRequest, requestCoreText, resolveCoreTextEndpoint, validateCoreTextResponse,
} from "../supabase/functions/_shared/nexa-core-text-adapter.mjs";
import { reviewMedicationVolume } from "../supabase/functions/_shared/nexa-medication-review.mjs";

const coreUrl = "https://core.example.invalid/v1/text/documentation";
const coreKey = "synthetic-only-core-secret-key";
const transcript = "SYNTHETIC_TRANSCRIPT: Paciente relata tosse.";
const style = "SYNTHETIC_HISTORICAL_EXAMPLE";
const docs = {
  queixa_principal: "Tosse", hda: "Paciente relata tosse. Sem demais queixas.",
  comorbidades: "", antecedentes: "", medicacoes: "", alergias: "", meta_sexo: "INDETERMINADO", meta_idade_anos: "",
};
const assist = { hipotese_diagnostica: "", orientacoes_alta: "", sugestoes_perguntas: "", meta_cid: "" };
const envelope = result => ({ schema_version: TEXT_API_CONTRACT, result });
const payload = createCoreTextRequest({ instructions: "Synthetic instructions", transcript, caseMode: "upper", model: "test-core" });
const coreOptions = { url: coreUrl, apiKey: coreKey, payload };

test("OpenAI stays default and text provider is separately opted in", () => {
  assert.equal(capabilityProviderFromEnv("consultation.processing"), "openai");
  assert.equal(capabilityProviderFromEnv("consultation.processing", n => n === "NEXA_TEXT_PROVIDER" ? "nexa-core" : undefined), "openai");
  assert.equal(resolveCapability("consultation.processing", { provider: "nexa-core" }).adapterVersion, TEXT_API_CONTRACT);
});

test("Core request allowlists its inputs, validates endpoint and keeps credentials in header", async () => {
  const request = createCoreTextRequest({ instructions: "Synthetic instructions", transcript, caseMode: "normal", model: "test-core",
    patient_id: "patient-private", physician_id: "physician-private", encounter_id: "encounter-private", apiKey: coreKey });
  assert.deepEqual(request, { ...payload, case_mode: "normal" });
  for (const url of ["http://example.invalid/path", "https://user:pw@example.invalid/path", "https://example.invalid/path?secret=1", "https://example.invalid/path#secret", "http://localhost:8000/path"]) {
    assert.throws(() => resolveCoreTextEndpoint(url), /URL_INVALID/);
  }
  assert.equal(resolveCoreTextEndpoint("http://localhost:8000/path", true), "http://localhost:8000/path");
  assert.deepEqual(await requestCoreText({ ...coreOptions, fetchImpl: async (url, options) => {
    assert.equal(url, coreUrl);
    assert.equal(options.headers.Authorization, `Bearer ${coreKey}`);
    assert.equal(options.redirect, "error");
    assert.equal(options.body.includes(coreKey), false);
    return Response.json(envelope(docs));
  } }), docs);
});

test("strict documentation rejects extra, missing, wrongly typed, empty and oversized data", async () => {
  assert.deepEqual(validateCoreTextResponse(envelope(docs)), docs);
  const { hda, ...missing } = docs;
  for (const malformed of [envelope({ ...docs, extra: "x" }), envelope(missing), envelope({ ...docs, hda: 1 }), { result: docs }, { ...envelope(docs), extra: true }]) {
    assert.throws(() => validateCoreTextResponse(malformed), /CONTRACT_INVALID/);
  }
  const blank = Object.fromEntries(Object.keys(docs).map(k => [k, " "]));
  assert.throws(() => validateCoreTextResponse(envelope(blank)), /RESPONSE_EMPTY/);
  await assert.rejects(requestCoreText({ ...coreOptions, fetchImpl: async () => new Response(" ") }), /RESPONSE_EMPTY/);
  await assert.rejects(requestCoreText({ ...coreOptions, fetchImpl: async () => new Response("SENSITIVE_INVALID_JSON") }), /INVALID_JSON/);
  await assert.rejects(requestCoreText({ ...coreOptions, fetchImpl: async () => Response.json(envelope({ ...docs, hda: "á".repeat(41000) })) }), /RESPONSE_TOO_LARGE/);
});

test("deadline covers both upstream headers and body, never returns partial text", async () => {
  await assert.rejects(requestCoreText({ ...coreOptions, timeoutMs: 15, fetchImpl: async () => new Promise(() => {}) }), /NEXA_CORE_TEXT_TIMEOUT/);
  await assert.rejects(requestCoreText({ ...coreOptions, timeoutMs: 15, fetchImpl: async (_url, { signal }) => {
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode('{"schema_version":"nexa-core-text-v1",'));
      signal.addEventListener("abort", () => controller.error(new Error(transcript)));
    } }));
  } }), /NEXA_CORE_TEXT_TIMEOUT/);
});

// Run the actual Edge entry point with local, synthetic stubs. No network or Deno installation.
let importId = 0;
async function runHandler(t, env, request, upstream) {
  const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === "npm:@supabase/supabase-js@2.111.0") {
      return { url: "data:text/javascript,export const createClient=()=>({auth:{getUser:async()=>({data:{user:{id:'synthetic-user'}}})},rpc:async()=>globalThis.__capTeste||{data:[{access_status:'active',clinical_access:true}],error:null}})", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  } });
  t.after(() => hooks.deregister());
  let handler;
  const settings = { SUPABASE_URL: "https://db.example.invalid", SUPABASE_ANON_KEY: "synthetic-anon", OPENAI_API_KEY: "synthetic-openai-key", ...env };
  const previousDeno = globalThis.Deno;
  globalThis.Deno = { env: { get: name => settings[name] }, serve: fn => { handler = fn; } };
  t.after(() => { if (previousDeno === undefined) delete globalThis.Deno; else globalThis.Deno = previousDeno; });
  const calls = [], logs = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    return upstream(url, options);
  });
  for (const level of ["info", "warn", "error", "log"]) t.mock.method(console, level, (...args) => logs.push(args));
  await import(`../supabase/functions/process-consultation/index.ts?test=${++importId}`);
  const response = await handler(request);
  return { response, calls, logs };
}

const flag = { NEXA_TEXT_PROVIDER: "nexa-core", NEXA_CORE_TEXT_URL: coreUrl, NEXA_CORE_API_KEY: coreKey, NEXA_CORE_TEXT_MODEL: "test-core" };
const headers = { authorization: "Bearer synthetic-user-token", origin: "https://plantonistae-create.github.io", "x-nexa-encounter-id": "synthetic-encounter" };
function audioRequest() {
  const body = new FormData();
  body.set("audio", new File(["synthetic audio bytes"], "synthetic.webm"));
  body.set("style_examples", JSON.stringify([{ hda: style }]));
  return new Request("https://edge.example.invalid", { method: "POST", headers, body });
}
function diarizedRequest() {
  return new Request("https://edge.example.invalid", { method: "POST", headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ segments: [{ speaker: "A", start: 0, end: 1, text: transcript }], style_examples: [{ hda: style }], patient_id: "synthetic-patient" }) });
}
const transcriptionUrl = "https://api.openai.com/v1/audio/transcriptions";
const responseUrl = "https://api.openai.com/v1/responses";
const transcribed = () => Response.json({ text: transcript, usage: { seconds: 1 } });
const structured = value => Response.json({ output_text: JSON.stringify(value), usage: { input_tokens: 2, output_tokens: 1 } });

test("actual default route keeps legacy body, stages, style and OpenAI calls even with Core credentials", async t => {
  let structureCalls = 0;
  const { response, calls } = await runHandler(t, { ...flag, NEXA_TEXT_PROVIDER: undefined }, audioRequest(), async url => {
    if (url === transcriptionUrl) return transcribed();
    if (url === responseUrl) return structured(++structureCalls === 1 ? docs : assist);
    assert.fail("Unexpected upstream");
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-nexa-provider"), "openai");
  assert.deepEqual(calls.map(c => c.url), [transcriptionUrl, responseUrl, responseUrl]);
  assert.ok(calls[1].options.body.includes(style));
  assert.equal(await response.text(), JSON.stringify({ fields: { ...docs, ...assist },
    medication_review: reviewMedicationVolume(transcript, docs.medicacoes), assessment_source: "model_extracted_unverified",
    provider: "openai", model: "gpt-4o-transcribe + gpt-5.6-terra + gpt-5.6-terra",
    stages: ["transcription", "documentation", "clinical_assistance"], pipeline_version: "2026-09-02-v3.3.3-ps-antecedentes-dor-febre",
    style_source: "physician_saved", style_example_count: 1 }));
});

test("incomplete or invalid Core configuration returns 503 before any provider call", async t => {
  const { response, calls } = await runHandler(t, { ...flag, NEXA_CORE_API_KEY: undefined }, audioRequest(), async () => assert.fail("Unexpected upstream"));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "NEXA_CORE_TEXT_AUTH_NOT_CONFIGURED", retryable: true });
  assert.deepEqual(calls, []);
});

test("Core writes only documentation with ordinary transcription, no historical examples or clinical logs", async t => {
  const { response, calls, logs } = await runHandler(t, flag, audioRequest(), async url => {
    if (url === transcriptionUrl) return transcribed();
    if (url === coreUrl) return Response.json(envelope(docs));
    assert.fail("Unexpected upstream");
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-nexa-provider"), "nexa-core");
  assert.deepEqual(calls.map(c => c.url), [transcriptionUrl, coreUrl]);
  const body = await response.json();
  assert.deepEqual(body.fields, { ...docs, ...assist });
  assert.deepEqual(body.stages, ["transcription", "documentation"]);
  assert.equal(body.style_example_count, 0);
  assert.equal(body.style_source, "none");
  const sent = JSON.parse(calls[1].options.body);
  assert.equal(sent.transcript, transcript);
  assert.match(sent.instructions, /ETAPA 1 — DOCUMENTAÇÃO CLÍNICA/);
  for (const sensitive of [style, coreKey, "synthetic-encounter", "synthetic-user-token"]) assert.ok(!calls[1].options.body.includes(sensitive));
  assert.match(JSON.stringify(logs), /final.transcription/);
  assert.match(JSON.stringify(logs), /nexa-core/);
  for (const sensitive of [transcript, style, docs.hda, coreKey, "synthetic-encounter", "synthetic-user-token"]) assert.ok(!JSON.stringify(logs).includes(sensitive));
});

test("Core failure on existing diarized text never calls OpenAI and returns retryable sanitized error", async t => {
  const { response, calls, logs } = await runHandler(t, flag, diarizedRequest(), async () => { throw new Error(`${transcript} ${coreKey}`); });
  assert.deepEqual(calls.map(c => c.url), [coreUrl]);
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "NEXA_CORE_TEXT_UPSTREAM_FAILED", retryable: true });
  const logged = JSON.stringify(logs);
  assert.match(logged, /NEXA_CORE_TEXT_UPSTREAM_FAILED/);
  for (const sensitive of [transcript, coreKey, style, "synthetic-patient", "synthetic-encounter"]) assert.ok(!logged.includes(sensitive));
});

test("Core failure after audio transcription never calls OpenAI structured endpoints", async t => {
  const { response, calls, logs } = await runHandler(t, flag, audioRequest(), async url => {
    if (url === transcriptionUrl) return transcribed();
    if (url === coreUrl) return Response.json(envelope({ ...docs, meta_cid: "SYNTHETIC_INVALID_FIELD" }));
    assert.fail("Unexpected upstream");
  });
  assert.deepEqual(calls.map(c => c.url), [transcriptionUrl, coreUrl]);
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "NEXA_CORE_TEXT_CONTRACT_INVALID", retryable: true });
  assert.ok(!JSON.stringify(logs).includes("SYNTHETIC_INVALID_FIELD"));
});

test("Core handles existing diarized text without audio or OpenAI credentials", async t => {
  const { response, calls } = await runHandler(t, { ...flag, OPENAI_API_KEY: undefined }, diarizedRequest(), async () => Response.json(envelope(docs)));
  assert.equal(response.status, 200);
  assert.deepEqual(calls.map(c => c.url), [coreUrl]);
  const body = await response.json();
  assert.deepEqual(body.fields, { ...docs, ...assist });
  assert.deepEqual(body.stages, ["diarization_auto", "documentation"]);
  assert.equal(body.model, "test-core");
});

test("Core keeps Gemini audio transcription when Gemini is the legacy audio provider", async t => {
  const geminiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent";
  const { response, calls } = await runHandler(t, { ...flag, AI_PROVIDER: "gemini", GEMINI_API_KEY: "synthetic-gemini-key" }, audioRequest(), async url => {
    if (url === geminiUrl) return Response.json({ candidates: [{ content: { parts: [{ text: transcript }] } }] });
    if (url === coreUrl) return Response.json(envelope(docs));
    assert.fail("Unexpected upstream");
  });
  assert.equal(response.status, 200);
  assert.deepEqual(calls.map(c => c.url), [geminiUrl, coreUrl]);
  assert.match(calls[0].options.body, /Transcreva fielmente/);
  const body = await response.json();
  assert.deepEqual(body.fields, { ...docs, ...assist });
  assert.deepEqual(body.stages, ["transcription", "documentation"]);
  assert.equal(body.model, "gemini-3.6-flash + test-core");
});

test("AI_PROVIDER alone cannot activate Core documentation", async t => {
  const { response, calls } = await runHandler(t, { AI_PROVIDER: "nexa-core" }, audioRequest(), async () => assert.fail("Unexpected upstream"));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "UNSUPPORTED_PROVIDER" });
  assert.deepEqual(calls, []);
});

test("Core must be independently approved by the existing Gate C provider allowlist", async t => {
  const { response, calls } = await runHandler(t, { ...flag, NEXA_ASSIST_GATE: "v515-assistance-enabled", NEXA_ASSIST_APPROVED_PROVIDERS: "openai" }, audioRequest(), async () => assert.fail("Unexpected upstream"));
  assert.equal(response.status, 423);
  assert.deepEqual(await response.json(), { error: "ASSIST_PROVIDER_NOT_APPROVED", external_ai_authorized: false });
  assert.deepEqual(calls, []);
});

test("Gate C hard stop still wins over Core configuration", async t => {
  const { response, calls } = await runHandler(t, { NEXA_TEXT_PROVIDER: "nexa-core", NEXA_ASSIST_GATE: "hard-stop" }, audioRequest(), async () => assert.fail("Unexpected upstream"));
  assert.equal(response.status, 423);
  assert.deepEqual(await response.json(), { error: "P0_PRE_EGRESS_GATE_C_NO_GO", external_ai_authorized: false });
  assert.deepEqual(calls, []);
});

for (const [nome, cap, status, code] of [
  ["conta suspensa", { data: [{ access_status: "suspended", clinical_access: true }], error: null }, 403, "CLINICAL_ACCESS_REQUIRED"],
  ["sem acesso clínico", { data: [{ access_status: "active", clinical_access: false }], error: null }, 403, "CLINICAL_ACCESS_REQUIRED"],
  ["sem perfil", { data: [], error: null }, 403, "CLINICAL_ACCESS_REQUIRED"],
  ["conferência fora do ar", { data: null, error: { message: "x" } }, 503, "CAPABILITY_CHECK_FAILED"],
]) test(`login válido com ${nome} não gera chamada paga`, async t => {
  globalThis.__capTeste = cap; t.after(() => { delete globalThis.__capTeste; });
  const { response, calls } = await runHandler(t, {}, audioRequest(), transcribed);
  assert.equal(response.status, status); assert.equal((await response.json()).code, code); assert.equal(calls.length, 0);
});
