// DEVELOPMENT data access for S8.0: ONLY the train and validation splits are ever returned. This module never exposes, counts or digests the held-out split.
// (The frozen split is read by exactly one script: core/frozen/run-frozen-once.mjs. tests/core/frozen.test.mjs enforces that no other module touches it.)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadDiverse } from '../fixtures/diverse/load.mjs';

const manifestPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'diverse', 'splits-manifest.json');
/** @returns {{train:object[], validation:object[], goldById:Map<string,object>, ids:{train:string[], validation:string[]}}} */
export function loadDev() {
  const D = loadDiverse(), M = JSON.parse(readFileSync(manifestPath, 'utf8')), sets = { train: new Set(M.splits.train), validation: new Set(M.splits.validation) };
  const pick = (s) => D.records.filter((r) => sets[s].has(r.record_id));
  const train = pick('train'), validation = pick('validation'), goldById = new Map([...train, ...validation].map((r) => [r.record_id, D.goldById.get(r.record_id)]));
  return { train, validation, goldById, ids: { train: [...sets.train].sort(), validation: [...sets.validation].sort() } };
}
