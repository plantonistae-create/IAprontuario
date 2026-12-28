import { randomUUID } from 'node:crypto';
import { writeFileSync, linkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { criarGuarda, PASTA_PADRAO } from '../../core-licoes/guarda.mjs';
import { VOICE_TEST_FIELDS, VOICE_TEST_VERSION, OFFLINE_PIPELINE_VERSION, FACTS_AUDIT_VERSION, VoiceTestSchema } from '../../../core/schemas/radar-record.mjs';
import { assertValid } from '../../../core/schemas/engine.mjs';

export { PASTA_PADRAO };
export const NOTAS = ['certo', 'faltou', 'errado'];

export function registroNotas(notas, tempos, somenteTexto, whisperGpu) {
  if (!notas || Object.keys(notas).length !== VOICE_TEST_FIELDS.length ||
      !VOICE_TEST_FIELDS.every(k => NOTAS.includes(notas[k]))) throw Error('Avalie os seis campos.');
  const por_campo = Object.fromEntries(VOICE_TEST_FIELDS.map(k => [k,
    Object.fromEntries(NOTAS.map(n => [n, Number(notas[k] === n)]))]));
  return assertValid(VoiceTestSchema, { schema_version: VOICE_TEST_VERSION, por_campo, tempos,
    versao_pipeline: OFFLINE_PIPELINE_VERSION, versao_fatos: FACTS_AUDIT_VERSION,
    somente_texto: somenteTexto, whisper_gpu: whisperGpu, sintetico: true, elegivel_avaliacao: false, elegivel_treino: false });
}

export function guardar(pasta, registro, ficticia = false) {
  const dir = criarGuarda(ficticia ? join(pasta, 'ficticias') : pasta).pasta;
  const data = new Date();
  const dia = data.toLocaleDateString('sv-SE');
  const hora = data.toTimeString().slice(0, 5).replace(':', '');
  const base = 'teste-voz-' + dia + '-' + hora;
  const temporario = join(dir, '.' + randomUUID());
  try {
    writeFileSync(temporario, JSON.stringify(registro, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true });
    // A publicação do JSON completo é atômica e nunca substitui arquivo anterior.
    for (let i = 1; ; i++) {
      const nome = base + (i > 1 ? '-' + i : '') + '.json';
      try { linkSync(temporario, join(dir, nome)); return nome; }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
  } finally {
    try { unlinkSync(temporario); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
}
