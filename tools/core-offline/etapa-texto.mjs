import { readFileSync, writeFileSync } from 'node:fs';
import { ajustar, revisar } from '../core-texto-local/ajustar.mjs';
import { normalizeHdaSource } from '../../supabase/functions/_shared/nexa-hda-source-guard.mjs';
import { reviewMedicationVolume } from '../../supabase/functions/_shared/nexa-medication-review.mjs';
import { TEXT_API_CONTRACT, validateCoreTextResponse } from '../../supabase/functions/_shared/nexa-core-text-adapter.mjs';

const [modo, entrada, fala, saida] = process.argv.slice(2);
const docs = validateCoreTextResponse(JSON.parse(readFileSync(entrada, 'utf8')));
const texto = readFileSync(fala, 'utf8');
let resultado;
if (modo === 'ajustar') {
  resultado = { schema_version: TEXT_API_CONTRACT, result: normalizeHdaSource(ajustar(docs, texto), texto) };
  validateCoreTextResponse(resultado);
} else if (modo === 'revisar') {
  resultado = { avisos: revisar(docs, texto), medication_review: reviewMedicationVolume(texto, docs.medicacoes) };
} else {
  throw new Error('Etapa desconhecida.');
}
writeFileSync(saida, JSON.stringify(resultado));
