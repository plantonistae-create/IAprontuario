// Loader for the checked-in diverse fixtures (records + gold sidecar) with digest verification.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseJsonl, sha256, CoreError } from '../../lib/util.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const DIVERSE_DIR = here;
export function loadDiverse({ verify = true } = {}) {
  const a = readFileSync(join(here, 'diverse-consultations.jsonl'), 'utf8'), b = readFileSync(join(here, 'diverse-gold.jsonl'), 'utf8');
  if (verify) {
    const pins = Object.fromEntries(readFileSync(join(here, 'diverse-consultations.sha256'), 'utf8').trim().split('\n').map((l) => l.split(/\s+/).reverse()));
    if (pins['diverse-consultations.jsonl'] !== sha256(a) || pins['diverse-gold.jsonl'] !== sha256(b)) throw new CoreError('DIVERSE_DIGEST_MISMATCH', 'diverse fixtures differ from pinned digests');
  }
  const records = parseJsonl(a), gold = parseJsonl(b);
  return { records, gold, goldById: new Map(gold.map((g) => [g.record_id, g])), digests: { records: sha256(a), gold: sha256(b) } };
}
