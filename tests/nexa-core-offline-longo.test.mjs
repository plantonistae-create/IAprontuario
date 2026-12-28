import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { quemFalou, comPapeis, medirQuemFalou } from '../tools/core-offline/quem-falou.mjs';
import { somarRuido, fazerWav, lerWav } from '../tools/core-offline/wav.mjs';
import { configurar, ensaiar, executarLocal, validarCasos } from '../tools/core-offline/ensaio.mjs';
import { ajustar, revisar, CAMPOS } from '../tools/core-texto-local/ajustar.mjs';
import { casoFalso, iniciarFalso, pcmFalso, prepararFalsos } from './helpers/core-offline.mjs';

test('quatro consultas de desenvolvimento, 30 a 45 falas e extensão compatível com 2 a 3 minutos', () => {
  const casos = validarCasos(JSON.parse(fs.readFileSync(new URL('../tools/core-offline/casos-longos.json', import.meta.url))));
  assert.equal(casos.length, 4);
  assert.throws(() => validarCasos([{ ...casos[0], elegivel_treino: true }]), /inválido/);
  assert.throws(() => validarCasos([{ ...casos[0], classe: 'avaliacao' }]), /inválido/);
  for (const c of casos) {
    assert.equal(c.classe, 'desenvolvimento');
    assert.equal(c.elegivel_avaliacao, false);
    assert.equal(c.elegivel_treino, false);
    assert.ok(c.falas.length >= 30 && c.falas.length <= 45);
    const palavras = c.falas.reduce((s, f) => s + f.texto.split(/\s+/).length, 0);
    const estimativa = palavras / 175 * 60 + c.falas.length * 0.5;
    assert.ok(estimativa >= 120 && estimativa <= 180);
  }
  assert.ok(casos.some(c => c.falas.some(f => f.quem === 'mãe') && c.falas.some(f => f.quem === 'paciente')));
});

test('pistas textuais, resposta curta, pergunta do paciente e linha mista', () => {
  const linhas = quemFalou('Eu acordei com dor.\nVocê sentiu febre?\nNão.\nPosso ir embora?\nVou examinar.\nVocê tomou remédio? Sim.\nCerto.');
  assert.deepEqual(linhas.map(l => l.papel), ['PACIENTE', 'MÉDICO', 'PACIENTE', 'INCERTO', 'MÉDICO', 'INCERTO', 'INCERTO']);
  assert.ok(linhas.every(l => l.motivo));
  assert.match(comPapeis(linhas), /INCERTO: Você tomou remédio\? Sim\./);
  assert.deepEqual(quemFalou('Sou a mãe.\nSeu filho teve febre?\nNão.').map(l => l.papel), ['ACOMPANHANTE','MÉDICO','ACOMPANHANTE']);
  assert.equal(quemFalou('Não.')[0].papel, 'INCERTO');
  assert.equal(quemFalou('Meu filho teve febre.')[0].papel, 'INCERTO');
  assert.equal(quemFalou('Quando sai o resultado?')[0].papel, 'INCERTO');
  assert.deepEqual(quemFalou('Sou a mãe.\nMãe, meu ouvido dói.').map(l => l.papel), ['ACOMPANHANTE', 'PACIENTE']);
});

test('alinhamento por palavras, linha com duas falas, troca, perda e inserção', () => {
  const falas = [{ quem: 'médico', texto: 'Você sentiu febre?' }, { quem: 'paciente', texto: 'Não. Tive dor forte.' }, { quem: 'mãe', texto: 'Ele caiu.' }];
  const linhas = [
    { papel: 'INCERTO', texto: 'Voce sentiu febre? Nao.' },
    { papel: 'MÉDICO', texto: 'Tive dor leve.' },
    { papel: 'ACOMPANHANTE', texto: 'Ele caiu hoje.' },
  ];
  assert.deepEqual(medirQuemFalou(linhas, falas), {
    acerto: 2, erro: 2, incerto: 4, palavras_referencia: 9, palavras_transcritas: 10,
    referencia_sem_par: 1, transcricao_sem_par: 2,
  });
  assert.equal(medirQuemFalou([], falas).referencia_sem_par, 9);
});

test('ruído reproduzível, dois níveis, duração preservada e origem intacta', () => {
  const pcm = pcmFalso([1000, 2000], [250, 0]);
  const original = fazerWav(pcm);
  const leve = somarRuido(original, 'leve'), forte = somarRuido(original, 'forte');
  assert.deepEqual(somarRuido(original, 'leve'), leve);
  assert.deepEqual(lerWav(original), pcm);
  assert.equal(lerWav(leve.wav).length, pcm.length);
  const energia = wav => {
    const b = lerWav(wav);
    let soma = 0;
    for (let i = 0; i < pcm.length; i += 2) soma += (b.readInt16LE(i) - pcm.readInt16LE(i)) ** 2;
    return soma;
  };
  assert.ok(energia(leve.wav) > 0);
  assert.ok(energia(forte.wav) > energia(leve.wav) * 9);
  assert.throws(() => somarRuido(original, 'outro'), /leve ou forte/);
  assert.throws(() => somarRuido(fazerWav(pcmFalso([250, 0])), 'leve'), /sem energia/);
});

