// Gate for LEGACY tests that evaluate the consumed frozen split (kept, not deleted). They are SKIPPED in the ordinary suite and run only when the owner explicitly enables protected evaluation.
// The ordinary suite uses devDiverse(): train+validation only (same shape as loadDiverse minus the consumed split).
import { loadDev } from '../../core/dev/dev-data.mjs';
export const PROTECTED_EVAL_ENABLED = process.env.NEXA_PROTECTED_EVAL === 'owner-authorized';
export const protectedOpts = PROTECTED_EVAL_ENABLED ? {} : { skip: 'executes the consumed frozen split: owner-only (set NEXA_PROTECTED_EVAL=owner-authorized)' };
export function devDiverse() { const d = loadDev(), records = [...d.train, ...d.validation]; return { records, goldById: d.goldById, gold: records.map((r) => d.goldById.get(r.record_id)) }; }
