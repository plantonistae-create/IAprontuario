import { createClient } from "npm:@supabase/supabase-js@2.111.0";
import { createEfficiencyHandler } from "./handler.mjs";

const url = Deno.env.get("SUPABASE_URL");
const anon = Deno.env.get("SUPABASE_ANON_KEY");
const allowedOrigin = Deno.env.get("ALLOWED_ORIGIN") || "https://plantonistae-create.github.io";
if (!url || !anon) throw new Error("EFFICIENCY_CONFIG_REQUIRED");

Deno.serve(createEfficiencyHandler({
  allowedOrigin,
  sessionClient: (authorization: string) => createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  }),
}));
