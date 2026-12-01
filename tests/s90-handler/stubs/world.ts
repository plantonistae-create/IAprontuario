// Harness: synthetic world + AI counter stub + handler loader. 100% local, no network.
import { SYNTH_ANON, SYNTH_SERVICE, SYNTH_URL, World, bindWorld } from "./supabase.ts";
import { takeHandler } from "./serve.ts";

export const A = "aaaaaaaa-0000-4000-8000-000000000001";
export const B = "bbbbbbbb-0000-4000-8000-000000000002";
// Hex letters on purpose: numeric-only UUID segments trip the handler PHONE regex (see doc finding F4).
export const E = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
export const TOK_A = "synthetic-token-A";
export const TOK_B = "synthetic-token-B";

export const HANDLERS = {
  baseline: new URL("../baseline/index.baseline.ts", import.meta.url).href,
  current: new URL("../../../supabase/functions/submit-audit-case/index.ts", import.meta.url).href,
};

export interface AiProbe {
  openaiCalls: number;
  blockedCalls: string[];
  prompts: string[];
  onCall?: () => void;
}

const FLAG_ENV = ["NEXA_AUTHORITY_STRICT", "NEXA_REQUIRE_PREAI_CONSENT", "NEXA_REQUIRE_FINAL_ACK"];
const realFetch = globalThis.fetch;
let counter = 0;

export async function boot(which: keyof typeof HANDLERS, flags: Record<string, string> = {}) {
  const world = new World();
  bindWorld(world);
  const probe: AiProbe = { openaiCalls: 0, blockedCalls: [], prompts: [] };
  Deno.env.set("SUPABASE_URL", SYNTH_URL);
  Deno.env.set("SUPABASE_ANON_KEY", SYNTH_ANON);
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SYNTH_SERVICE);
  Deno.env.set("OPENAI_API_KEY", "synthetic-openai-key");
  Deno.env.set("ALLOWED_ORIGIN", "http://localhost.invalid");
  for (const f of FLAG_ENV) Deno.env.delete(f);
  for (const [k, v] of Object.entries(flags)) Deno.env.set(k, v);

  // The ONLY outbound path the handler has is fetch(api.openai.com). Count it, never send it.
  globalThis.fetch = ((input: any, init?: any) => {
    const url = String(typeof input === "string" ? input : input?.url || input);
    if (!url.startsWith("https://api.openai.com/v1/responses")) {
      probe.blockedCalls.push(url);
      return Promise.reject(new Error("synthetic harness: network blocked " + url));
    }
    probe.openaiCalls++;
    const prompt = JSON.parse(String(init?.body || "{}")).input as string;
    probe.prompts.push(prompt);
    probe.onCall?.();
    const entrada = prompt.slice(prompt.indexOf("Entrada: ") + "Entrada: ".length);
    return Promise.resolve(new Response(JSON.stringify({ output_text: entrada }), { status: 200 }));
  }) as typeof fetch;

  world.tokens.set(TOK_A, { id: A });
  world.tokens.set(TOK_B, { id: B });
  const cap = { access_status: "active", clinical_access: true };
  world.caps.set(A, cap);
  world.caps.set(B, cap);

  await import(`${HANDLERS[which]}?boot=${++counter}`);
  const handler = takeHandler();
  return { world, probe, handler };
}

export function restore() {
  globalThis.fetch = realFetch;
  for (const f of FLAG_ENV) Deno.env.delete(f);
}

export const SYNTH_FIELDS = Object.freeze({
  hda: "Paciente sintetico, dor lombar ha 3 dias, sem sinais de alarme.",
  conduta: "Analgesia simples e retorno se piora.",
});

export function seedSource(world: World, over: Record<string, any> = {}) {
  const row = {
    id: world.nextId(),
    encounter_id: E,
    user_id: A,
    fields: { ...SYNTH_FIELDS },
    encounter_state: "ready_for_audit",
    audit_priority: 1,
    updated_at: "2026-01-01T10:00:00.000Z",
    sync_version: 7,
    processing_meta: {},
    protocol_usage: [],
    ...over,
  };
  world.tables.consultation_history.push(row);
  return row;
}

export function call(handler: (r: Request) => Response | Promise<Response>, body: unknown, token: string | null = TOK_A) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return handler(new Request("http://synthetic.invalid/submit-audit-case", { method: "POST", headers, body: JSON.stringify(body) }));
}

export async function callJson(handler: (r: Request) => Response | Promise<Response>, body: unknown, token: string | null = TOK_A) {
  const res = await call(handler, body, token);
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* keep null */ }
  return { status: res.status, json };
}

export const stdBody = () => ({ source_consultation_id: E, snapshot_version: "final-v1" });
