import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { setTimeout as esperar } from 'node:timers/promises';
import { configurar, executarLocalAsync } from '../tools/core-offline/ensaio.mjs';
import { blocos, fazerWav, lerWav, semRepeticao, ensaiarAoVivo, transcritorCli, diferencaTexto } from '../tools/core-offline/aovivo.mjs';
import { comandoServidor, pedidoServidor } from '../tools/core-offline/whisper-server.mjs';
import { funcoes, markdown } from '../tools/core-offline/relatorio.mjs';
import { validateRadarGuidedRecord } from '../core/schemas/radar-record.mjs';
import { iniciarFalsoAsync, pcmFalso, prepararFalsosAoVivo } from './helpers/core-offline.mjs';

const preparar = t => {
  const pasta = fs.mkdtempSync('/tmp/nexa-aovivo-teste-');
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  return pasta;
};
// curta: 0 testa só a mecânica do corte; a junção de falas curtas tem teste próprio.
const cortes = (pcm, curta = 0) => Array.from(blocos(pcm, curta)).flatMap(b => b.trecho ? [b.trecho] : []);

test('PCM de 250 ms: pausa de 500 ms, silêncio, máximo incluindo sobreposição e último bloco parcial', () => {
  const pcm = pcmFalso([500, 0], [750, 3000], [500, 0], [13000, 3000], [500, 0], [125, 3000]);
  assert.deepEqual(lerWav(fazerWav(pcm)), pcm);
  assert.throws(() => lerWav(Buffer.from('WAV falso')), /WAV inválido/);
  assert.deepEqual(cortes(pcm), [
    { inicio_ms: 500, fim_ms: 1750, fim_fala_ms: 1250, sobreposicao_ms: 0, motivo: 'pausa' },
    { inicio_ms: 1750, fim_ms: 13750, fim_fala_ms: 13750, sobreposicao_ms: 0, motivo: 'máximo' },
    { inicio_ms: 13250, fim_ms: 15250, fim_fala_ms: 14750, sobreposicao_ms: 500, motivo: 'pausa' },
    { inicio_ms: 15250, fim_ms: 15375, fim_fala_ms: 15375, sobreposicao_ms: 0, motivo: 'fim' },
  ]);
  assert.deepEqual(cortes(pcmFalso([20000, 0], [500, 10])), []);
  assert.equal(cortes(pcmFalso([12000, 3000], [1000, 0])).length, 1);
  assert.equal(cortes(pcmFalso([12000, 3000])).length, 1);
});

test('fala curta espera a próxima; sozinha sai depois de 3 s; fala longa sai na pausa', () => {
  const ver = pcm => Array.from(blocos(pcm)).flatMap(b => b.trecho ? [b.trecho] : []).map(t => [t.inicio_ms, t.fim_ms, t.motivo]);
  assert.deepEqual(ver(pcmFalso([1000, 3000], [750, 0], [2000, 3000], [1000, 0])), [[0, 4250, 'pausa']]);
  assert.deepEqual(ver(pcmFalso([1000, 3000], [5000, 0])), [[0, 4000, 'pausa']]);
  assert.deepEqual(ver(pcmFalso([3000, 3000], [1000, 0])), [[0, 3500, 'pausa']]);
  assert.deepEqual(ver(pcmFalso([500, 3000])), [[0, 500, 'fim']]);
});

test('retira repetição na fronteira, mantém texto novo e compara palavras', () => {
  assert.equal(semRepeticao('Tem febre? Não.', 'NÃO, tenho tosse.'), 'tenho tosse.');
  assert.equal(semRepeticao('Tem febre?', 'Tem febre?'), '');
  assert.equal(semRepeticao('Tem febre?', 'Sem alergias.'), 'Sem alergias.');
  assert.deepEqual(diferencaTexto('Não tive febre.', 'Não tive muita febre.'), { palavras_final: 4, palavras_vivo: 3, edicoes: 1, taxa: 0.25 });
  assert.equal(diferencaTexto('', '').taxa, null);
});

