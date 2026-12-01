// Self-tests of the SYNTHETIC stub (so a handler failure is attributable to the handler, not the stub).
import { assertEquals, assert } from "./stubs/assert.ts";
import { SYNTH_ANON, SYNTH_SERVICE, SYNTH_URL, World, bindWorld, createClient } from "./stubs/supabase.ts";
import { A, B, E, TOK_A, TOK_B, SYNTH_FIELDS, seedSource } from "./stubs/world.ts";

function fresh() {
  const w = new World();
  bindWorld(w);
  w.tokens.set(TOK_A, { id: A });
  w.tokens.set(TOK_B, { id: B });
  w.caps.set(A, { access_status: "active", clinical_access: true });
  return w;
}
const user = (t: string) => createClient(SYNTH_URL, SYNTH_ANON, { global: { headers: { Authorization: `Bearer ${t}` } } });
const admin = () => createClient(SYNTH_URL, SYNTH_SERVICE, { auth: { persistSession: false } });

Deno.test("stub: auth.getUser resolves known token, rejects unknown", async () => {
  fresh();
  assertEquals((await user(TOK_A).auth.getUser()).data.user?.id, A);
  assert((await user("nope").auth.getUser()).error);
});
Deno.test("stub: get_my_capabilities per user; missing => empty", async () => {
  fresh();
  assertEquals((await user(TOK_A).rpc("get_my_capabilities")).data[0].access_status, "active");
  assertEquals((await user(TOK_B).rpc("get_my_capabilities")).data, []);
  assertEquals((await user(TOK_A).rpc("does_not_exist")).error?.code, "42883");
});
Deno.test("stub RLS: owner sees own consultation, other user sees nothing, admin sees all", async () => {
  const w = fresh();
  seedSource(w);
  const q = (c: any) => c.from("consultation_history").select("id,fields").eq("encounter_id", E).maybeSingle();
  assertEquals((await q(user(TOK_A))).data.fields, SYNTH_FIELDS);
  assertEquals((await q(user(TOK_B))).data, null);
  assert((await q(admin())).data);
});
Deno.test("stub: projection limits columns", async () => {
  const w = fresh();
  seedSource(w);
  const r = await user(TOK_A).from("consultation_history").select("id,encounter_id").eq("encounter_id", E).maybeSingle();
  assertEquals(Object.keys(r.data).sort(), ["encounter_id", "id"]);
});
Deno.test("stub: user client cannot read/insert audit_cases (no policy); admin can; unique => 23505", async () => {
  const w = fresh();
  assert((await user(TOK_A).from("audit_cases").insert({ source_consultation_id: E, snapshot_version: "v" }).select("id").single()).error);
  const row = { source_consultation_id: E, snapshot_version: "v", status: "pending" };
  const ok = await admin().from("audit_cases").insert(row).select("id,status").single();
  assertEquals(ok.error, null);
  assertEquals(ok.data.status, "pending");
  assertEquals((await admin().from("audit_cases").insert(row).select("id").single()).error?.code, "23505");
  assertEquals((await user(TOK_A).from("audit_cases").select("id").eq("source_consultation_id", E).maybeSingle()).data, null);
  assertEquals(w.tables.audit_cases.length, 1);
});
Deno.test("stub: update with eq filters only matching row", async () => {
  const w = fresh();
  await admin().from("audit_cases").insert({ source_consultation_id: E, snapshot_version: "v", status: "audited" }).select("id").single();
  const r = await admin().from("audit_cases").update({ priority: 2 }).eq("source_consultation_id", E).eq("status", "pending").select("id").single();
  assert(r.error);
  assertEquals(w.tables.audit_cases[0].priority, undefined);
});
