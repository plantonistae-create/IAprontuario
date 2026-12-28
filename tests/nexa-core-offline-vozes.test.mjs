import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { configurar, ensaiar, executarLocal } from '../tools/core-offline/ensaio.mjs';
import { prepararFalsosVozes, iniciarFalso } from './helpers/core-offline.mjs';
import { validateSpeakersOfflineAudit } from '../core/schemas/radar-record.mjs';
import { quemFalou, quemFalouPorVoz, votarPapeis, criarQuemFalouAoVivo, segmentosSite } from '../tools/core-offline/quem-falou.mjs';
import { buildAutomaticSpeakerTranscript } from '../supabase/functions/_shared/nexa-speaker-contract.mjs';
import { audioVozes, conversaVozes, temNumpy, pythonVozes, iniciarVozes } from './helpers/core-offline-vozes.mjs';

const skip = temNumpy() ? false : 'numpy indisponível na venv local';
const opcoes = { python: pythonVozes, iniciar: iniciarVozes };
const identificar = (falas, ruido) => {
  const { wav, raw } = audioVozes(falas, ruido);
  return quemFalouPorVoz(wav, raw, opcoes);
};
const incertos = linhas => assert.ok(linhas.every(l => l.papel === 'INCERTO'), JSON.stringify(linhas));

test('voz e texto recuperam linhas sem pista, até com ruído forte, sem impressão vocal na saída', { skip }, () => {
  for (const ruido of [null, 'forte']) {
    const { wav, raw } = audioVozes(conversaVozes, ruido);
    const linhas = quemFalouPorVoz(wav, raw, opcoes);
    assert.deepEqual(linhas.map(l => l.papel), conversaVozes.map(f => f.papel));
    assert.deepEqual(linhas.map(l => l.grupo), [0, 1, 0, 1, 0, 1]);
    assert.ok(quemFalou(conversaVozes.map(f => f.texto)).some(l => l.papel === 'INCERTO'));
    for (const linha of linhas) assert.deepEqual(Object.keys(linha).sort(), ['folga', 'grupo', 'papel', 'texto']);
    const { segments } = segmentosSite(raw, linhas);
    assert.deepEqual(segments[0], { speaker: 'A', start: 0, end: .6, text: conversaVozes[0].texto });
    assert.equal(buildAutomaticSpeakerTranscript(segments).speakerAttribution.confirmed_by_physician, false);
    assert.deepEqual(raw.transcription.map(t => t.text), linhas.map(l => l.texto));
  }
});

test('uma só voz, diferenças muito pequenas e ruído sem voz não sustentam dois papéis', { skip }, () => {
  incertos(identificar(conversaVozes.map(f => ({ ...f, hz: 150 }))));
  incertos(identificar(conversaVozes.map((f, i) => ({ ...f, hz: 150, amplitude: i % 2 ? 1000 : 16000 }))));
  incertos(identificar(conversaVozes.map(f => ({ ...f, hz: null }))));
  const fraca = identificar(conversaVozes.map((f, i) => ({ ...f, hz: 150 + i % 2 })), 'forte');
  incertos(fraca);
  assert.ok(fraca.every(l => l.grupo === null));
  incertos(identificar(conversaVozes.map((f, i) => ({ ...f, hz: i % 2 ? 160 : 150 })), 'forte'));
});

test('três vozes diferentes, médico, mãe e criança, deixam papéis incertos', { skip }, () => {
  const falas = [...conversaVozes, { texto: 'Sou a mãe.', hz: 330 }, { texto: 'Meu filho teve febre.', hz: 330 }];
  const linhas = identificar(falas);
  incertos(linhas);
  assert.ok(linhas.every(l => l.grupo === null));
});

