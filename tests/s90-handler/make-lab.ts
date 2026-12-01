// Builds the LAB-ONLY copy of the production handler used by the harness. The production file is never modified:
// the single STOP constant is textually flipped to false in a generated copy (gitignored). Exactly one match is asserted.
const SRC = new URL("../../supabase/functions/submit-audit-case/index.ts", import.meta.url);
const OUT = new URL("./lab/index.lab.ts", import.meta.url);
const STOP = "const auditSubmissionBlockedPendingGateC=true;";
let s = await Deno.readTextFile(SRC);
const n = s.split(STOP).length - 1;
if (n !== 1) throw new Error(`expected exactly 1 STOP constant, found ${n}`);
s = s.replace(STOP, "const auditSubmissionBlockedPendingGateC=false; // LAB COPY ONLY");
s = s.replaceAll('"./', '"../../../supabase/functions/submit-audit-case/').replaceAll('"../_shared/', '"../../../supabase/functions/_shared/');
await Deno.mkdir(new URL("./lab/", import.meta.url), { recursive: true });
await Deno.writeTextFile(OUT, s);
console.log("lab copy written (STOP flipped, 1 match)");