test('aviso de comorbidade omitida com e sem papéis, sem alterar campos ou atribuir doença familiar', () => {
  const o = Object.fromEntries(CAMPOS.map(k => [k, '']));
  o.comorbidades = 'NÃO RELATADO NA CONSULTA';
  const aviso = 'negativa de comorbidade não escrita';
  for (const fala of [
    'MÉDICO: Você tem alguma doença crônica?\nPACIENTE: Não.',
    'Tem alguma comorbidade? Não.',
    'Tem algum problema de saúde\nNão',
    'Tem alguma doença? Não tenho nenhuma.',
    'MÉDICO: Ele tem alguma doença?\nACOMPANHANTE: Não.',
    'Tem alguma doença que trata?\nNão. Meu pai tem asma.',
  ]) {
    assert.ok(revisar(o, fala).includes(aviso), fala);
    assert.equal(ajustar(o, fala).comorbidades, o.comorbidades);
    assert.ok(!revisar({ ...o, comorbidades: 'Nega' }, fala).includes(aviso));
  }
  for (const fala of [
    'Alguém da família tem doença crônica?\nNão.',
    'Sua mãe tem diabetes? Não.',
    'MÉDICO: Tem alguma doença?\nMÉDICO: Não.',
    'Tem alguma doença?\nNão sei.',
    'Tem alguma doença?\nNão, mas tenho asma.',
    'Tem alguma doença?\nVocê viajou?\nNão.',
    'Meu irmão tem diabetes. Não.',
    'Tem alguma doença?',
  ]) assert.ok(!revisar(o, fala).includes(aviso), fala);
});

test('ensaio comparado com processos falsos: uma só transcrição e carga, arquivos e métricas', t => {
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-longo-teste-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const cfg = configurar({ ...prepararFalsos(pasta), NEXA_PATHS: join(pasta, 'ausente.txt'), NEXA_CAPTURE_TRANSCRIPT: '1' });
  const etapas = [];
  const rel = ensaiar({ casos: [casoFalso], pasta, cfg, identificar: true, ruido: 'forte', executar: p => {
    etapas.push(p.etapa);
    return executarLocal(p, iniciarFalso);
  } });
  const c = rel.casos[0];
  assert.equal(c.erro, undefined, JSON.stringify(c.erro));
  assert.equal(c.com_quem_falou.erro, undefined);
  assert.deepEqual(etapas, ['audio','transcricao','prontuario','ajustar','revisar','ajustar_com_papeis','revisar_com_papeis']);
  assert.equal(c.quem_falou.confirmado_pelo_medico, false);
  assert.equal(c.quem_falou_texto.medida.acerto, c.quem_falou_texto.medida.palavras_referencia);
  assert.equal(c.quem_falou.medida.incerto, c.quem_falou.medida.palavras_referencia);
  assert.equal(c.ruido.nivel, 'forte');
  assert.equal(c.audio_segundos, 1);
  assert.ok(c.total_segundos >= 0);
  assert.deepEqual(c.com_quem_falou.texto_erros, []);
  assert.equal(c.com_quem_falou.resposta_site.transcript, c.transcricao);
  assert.equal(rel.classe, 'desenvolvimento');
  const dir = join(pasta, c.id);
  assert.notDeepEqual(fs.readFileSync(join(dir, 'consulta.wav')), fs.readFileSync(join(dir, 'consulta-limpa.wav')));
  assert.ok(fs.existsSync(join(dir, 'com-papeis-resposta-site.json')));
  assert.match(fs.readFileSync(join(pasta, 'relatorio.md'), 'utf8'), /Ajustado sem \| Ajustado com/);
});

test('falha apenas na versão com papéis preserva o texto sem papéis e registra erro', t => {
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-longo-falha-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const cfg = configurar({ ...prepararFalsos(pasta), NEXA_PATHS: join(pasta, 'ausente.txt') });
  const caso = { ...casoFalso, falas: [{ ...casoFalso.falas[0], quem: 'médico' }] };
  const rel = ensaiar({ casos: [caso], pasta, cfg, identificar: true, executar: p => {
    const resultado = executarLocal(p, iniciarFalso);
    if (p.etapa === 'prontuario') {
      const arquivo = p.args.at(-1);
      const [primeira] = fs.readFileSync(arquivo, 'utf8').trim().split('\n');
      fs.writeFileSync(arquivo, primeira + '\n{}\n');
    }
    return resultado;
  } });
  const c = rel.casos[0];
  assert.equal(c.erro, undefined);
  assert.equal(c.quem_falou_texto.medida.erro, c.quem_falou_texto.medida.palavras_referencia);
  assert.equal(c.quem_falou.medida.incerto, c.quem_falou.medida.palavras_referencia);
  assert.ok(c.resposta_site);
  assert.equal(c.com_quem_falou.erro.etapa, 'prontuario_com_papeis');
  assert.equal(c.com_quem_falou.resposta_site, undefined);
  assert.equal(c.etapas.ajustar_com_papeis, undefined);
  const salvo = JSON.parse(fs.readFileSync(join(pasta, 'relatorio.json'), 'utf8'));
  assert.deepEqual(salvo, rel);
});