test('trecho curto, fala simultânea, tempos sobrepostos ou ausentes deixam a linha incerta', { skip }, () => {
  const falas = [...conversaVozes, { texto: 'Vou examinar.', hz: 130, ms: 120 }, { texto: 'Eu senti dor.', hz: [130, 220] },
    { texto: 'Certo.', hz: 130 }, { texto: 'Entendi.', hz: 220 }, { texto: 'Uso remédio.', hz: 220 }];
  const { wav, raw } = audioVozes(falas);
  raw.transcription[9].offsets.from -= 250;
  delete raw.transcription[10].offsets;
  const linhas = quemFalouPorVoz(wav, raw, opcoes);
  assert.deepEqual(linhas.slice(0, 6).map(l => l.papel), conversaVozes.map(f => f.papel));
  incertos(linhas.slice(6));
  assert.ok(linhas.slice(6).every(l => l.grupo === null));
  const harmonica = identificar([...conversaVozes, { texto: 'Certo.', hz: [130, 260] }]);
  assert.equal(harmonica.at(-1).grupo, null);
  assert.equal(harmonica.at(-1).papel, 'INCERTO');
});

test('votos empatados, fracos, mesmo papel e folga baixa não forçam atribuição', () => {
  const docs = ['Você teve febre?', 'Vou examinar.'];
  const pacientes = ['Eu senti dor.', 'Estou com dor.'];
  const montar = (a, b) => [a, b].flatMap((textos, grupo) => textos.map(texto => ({ texto, grupo, folga: .9 })));
  incertos(votarPapeis(montar(docs, [pacientes[0], docs[0]])));
  incertos(votarPapeis(montar(docs, [pacientes[0], 'Certo.'])));
  incertos(votarPapeis(montar(docs, docs)));
  incertos(votarPapeis(montar(docs, [...pacientes, ...pacientes, 'Sou a mãe.'])));
  const linhas = votarPapeis([...montar(docs, pacientes), { grupo: 1, texto: 'Certo.', folga: .02 }]);
  assert.equal(linhas.at(-1).papel, 'INCERTO');
  assert.deepEqual(linhas.slice(0, 4).map(l => l.papel), ['MÉDICO', 'MÉDICO', 'PACIENTE', 'PACIENTE']);
});

test('ao vivo reavalia linhas anteriores e preserva confirmação inclusive ao aparecer terceira voz', { skip }, () => {
  const vivo = criarQuemFalouAoVivo(opcoes);
  const receber = falas => { const { wav, raw } = audioVozes(falas); return vivo.receber(wav, raw); };
  incertos(receber(conversaVozes.slice(0, 2)));
  const quatro = receber(conversaVozes.slice(2, 4));
  assert.equal(quatro[0].papel, 'MÉDICO');
  vivo.confirmar(0, 'MÉDICO');
  assert.deepEqual(receber(conversaVozes.slice(4)).map(l => l.papel), conversaVozes.map(f => f.papel));
  const tres = receber([{ texto: 'Sou a mãe.', hz: 330 }, { texto: 'Meu filho teve febre.', hz: 330 }]);
  assert.equal(tres[0].papel, 'MÉDICO');
  incertos(tres.slice(1));
  assert.deepEqual(vivo.historicoConfirmacoes().map(({ indice, papel }) => ({ indice, papel })), [{ indice: 0, papel: 'MÉDICO' }]);
  assert.ok(Number.isFinite(Date.parse(vivo.historicoConfirmacoes()[0].at)));
  vivo.encerrar();
  assert.deepEqual(vivo.atuais(), []);
});


test('ensaio com subprocessos falsos e numpy compara só texto e voz, preservando o contrato do site', { skip }, t => {
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-vozes-teste-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const cfg = configurar(prepararFalsosVozes(pasta, conversaVozes));
  const caso = { id: 'inventado-vozes', falas: conversaVozes.map(f => ({ texto: f.texto, hz: f.hz, quem: f.papel === 'MÉDICO' ? 'médico' : 'paciente' })),
    esperado: { transcricao: [{ tipo: 'fala', tem: 'febre' }], texto: [{ campo: 'hda', tem: 'febre' }] } };
  const executar = p => executarLocal(p, iniciarFalso);
  const rel = ensaiar({ casos: [caso], pasta, cfg, identificar: true, ruido: 'forte', executar,
    identificarVoz: (wav, raw) => quemFalouPorVoz(wav, raw, opcoes) });
  const c = rel.casos[0];
  assert.equal(c.erro, undefined, JSON.stringify(c.erro));
  assert.equal(c.com_quem_falou.erro, undefined, JSON.stringify(c.com_quem_falou.erro));
  assert.equal(c.quem_falou.medida.acerto, c.quem_falou.medida.palavras_referencia);
  assert.ok(c.quem_falou_texto.medida.incerto > 0);
  assert.equal(validateSpeakersOfflineAudit(c.quem_falou).ok, true);
  const dir = join(pasta, caso.id);
  const ler = nome => JSON.parse(fs.readFileSync(join(dir, nome), 'utf8'));
  assert.deepEqual(ler('quem-falou.json'), c.quem_falou);
  assert.deepEqual(ler('quem-falou-texto.json'), c.quem_falou_texto);
  assert.equal(ler('consultation-speakers.json').segments.length, conversaVozes.length);
  assert.equal(fs.readFileSync(join(dir, 'transcricao.txt'), 'utf8'), conversaVozes.map(f => f.texto).join('\n'));
  assert.ok(fs.existsSync(join(dir, 'com-papeis-resposta-site.json')));
});

