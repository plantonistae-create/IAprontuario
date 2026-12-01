// Usage: deno run ... run-ncases.ts <baseline|current> [flagsJson]   -> prints JSON of N01-N09 results.
import { RUNNERS, type Which } from "./ncases.ts";

const which = (Deno.args[0] || "baseline") as Which;
const flags = JSON.parse(Deno.args[1] || "{}");
const out: Record<string, unknown> = {};
for (const [id, fn] of Object.entries(RUNNERS)) out[id] = await fn(which, flags);
console.log("@@RESULT@@" + JSON.stringify({ handler: which, flags, results: out }));