test('processos falsos em ordem, sem rede, falha isolada, eventos reais e comparação do Radar', async t => {
  const pasta = preparar(t);
  const textos = ['Estou com dor de garganta. Tem febre?', 'Tem febre? Não.', null, 'Tem alergia a algum remédio? Não.'];
  const cfg = configurar(prepararFalsosAoVivo(pasta, textos), true);
  const transcrever = transcritorCli(cfg, p => executarLocalAsync(p, iniciarFalsoAsync));
  const final = 'Estou com dor de garganta. Tem febre? Não. Tem alergia a algum remédio? Não.';
  const r = await ensaiarAoVivo({ curta: 0, wav: fazerWav(pcmFalso([13000, 3000], [500, 0], [500, 3000], [500, 0], [750, 3000], [500, 0])), final, pasta, transcrever });
  assert.equal(r.trechos.length, 4);
  assert.deepEqual(r.eventos.map(e => e.item_id), ['trecho-1', 'trecho-2', 'trecho-3', 'trecho-4']);
  assert.deepEqual(r.eventos[0], { type: 'conversation.item.input_audio_transcription.completed', item_id: 'trecho-1', transcript: textos[0] });
  assert.equal(r.eventos[1].transcript, 'Não.');
  assert.equal(r.eventos[2].type, 'conversation.item.input_audio_transcription.failed');
  assert.equal(r.eventos[3].transcript, textos[3]);
  assert.ok(r.trechos[2].erro);
  assert.equal(r.trechos[0].processo.carga_modelo_ms, 23.5);
  assert.equal(r.trechos[2].processo.sucesso, false);
  assert.equal(r.diferenca.taxa, 0);
  assert.ok(r.perguntas_vivo > 0);
  assert.equal(r.perguntas_vivo, r.perguntas_final);
  assert.equal(r.respostas_iguais, r.perguntas_final);
  assert.ok(r.mudancas.length > 0);
  for (const m of r.mudancas) {
    assert.ok(m.atraso_ms >= 0);
    assert.ok(m.depois.length <= 5);
  }
  for (const [i, trecho] of r.trechos.entries()) {
    assert.ok(trecho.inicio_processo_ms >= trecho.pronto_ms);
    if (i) assert.ok(trecho.inicio_processo_ms >= r.trechos[i - 1].evento_ms);
  }
  assert.equal(fs.readFileSync(join(pasta, 'processos.jsonl'), 'utf8').trim().split('\n').length, 4);
  for (const record of [r.registro_vivo, r.registro_final]) {
    assert.equal(validateRadarGuidedRecord(record).ok, true);
    assert.ok(record.entries.some(e => e.kind === 'answer'));
    assert.ok(record.entries.every(e => e.origin === 'speech_recognized' && !e.validated_by_physician));
    assert.equal(record.eligibility.training, false);
    assert.equal(record.eligibility.evaluation, false);
  }
  assert.notEqual(r.registro_vivo.record_id, r.registro_final.record_id);
  assert.equal(r.registro_vivo.consult_id, r.registro_final.consult_id);
  assert.deepEqual(JSON.parse(fs.readFileSync(join(pasta, 'aovivo.json'))), r);
  assert.match(markdown({ funcoes, casos: [{ id: 'inventado-teste', etapas: {}, aovivo: r }] }), /## Ao vivo[\s\S]*4 \/ 1[\s\S]*0\.0%/);
});

test('compara resposta divergente e guarda correção ouvida com referência à versão anterior', async t => {
  const pasta = preparar(t);
  const textos = ['Estou com dor de garganta. Tem febre? Sim.', 'Tem febre? Não.'];
  const r = await ensaiarAoVivo({ curta: 0, wav: fazerWav(pcmFalso([250, 3000], [500, 0], [250, 3000], [500, 0])), final: textos[0], pasta,
    transcrever: () => ({ texto: textos.shift(), medicao: { sucesso: true } }) });
  assert.ok(r.diferenca.taxa > 0);
  assert.ok(r.respostas.some(q => q.vivo?.valor === 'Não' && q.final?.valor === 'Sim'));
  const revisao = r.registro_vivo.entries.find(e => e.kind === 'answer' && e.revises != null);
  assert.ok(revisao);
  assert.equal(revisao.needs_confirmation, true);
  assert.equal(r.registro_vivo.entries[revisao.revises - 1].value, 'Sim');
  assert.equal(revisao.value, 'Não');
});

test('silêncio não chama o modelo; fala repetida sem sobreposição continua no buffer', async t => {
  const pasta = preparar(t);
  const r = await ensaiarAoVivo({ curta: 0, wav: fazerWav(pcmFalso([1750, 0])), final: '', pasta, transcrever: () => assert.fail('Silêncio enviado') });
  assert.deepEqual(r.eventos, []);
  assert.equal(r.perguntas_vivo, 0);
  const b = await ensaiarAoVivo({ curta: 0, wav: fazerWav(pcmFalso([250, 3000], [500, 0], [250, 3000], [500, 0])), final: 'Não. Não.', pasta,
    transcrever: () => ({ texto: 'Não.', medicao: { sucesso: true } }) });
  assert.equal(b.texto_vivo, 'Não.\nNão.');
});

test('tempo real: áudio continua chegando enquanto o trecho anterior é processado', async t => {
  const pasta = preparar(t);
  let chamadas = 0;
  const r = await ensaiarAoVivo({ curta: 0, wav: fazerWav(pcmFalso([250, 3000], [500, 0], [250, 3000], [500, 0])), final: 'Sem alergias. Não.', pasta, tempoReal: true,
    transcrever: async () => { if (++chamadas === 1) await esperar(1000); return { texto: chamadas === 1 ? 'Sem alergias.' : 'Não.', medicao: { sucesso: true } }; } });
  assert.equal(r.modo, 'tempo real');
  assert.equal(r.trechos.length, 2);
  assert.equal(r.trechos[1].pronto_ms, 1500);
  assert.ok(r.trechos[0].evento_ms >= 1700);
  assert.ok(r.trechos[1].inicio_processo_ms >= r.trechos[0].evento_ms - 1);
});

test('servidor opcional: somente executável irmão, bind loopback, cliente sem redirecionar', async t => {
  const pasta = preparar(t), cfg = configurar(prepararFalsosAoVivo(pasta, []), true);
  assert.throws(() => comandoServidor(cfg, pasta), /ausente/);
  fs.writeFileSync(join(pasta, 'whisper-server'), 'falso', { mode: 0o700 });
  const [bin, args, opts] = comandoServidor(cfg, pasta);
  assert.equal(bin, '/usr/bin/sandbox-exec');
  assert.match(args[1], /\(deny network\*\)/);
  assert.match(args[1], /network-inbound \(local ip "127\.0\.0\.1:18089"\)/);
  assert.doesNotMatch(args[1], /allow network-outbound/);
  assert.equal(args[args.indexOf('--host') + 1], '127.0.0.1');
  assert.equal(opts.env.OPENAI_API_KEY, undefined);
  const arquivo = join(pasta, 'trecho.wav');
  fs.writeFileSync(arquivo, fazerWav(pcmFalso([250, 3000])));
  let chamadas = 0;
  const r = await pedidoServidor(arquivo, (opcoes, receber) => {
    chamadas++;
    assert.equal(opcoes.hostname, '127.0.0.1');
    assert.equal(opcoes.path, '/inference');
    assert.equal(opcoes.agent, false);
    const req = new EventEmitter();
    req.setTimeout = () => {};
    req.end = body => {
      assert.match(body.toString(), /name="language"\r\n\r\npt/);
      const res = new EventEmitter();
      res.statusCode = 302; res.headers = { location: 'https://example.invalid' }; res.setEncoding = () => {};
      receber(res); res.emit('end');
    };
    return req;
  });
  assert.equal(r.status, 302);
  assert.equal(chamadas, 1);
});