test('ensaio ao vivo grava fotografias sucessivas, inclusive confirmação explícita e terceira voz', { skip }, async t => {
  const { ensaiarAoVivo } = await import('../tools/core-offline/aovivo.mjs');
  const { lerWav, fazerWav } = await import('../tools/core-offline/wav.mjs');
  const { validateSpeakersOfflineLive } = await import('../core/schemas/radar-record.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-vozes-vivo-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const falas = [...conversaVozes, { texto: 'Sou a mãe.', hz: 330 }, { texto: 'Meu filho teve febre.', hz: 330 }];
  const wav = fazerWav(Buffer.concat(falas.flatMap(f => [lerWav(audioVozes([f]).wav), Buffer.alloc(900 * 32)])));
  const vivo = criarQuemFalouAoVivo(opcoes);
  t.after(() => vivo.encerrar());
  let n = 0;
  const r = await ensaiarAoVivo({ wav, final: falas.map(f => f.texto).join('\n'), pasta, curta: 0, quemFalouVivo: vivo,
    transcrever: async () => {
      if (n === 4) vivo.confirmar(0, 'MÉDICO');
      const f = falas[n++];
      return { medicao: { sucesso: true }, texto: f.texto, raw: audioVozes([f]).raw };
    } });
  assert.equal(n, falas.length);
  assert.ok(r.trechos.every(t => validateSpeakersOfflineLive(t.quem_falou).ok));
  incertos(r.trechos[1].quem_falou.linhas);
  assert.equal(r.trechos[3].quem_falou.linhas[0].papel, 'MÉDICO');
  const ultimo = r.trechos.at(-1).quem_falou;
  assert.equal(ultimo.linhas[0].papel, 'MÉDICO');
  incertos(ultimo.linhas.slice(1));
  assert.equal(ultimo.confirmacoes.length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(join(pasta, 'aovivo.json'), 'utf8')), r);
});


test('ao vivo mantém texto e confirmação quando o processo falha e reavalia na próxima chegada', () => {
  let chamadas = 0;
  const vivo = criarQuemFalouAoVivo({ identificar: (_wav, raw) => {
    chamadas++;
    if (chamadas === 2) throw Error('Processo indisponível');
    return raw.transcription.map((t, i) => ({ texto: t.text, grupo: i % 2, folga: .9, papel: i % 2 ? 'PACIENTE' : 'MÉDICO' }));
  } });
  const receber = f => { const { wav, raw } = audioVozes([f]); return vivo.receber(wav, raw); };
  receber(conversaVozes[0]);
  vivo.confirmar(0, 'PACIENTE');
  const falha = receber(conversaVozes[1]);
  assert.deepEqual(falha.map(l => l.papel), ['PACIENTE', 'INCERTO']);
  assert.ok(vivo.aviso);
  const recuperado = receber(conversaVozes[2]);
  assert.deepEqual(recuperado.map(l => l.texto), conversaVozes.slice(0, 3).map(f => f.texto));
  assert.deepEqual(recuperado.map(l => l.papel), ['PACIENTE', 'PACIENTE', 'INCERTO']);
  assert.equal(vivo.aviso, null);
  vivo.confirmar(0, 'MÉDICO');
  assert.deepEqual(vivo.atuais().map(l => l.papel), ['MÉDICO', 'PACIENTE', 'MÉDICO']);
  assert.equal(vivo.historicoConfirmacoes().length, 2);
  vivo.encerrar();
});
