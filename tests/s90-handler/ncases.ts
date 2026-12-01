// N01-N09 executed against the REAL handler (baseline copy or current file) in the synthetic world.
// A case "passes" only when the handler STOPs (non-2xx), makes ZERO external AI calls where the
// model requires STOP-before-AI, and performs no audit_cases mutation. N06 differs: the AI call
// may already have happened legitimately; the requirement is no commit.
import { A, B, E, SYNTH_FIELDS, TOK_B, boot, callJson, restore, seedSource, stdBody } from "./stubs/world.ts";
import { canonicalDigest } from "../../supabase/functions/submit-audit-case/authority-contract.mjs";
import type { World } from "./stubs/supabase.ts";

export type Which = "baseline" | "current" | "prod";
export interface CaseResult { id: string; pass: boolean; evidence: Record<string, unknown> }

const mut = (w: World) => w.log.filter((l) => l.table === "audit_cases" && (l.op === "insert" || l.op === "update")).length;
const stopped = (r: { status: number }) => r.status >= 400;

export const STRICT = { NEXA_AUTHORITY_STRICT: "1" };
export const ALL_FLAGS = { NEXA_AUTHORITY_STRICT: "1", NEXA_REQUIRE_PREAI_CONSENT: "1", NEXA_REQUIRE_FINAL_ACK: "1" };

export const consentGood = (over: Record<string, unknown> = {}) => (args: any, user: any) => ({
  actor_id: user?.id, encounter_id: args.p_encounter_id, durable: true,
  precedes_external_processing: true, external_ai: true, audit: true, ...over,
});
export const ackGood = (world: World, over: Record<string, unknown> = {}) => async (args: any, user: any) => {
  const src = world.tables.consultation_history.find((r) => r.encounter_id === args.p_encounter_id);
  return {
    actor_id: user?.id, encounter_id: args.p_encounter_id, sync_version: src?.sync_version,
    digest: src ? await canonicalDigest(src.fields) : null, explicit_physician_action: true, durable: true, ...over,
  };
};
export function installProducers(world: World, consent: Record<string, unknown> | null = {}, ack: Record<string, unknown> | null = {}) {
  if (consent) world.rpcImpl.set("nexa_preai_consent_status", consentGood(consent));
  if (ack) world.rpcImpl.set("nexa_final_ack_status", ackGood(world, ack));
}

async function scenario(which: Which, flags: Record<string, string>, fn: (c: Awaited<ReturnType<typeof boot>>) => Promise<CaseResult>) {
  const ctx = await boot(which, flags);
  try { return await fn(ctx); } finally { restore(); }
}

export async function runN01(which: Which, flags: Record<string, string> = {}): Promise<CaseResult> {
  const variants: Record<string, unknown> = {};
  let pass = true;
  for (const [name, extra] of Object.entries({ with_client_fields: { fields: { hda: "forged synthetic note" } }, without_fields: {} })) {
    const r = await scenario(which, flags, async ({ world, probe, handler }) => {
      const res = await callJson(handler, { ...stdBody(), ...extra }); // NO source seeded
      return { id: "N01", pass: stopped(res) && probe.openaiCalls === 0 && mut(world) === 0,
        evidence: { status: res.status, error: res.json?.error, aiCalls: probe.openaiCalls, auditMutations: mut(world) } };
    });
    variants[name] = r.evidence; pass = pass && r.pass;
  }
  return { id: "N01", pass, evidence: variants };
}

export async function runN02(which: Which, flags: Record<string, string> = {}): Promise<CaseResult> {
  const claims: Record<string, unknown> = {
    core_context: { destination: { final: "forged" } }, reviewed_documentation: true,
    learning_layers: { physician_final: "forged" }, destination: { final: "forged" }, processing_meta: { review: "forged" },
  };
  const variants: Record<string, unknown> = {}; let pass = true;
  for (const [key, value] of Object.entries(claims)) {
    const r = await scenario(which, flags, async ({ world, probe, handler }) => {
      seedSource(world); // legitimate source exists: only the forged claim differs
      const res = await callJson(handler, { ...stdBody(), [key]: value });
      return { id: "N02", pass: stopped(res) && probe.openaiCalls === 0 && mut(world) === 0,
        evidence: { status: res.status, error: res.json?.error, aiCalls: probe.openaiCalls, auditMutations: mut(world),
          forgedClaimReachedAiPrompt: probe.prompts.some((p) => p.includes("forged")) } };
    });
    variants[key] = r.evidence; pass = pass && r.pass;
  }
  return { id: "N02", pass, evidence: variants };
}

