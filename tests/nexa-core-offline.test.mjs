import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configurar, ensaiar, executarLocal, validarCasos } from '../tools/core-offline/ensaio.mjs';
import { validateCoreTextResponse } from '../supabase/functions/_shared/nexa-core-text-adapter.mjs';
import { casoFalso, iniciarFalso, prepararFalsos } from './helpers/core-offline.mjs';

const etapas = ['audio', 'transcricao', 'prontuario', 'ajustar', 'revisar'];
function preparar(t) {
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-offline-teste-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const env = prepararFalsos(pasta);
  return { pasta, cfg: configurar({ ...env, NEXA_PATHS: join(pasta, 'ausente.txt') }), env };
}
const ler = p => JSON.parse(fs.readFileSync(p, 'utf8'));

test('casos independentes, oito temas, caminhos seguros e padrões válidos', () => {
  const casos = validarCasos(JSON.parse(fs.readFileSync(new URL('../tools/core-offline/casos.json', import.meta.url))));
  assert.equal(casos.length, 8);
  assert.throws(() => validarCasos([casoFalso, casoFalso]), /inválido/);
  assert.throws(() => validarCasos([{ ...casoFalso, id: '../fora' }]), /inválido/);
  assert.throws(() => validarCasos([{ ...casoFalso, esperado: { ...casoFalso.esperado, texto: [{ campo: 'cid', tem: '.' }] } }]), /inválido/);
});

test('paths.txt de uma linha e variáveis; ausência de pesos não inicia processo', t => {
  const { pasta, env } = preparar(t);
  const path = join(pasta, 'paths.txt');
  fs.writeFileSync(path, env.NEXA_WHISPER + '\n');
  const { NEXA_WHISPER, ...resto } = env;
  assert.equal(configurar({ ...resto, NEXA_PATHS: path }).whisper, NEXA_WHISPER);
  assert.throws(() => configurar({ ...resto, NEXA_WHISPER_MODEL: '/ausente', NEXA_PATHS: path }), /NEXA_WHISPER_MODEL/);
});

test('processos em ordem e encerrados antes do próximo, saída e métricas, sem rede', t => {
  const { pasta, cfg } = preparar(t);
  const chamadas = [];
  const fetch = globalThis.fetch;
  globalThis.fetch = () => assert.fail('Rede proibida');
  t.after(() => { globalThis.fetch = fetch; });
  const rel = ensaiar({ casos: [casoFalso], pasta, cfg, executar: p => {
    chamadas.push(p.etapa);
    return executarLocal(p, (...args) => {
      const resultado = iniciarFalso(...args);
      assert.ok(resultado.pid > 0);
      assert.throws(() => process.kill(resultado.pid, 0), { code: 'ESRCH' });
      return resultado;
    });
  } });
  assert.deepEqual(chamadas, etapas, JSON.stringify(rel.casos[0].erro));
  const c = rel.casos[0];
  assert.equal(c.erro, undefined);
  assert.deepEqual(c.transcricao_erros, []);
  assert.deepEqual(c.texto_erros, []);
  assert.deepEqual(c.campos_nao_atendidos, []);
  assert.deepEqual(c.core_text_ajustado.result, validateCoreTextResponse(c.core_text_ajustado));
  assert.match(c.resposta_site.fields.hda, /Sem demais queixas\.$/);
  assert.equal(c.resposta_site.fields.hipotese_diagnostica, '');
  assert.equal(c.resposta_site.fields.meta_cid, '');
  assert.equal(c.resposta_site.assessment_source, 'model_extracted_unverified');
  assert.equal(c.resposta_site.transcript, undefined);
  assert.equal(c.etapas.prontuario.mlx_pico_mb, 12);
  for (const p of Object.values(c.etapas)) {
    assert.ok(p.segundos >= 0);
    assert.ok(p.rss_bytes > 0);
  }
  assert.deepEqual(ler(join(pasta, 'relatorio.json')), rel);
  assert.match(fs.readFileSync(join(pasta, 'relatorio.md'), 'utf8'), /Separação de quem falou/);
  assert.equal(rel.elegivel_treino, false);
});

for (const etapa of etapas) test('falha em ' + etapa + ' interrompe o caso e grava relatório', t => {
  const { pasta, cfg } = preparar(t);
  const chamadas = [];
  const r = ensaiar({ casos: [casoFalso], pasta, cfg, executar: p => {
    chamadas.push(p.etapa);
    if (p.etapa === etapa) return executarLocal({ ...p, comando: process.execPath, args: ['-e', 'process.exit(4)'] }, iniciarFalso);
    return executarLocal(p, iniciarFalso);
  } }).casos[0];
  assert.deepEqual(chamadas, etapas.slice(0, etapas.indexOf(etapa) + 1));
  assert.equal(r.erro.etapa, etapa);
  assert.equal(r.etapas[etapa].sucesso, false);
  assert.equal(r.resposta_site, undefined);
  assert.equal(ler(join(pasta, 'relatorio.json')).casos[0].erro.etapa, etapa);
});

test('recusa modelo fora do esquema sem chamar ajuste nem revisão', t => {
  const { pasta, cfg } = preparar(t);
  const c = ensaiar({ casos: [casoFalso], pasta, cfg, executar: p => {
    const saida = executarLocal(p, iniciarFalso);
    if (p.etapa === 'prontuario') {
      const caminho = p.args.at(-1);
      const doc = ler(caminho);
      const result = JSON.parse(doc.texto);
      delete result.alergias;
      result.meta_cid = 'X';
      fs.writeFileSync(caminho, JSON.stringify({ ...doc, texto: JSON.stringify(result) }) + '\n');
    }
    return saida;
  } }).casos[0];
  assert.equal(c.erro.etapa, 'prontuario');
  assert.match(c.erro.mensagem, /NEXA_CORE_TEXT_CONTRACT_INVALID/);
  assert.deepEqual(c.campos_nao_atendidos, ['alergias']);
  assert.deepEqual(c.campos_fora_contrato, ['meta_cid']);
  assert.equal(c.etapas.ajustar, undefined);
  assert.equal(c.resposta_site, undefined);
});

test('registra erros de reconhecimento e de texto separadamente e permite resposta com transcrição', t => {
  const { pasta, cfg } = preparar(t);
  const caso = { ...casoFalso, esperado: { transcricao: [{ tipo: 'remédio', tem: 'metformina' }], texto: [{ campo: 'alergias', tem: 'iodo' }] } };
  const c = ensaiar({ casos: [caso], pasta, cfg: { ...cfg, transcript: true, upper: true }, executar: p => executarLocal(p, iniciarFalso) }).casos[0];
  assert.equal(c.erro, undefined);
  assert.equal(c.transcricao_erros[0].tipo, 'remédio');
  assert.equal(c.texto_erros[0].campo, 'alergias');
  assert.deepEqual(c.campos_nao_atendidos, ['alergias']);
  assert.equal(c.resposta_site.transcript_is_training_label, false);
  assert.equal(c.resposta_site.transcript_source, 'server_transcription');
  assert.equal(c.resposta_site.fields.medicacoes, 'LEVOTIROXINA 25 MCG');
});
