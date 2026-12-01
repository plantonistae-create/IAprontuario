// Data formatters for SFT (chat / instruction JSONL, LoRA/QLoRA). PREPARATION ONLY: produces text, trains nothing.
// Guardrails: only dataset rows from train/validation splits; never the test split; never machine-generated labels; only human/synthetic ground truth.
import { canonicalize, CoreError } from '../lib/util.mjs';

export const TRAINABLE_LABEL_STATUSES = ['synthetic_ground_truth', 'human_core_reviewed'];
export const SFT_TASKS = ['medicacoes', 'alergias', 'hda', 'antecedentes', 'exame_fisico', 'structuring'];
const SYSTEM = 'Voce extrai informacoes de consultas em pt-BR e responde apenas JSON. Dados sinteticos; sem validade clinica.';
const PICK = { structuring: (l) => ({ queixa_principal: l.queixa_principal ?? '', hda: l.hda ?? '', antecedentes: l.antecedentes ?? [], medicacoes: l.medicacoes ?? [], nao_usa: l.nao_usa ?? [], alergias: l.alergias ?? [], exame_fisico: l.exame_fisico ?? [], prescricao: l.prescricao ?? [], exames_solicitados: l.exames_solicitados ?? [] }),
   medicacoes: (l) => ({ medicacoes: l.medicacoes ?? [], nao_usa: l.nao_usa ?? [] }), alergias: (l) => ({ alergias: l.alergias ?? [] }), hda: (l) => ({ queixa_principal: l.queixa_principal ?? '', hda: l.hda ?? '' }),
  antecedentes: (l) => ({ antecedentes: l.antecedentes ?? [] }), exame_fisico: (l) => ({ exame_fisico: l.exame_fisico ?? [] }) };

/** @throws CoreError when the row may not be used for training */
export function assertTrainable(row) {
  if (!row || typeof row !== 'object' || !row.record) throw new CoreError('NOT_A_DATASET_ROW', 'expected a dataset row {split, record_digest, record}');
  if (!['train', 'validation'].includes(row.split)) throw new CoreError('SPLIT_NOT_TRAINABLE', `split ${row.split} is never used for fine-tuning`);
  const r = row.record;
  if (!TRAINABLE_LABEL_STATUSES.includes(r.label_status)) throw new CoreError('LABEL_NOT_TRAINABLE', `label_status ${r.label_status}: provider/machine/physician-only output is not a training label`);
  if (r.label_status === 'synthetic_ground_truth' && r.synthetic !== true) throw new CoreError('SYNTHETIC_LABEL_ON_NON_SYNTHETIC');
  if (!r.labels) throw new CoreError('NO_LABELS');
  return row;
}
/** @param {object} row dataset row @param {string} task @param {'chat'|'instruction'} format */
export function formatExample(row, task, format = 'chat') {
  if (!SFT_TASKS.includes(task)) throw new CoreError('SFT_TASK_UNSUPPORTED', task);
  assertTrainable(row);
  const user = row.record.turns ? row.record.turns.map((t) => `${t.speaker}: ${t.text}`).join('\n') : row.record.text, target = canonicalize(PICK[task](row.record.labels));
  const metadata = { record_digest: row.record_digest, task, split: row.split, synthetic: row.record.synthetic === true };
  return format === 'chat'
    ? { messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }, { role: 'assistant', content: target }], metadata }
    : { instruction: `${SYSTEM} Tarefa: ${task}.`, input: user, output: target, metadata };
}
/** @returns {{jsonl:string, count:number}} fails closed on the first non-trainable row. */
export function formatDataset(rows, { task, format = 'chat' }) {
  const lines = rows.map((r) => canonicalize(formatExample(r, task, format)));
  return { jsonl: lines.join('\n') + (lines.length ? '\n' : ''), count: lines.length };
}