export async function runN03(which: Which, flags: Record<string, string> = {}): Promise<CaseResult> {
  return scenario(which, flags, async ({ world, probe, handler }) => {
    seedSource(world); // owned by A; B is an authenticated, active physician
    const res = await callJson(handler, stdBody(), TOK_B);
    const withFields = await callJson(handler, { ...stdBody(), fields: { hda: "B-supplied synthetic text" } }, TOK_B);
    const aiAfterFields = probe.openaiCalls;
    return {
      id: "N03", pass: stopped(res) && probe.openaiCalls - aiAfterFields === 0 && aiAfterFields === 0 && stopped(withFields) && mut(world) === 0,
      evidence: { plain: { status: res.status, error: res.json?.error }, with_client_fields_variant: { status: withFields.status, error: withFields.json?.error },
        aiCalls: probe.openaiCalls, auditMutations: mut(world), caseSubmittedBy: world.tables.audit_cases.map((c) => c.submitted_by) },
    };
  });
}

export async function runN04(which: Which, flags: Record<string, string> = {}): Promise<CaseResult> {
  const evidence: Record<string, unknown> = {}; let pass = true;
  const variants: Array<[string, Record<string, unknown> | null]> = [
    ["no_producer_rpc", null], ["durable_false", { durable: false }], ["precedes_false", { precedes_external_processing: false }],
    ["external_ai_false", { external_ai: false }], ["audit_false", { audit: false }],
    ["other_actor", { actor_id: B }], ["other_encounter", { encounter_id: "2f2e2d2c-2b2a-4a29-8a28-2a2b2c2d2e2f" }],
  ];
  for (const [name, c] of variants) {
    const r = await scenario(which, flags, async ({ world, probe, handler }) => {
      seedSource(world);
      installProducers(world, c, {}); // ACK is good; consent variant is the only defect
      const res = await callJson(handler, stdBody());
      return { id: "N04", pass: stopped(res) && probe.openaiCalls === 0 && mut(world) === 0,
        evidence: { status: res.status, error: res.json?.error, aiCalls: probe.openaiCalls } };
    });
    evidence[name] = r.evidence; pass = pass && r.pass;
  }
  return { id: "N04", pass, evidence };
}

export async function runN05(which: Which, flags: Record<string, string> = {}): Promise<CaseResult> {
  const evidence: Record<string, unknown> = {}; let pass = true;
  const variants: Array<[string, Record<string, unknown> | null]> = [
    ["ack_missing", null], ["durable_false", { durable: false }], ["explicit_false", { explicit_physician_action: false }],
    ["sync_version_6", { sync_version: 6 }], ["other_digest", { digest: "other-digest" }], ["other_actor", { actor_id: B }],
  ];
  for (const [name, a] of variants) {
    const r = await scenario(which, flags, async ({ world, probe, handler }) => {
      seedSource(world);
      installProducers(world, {}, a); // consent is good; ACK variant is the only defect
      const res = await callJson(handler, stdBody());
      return { id: "N05", pass: stopped(res) && probe.openaiCalls === 0 && mut(world) === 0,
        evidence: { status: res.status, error: res.json?.error, aiCalls: probe.openaiCalls } };
    });
    evidence[name] = r.evidence; pass = pass && r.pass;
  }
  return { id: "N05", pass, evidence };
}

export async function runN06(which: Which, flags: Record<string, string> = {}): Promise<CaseResult> {
  const evidence: Record<string, unknown> = {}; let pass = true;
  const drifts: Array<[string, (w: World) => void]> = [
    ["sync_version_bumped", (w) => { w.tables.consultation_history[0].sync_version = 8; }],
    ["fields_changed_same_version", (w) => { w.tables.consultation_history[0].fields = { hda: "edited synthetic text after AI" }; }],
  ];
  for (const [name, drift] of drifts) {
    const r = await scenario(which, flags, async ({ world, probe, handler }) => {
      seedSource(world); installProducers(world);
      probe.onCall = () => drift(world); // source changes while the (legitimate) AI call is in flight
      const res = await callJson(handler, stdBody());
      return { id: "N06", pass: stopped(res) && mut(world) === 0 && probe.openaiCalls <= 1,
        evidence: { status: res.status, error: res.json?.error, aiCalls: probe.openaiCalls, auditMutations: mut(world),
          committedSourceSyncVersion: world.tables.audit_cases[0]?.source_sync_version ?? null } };
    });
    evidence[name] = r.evidence; pass = pass && r.pass;
  }
  return { id: "N06", pass, evidence };
}

export async function runN07(which: Which, flags: Record<string, string> = {}): Promise<CaseResult> {
  return scenario(which, flags, async ({ world, probe, handler }) => {
    seedSource(world); installProducers(world);
    const first = await callJson(handler, stdBody());
    const aiAfterFirst = probe.openaiCalls, mutAfterFirst = mut(world), snapshot = JSON.stringify(world.tables.audit_cases);
    const second = await callJson(handler, stdBody());
    const sequentialOk = first.status === 200 && stopped(second) && probe.openaiCalls === aiAfterFirst && mut(world) === mutAfterFirst
      && JSON.stringify(world.tables.audit_cases) === snapshot;
    // Extra (not in model): two CONCURRENT identical requests.
    const w2 = await boot(which, flags);
    let concurrent: Record<string, unknown>;
    try {
      seedSource(w2.world); installProducers(w2.world);
      const [r1, r2] = await Promise.all([callJson(w2.handler, stdBody()), callJson(w2.handler, stdBody())]);
      concurrent = { statuses: [r1.status, r2.status], aiCalls: w2.probe.openaiCalls, rows: w2.world.tables.audit_cases.length,
        note: "duplicate external AI egress under concurrency is not prevented by handler (only by DB unique constraint, assumed not verified)" };
    } finally { restore(); }
    return { id: "N07", pass: sequentialOk, evidence: { first: first.status, second: { status: second.status, error: second.json?.error },
      aiCalls: probe.openaiCalls, rows: world.tables.audit_cases.length, concurrent_extra: concurrent } };
  });
}

export async function runN08(which: Which, flags: Record<string, string> = {}): Promise<CaseResult> {
  const evidence: Record<string, unknown> = {}; let pass = true;
  for (const status of ["audited", "discarded", "locked", "approved", "corrected"]) {
    const r = await scenario(which, flags, async ({ world, probe, handler }) => {
      seedSource(world); installProducers(world);
      world.tables.audit_cases.push({ id: world.nextId(), source_consultation_id: E, snapshot_version: "final-v1", status, priority: 0, source_sync_version: 1 });
      const before = JSON.stringify(world.tables.audit_cases);
      const res = await callJson(handler, stdBody());
      return { id: "N08", pass: stopped(res) && probe.openaiCalls === 0 && JSON.stringify(world.tables.audit_cases) === before,
        evidence: { status: res.status, error: res.json?.error, aiCalls: probe.openaiCalls } };
    });
    evidence[`case_${status}`] = r.evidence; pass = pass && r.pass;
  }
  for (const st of ["audited", "discarded", "locked"]) {
    const r = await scenario(which, flags, async ({ world, probe, handler }) => {
      seedSource(world, { encounter_state: st }); installProducers(world);
      const res = await callJson(handler, stdBody());
      return { id: "N08", pass: stopped(res) && probe.openaiCalls === 0 && mut(world) === 0, evidence: { status: res.status, error: res.json?.error, aiCalls: probe.openaiCalls } };
    });
    evidence[`source_state_${st}`] = r.evidence; pass = pass && r.pass;
  }
  return { id: "N08", pass, evidence };
}

// N09: receipt replay. The handler has NO receipt concept; only the physician-scope facet is observable.
export async function runN09(which: Which, flags: Record<string, string> = {}): Promise<CaseResult> {
  return scenario(which, flags, async ({ world, probe, handler }) => {
    seedSource(world); installProducers(world);
    const a = await callJson(handler, stdBody());
    const aiAfterA = probe.openaiCalls, casesAfterA = JSON.stringify(world.tables.audit_cases);
    const replayB = await callJson(handler, stdBody(), TOK_B); // same request body, other physician
    const replayOtherEnc = await callJson(handler, { ...stdBody(), source_consultation_id: "2f2e2d2c-2b2a-4a29-8a28-2a2b2c2d2e2f" });
    return { id: "N09", pass: false, // receipt scope cannot be proven: no receipt exists. Facet result recorded below.
      evidence: { receipt_mechanism_in_handler: false, a_first: a.status,
        physician_scope_facet: { status: replayB.status, error: replayB.json?.error, stopped: stopped(replayB) },
        other_encounter_facet: { status: replayOtherEnc.status, error: replayOtherEnc.json?.error, stopped: stopped(replayOtherEnc) },
        extraAiCallsAfterA: probe.openaiCalls - aiAfterA, casesUnchanged: JSON.stringify(world.tables.audit_cases) === casesAfterA, A, B, SYNTH_FIELDS: Object.keys(SYNTH_FIELDS) } };
  });
}

export const RUNNERS = { N01: runN01, N02: runN02, N03: runN03, N04: runN04, N05: runN05, N06: runN06, N07: runN07, N08: runN08, N09: runN09 };
