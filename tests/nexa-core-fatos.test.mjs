import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { separar } from '../tools/core-offline/fatos/pedacos.mjs';
import { conferir } from '../tools/core-offline/fatos/conferir.mjs';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { configurar, ensaiar, executarLocal, medirTexto } from '../tools/core-offline/ensaio.mjs';
import { CAMPOS } from '../tools/core-texto-local/ajustar.mjs';
import { prepararFalsosFatos, iniciarFalso, casoFatosFalso } from './helpers/core-offline.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';

const pedaco = (conversa, saida = 'nada') => ({ id: 'inventado#0', conversa, saida });
const checar = (conversa, saida) => conferir([pedaco(conversa, saida)]);

test('pedaços mantêm todas as linhas e a pergunta junto da resposta', () => {
  const conversa = ['Oi.', 'Bom dia.', 'Como começou?', 'Ontem.', 'Estava em casa.', 'Certo.', 'Teve febre?', 'Não.', 'E tosse?', 'Sim.', 'Mais alguma coisa? Não.', 'Obrigado.'].join('\n');
  const partes = separar(conversa, 7);
  assert.ok(partes.length > 1);
  assert.equal(partes.join('\n'), conversa);
  assert.ok(partes.some(p => p.includes('Teve febre?\nNão.')));
  assert.ok(partes.every((p, i) => i === partes.length-1 || !p.endsWith('?')));
  assert.equal(separar(Array(25).fill('Uma fala completa.').join('\n')).length, 3);
  assert.deepEqual(separar(''), []);
});

test('prova literal tolera caixa, acento, pontuação e pequena troca de transcrição, sem inventar termos', () => {
  const r = checar('Senti uma dor no joelho direito.\nTive tosse.\nTeve febre?\nSim.', [
    'sintoma | sim | dor no joelho direito | SENTI UMA DOR NO JOELHO DIREITO',
    'sintoma | sim | dor no joelho direito | Senti uma dor no joelho direito.',
    'sintoma | sim | dor no joelho esquerdo | Senti uma dor no joelho direito.',
    'sintoma | sim | tontura | Tive tosse.',
    'sintoma | sim | tosse | Tive falta de ar.',
    'sintoma | sim | febre | Teve febre?',
    'sintoma | sim | febre | Sim.',
    'sintoma | não | dor | Senti uma dor no joelho direito.',
    'sintoma | sim | tosse',
  ].join('\n'));
  assert.deepEqual(r.fatos.map(f => f.fato), ['dor no joelho direito', 'Tive tosse', 'febre']);
  for (const motivo of [/lado/, /não encontrado/, /pergunta/, /Negativa/, /Formato/]) assert.ok(r.descartes.some(d => motivo.test(d.motivo)), String(motivo));
  assert.equal(r.fatos[0].trecho, 'Senti uma dor no joelho direito.');
  assert.ok(r.avisos.some(a => a.trecho === 'Tive tosse.' && /Confira/.test(a.motivo)));
});

test('negativas fechadas, duas perguntas e resposta mista sem transformar uma afirmação em negativa', () => {
  const r = checar('Tem sangue nas fezes?\nNão.\nTem alguma comorbidade?\nNão.\nJá operou?\nNunca.\nTeve febre ou calafrio?\nCalafrio não, febre também não.\nTeve tosse ou dor no peito?\nNão.\nTeve zumbido?\nNão sei.\nTeve vômito?\nNão tive vômito.\nTive febre e não tive tosse.', [
    'sintoma | sim | vômito | Não tive vômito.', 'sintoma | não | febre | Tive febre e não tive tosse.',
    'sintoma | não | tosse | Tive febre e não tive tosse.',
  ].join('\n'));
  assert.ok(!r.fatos.some(f => f.valor === 'sim'));
  assert.ok(r.descartes.some(d => d.motivo.includes('Afirmação')));
  assert.ok(r.descartes.some(d => d.linha.includes('não | febre')));
  for (const fato of ['sangue nas fezes', 'comorbidades', 'cirurgias', 'calafrios', 'febre', 'vômitos', 'tosse']) assert.ok(r.fatos.some(f => f.fato === fato && f.valor === 'nao'), fato);
  assert.ok(r.fatos.some(f => f.fato === 'dor no peito' && f.valor === 'nao'));
  assert.ok(!r.fatos.some(f => f.fato === 'zumbido'));
  assert.ok(r.avisos.some(a => a.trecho === 'Não sei.'));
  const incerto = checar('Tem tosse seca?\nNão.\nTem alergia a dipirona?\nNão.\nTem asma ou diabetes?\nNada.\nPercebeu falta de ar?\nNão, mas senti falta de ar hoje.', 'nada');
  assert.ok(!incerto.fatos.some(f => ['tosse','alergias','falta de ar'].includes(f.fato) && f.valor === 'nao'));
  assert.ok(incerto.fatos.some(f => f.fato === 'asma' && f.valor === 'nao'));
  assert.ok(incerto.fatos.some(f => f.fato === 'diabetes' && f.valor === 'nao'));
});

test('parente, continuação com pronome em outro pedaço e paciente depois de pergunta explícita', () => {
  const r = conferir([
    pedaco('Meu irmão toma losartana.\nMeu marido comeu comigo.', 'remedio | sim | losartana | Meu irmão toma losartana.'),
    { id: 'inventado#1', conversa: 'Ele tem asma.\nUsa dipirona.\nEle é alérgico a ibuprofeno.\nE você, tem alguma doença?\nTenho rinite.', saida: [
      'doenca | sim | asma | Ele tem asma.', 'remedio | sim | dipirona | Usa dipirona.', 'alergia | sim | ibuprofeno | Ele é alérgico a ibuprofeno.', 'passado | sim | rinite | Tenho rinite.',
    ].join('\n') },
  ]);
  assert.deepEqual(r.fatos.map(f => [f.tipo, f.fato]), [['doenca', 'rinite']]);
  assert.equal(r.descartes.filter(d => d.motivo.includes('outra pessoa')).length, 4);
});

test('correções, números e doses exigem apoio, doença crônica vai para comorbidades e sintomas de hoje ficam na HDA', () => {
  const r = checar('Estou com dor no braço esquerdo, opa, no direito.\nEm que dia começou a dor?\nNa quinta. Não, foi na sexta.\nHoje vomitei duas vezes.\nTenho asma há anos.\nUso dipirona, 500 mg de manhã.\nQuantos anos você tem?\nVinte e três.\nJá tive uma fratura há cinco anos.', [
    'sintoma | sim | dor no braço esquerdo | Estou com dor no braço esquerdo, opa, no direito.',
    'sintoma | sim | dor desde quinta | Na quinta. Não, foi na sexta.',
    'passado | sim | vômito duas vezes | Hoje vomitei duas vezes.', 'passado | sim | asma | Tenho asma há anos.',
    'remedio | sim | dipirona 500 mg pela manhã | Uso dipirona, 500 mg de manhã.',
    'remedio | sim | dipirona 500 g pela manhã | Uso dipirona, 500 mg de manhã.',
    'idade | sim | 24 anos | Vinte e três.', 'idade | sim | 23 anos | Vinte e três.',
    'passado | sim | fratura há cinco anos | Já tive uma fratura há cinco anos.',
  ].join('\n'));
  assert.deepEqual(r.fatos.map(f => [f.tipo, f.fato]), [['sintoma', 'dor no braço direito'], ['sintoma', 'dor desde sexta'], ['sintoma', 'vômito duas vezes'], ['doenca', 'asma'], ['remedio', 'dipirona 500 mg pela manhã'], ['idade', '23'], ['passado', 'fratura há cinco anos']]);
  assert.ok(r.descartes.some(d => /Dose/.test(d.motivo)));
  assert.ok(r.descartes.some(d => /idade/.test(d.motivo)));
});

test('montagem auditável, mãe, alergia com reação, medicamento com horário, família e cobertura', () => {
  const p = pedaco('Sou a mãe dele.\nMeu filho teve tosse seca semana passada.\nEstá com dor de ouvido.\nUso?\nDou cetirizina, 5 mg à noite.\nCom amoxicilina ficou com manchas vermelhas.\nMeu pai tem asma.\nTem alguma comorbidade?\nNão.', [
    'sintoma | sim | tosse seca semana passada | Meu filho teve tosse seca semana passada.',
    'remedio | sim | cetirizina | Dou cetirizina, 5 mg à noite.',
    'alergia | sim | amoxicilina | Com amoxicilina ficou com manchas vermelhas.',
    'familia | sim | pai com asma | Meu pai tem asma.',
  ].join('\n'));
  const { resposta, auditoria } = prontuarioPorFatos([p]);
  const docs = resposta.result;
  assert.deepEqual(Object.keys(docs), CAMPOS);
  assert.match(docs.hda, /^Mãe refere.*há cerca de 7 dias.*Sem demais queixas\.$/);
  assert.match(docs.medicacoes, /cetirizina 5 mg.*noite/);
  assert.match(docs.alergias, /amoxicilina.*manchas vermelhas/);
  assert.doesNotMatch(docs.hda + docs.comorbidades, /asma/);
  assert.ok(auditoria.avisos.some(a => a.motivo.includes('História familiar')));
  assert.ok(auditoria.avisos.some(a => a.trecho === 'Está com dor de ouvido.'));
  assert.equal(validateFactsOfflineAudit(auditoria).ok, true);
  for (const k of CAMPOS) assert.equal(auditoria.frases.filter(f => f.campo === k).map(f => f.texto).join(k === 'hda' ? ' ' : '; '), docs[k]);
  assert.equal(prontuarioPorFatos([pedaco('Bom dia.')]).resposta.result.hda, 'NÃO RELATADO NA CONSULTA');
});

test('saídas reais fornecidas, critérios de casos-longos sem alterações e avisos de cobertura', () => {
  const { pedacos } = JSON.parse(fs.readFileSync(new URL('./fixtures/core-fatos-saida-real.json', import.meta.url)));
  const casos = JSON.parse(fs.readFileSync(new URL('../tools/core-offline/casos-longos.json', import.meta.url)));
  let total = 0, acertos = 0;
  for (const c of casos) {
    const { resposta, auditoria } = prontuarioPorFatos(pedacos.filter(p => p.id.startsWith(c.id + '#')));
    const erros = medirTexto(c, resposta.result);
    const n = c.esperado.texto.length;
    total += n; acertos += n - erros.length;
    console.log(`${c.id}: ${n - erros.length}/${n}; ${auditoria.fatos.length} fatos; ${auditoria.descartes.length} descartes; ${auditoria.avisos.length} avisos. Falhas: ${JSON.stringify(erros)}`);
    assert.ok(auditoria.avisos.length > 0);
    assert.ok(auditoria.descartes.length > 0);
    assert.ok(!/crohn|osteoporose|epilepsia|enxaqueca/i.test(resposta.result.hda + resposta.result.comorbidades));
    assert.ok(!/esquerd/i.test(resposta.result.hda) || !c.id.endsWith('lombar'));
    assert.ok(!/quinta/i.test(resposta.result.hda) || !c.id.endsWith('resfriado'));
    assert.equal(validateFactsOfflineAudit(auditoria).ok, true);
  }
  console.log(`Placar: ${acertos}/${total} critérios.`);
  assert.equal(total, 59);
});

test('ensaio com falsos: inteiro e vários pedaços no mesmo processo, provas e placar', t => {
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-fatos-teste-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const cfg = configurar(prepararFalsosFatos(pasta));
  const rel = ensaiar({ casos: [casoFatosFalso], pasta, cfg, fatos: true, executar: p => executarLocal(p, iniciarFalso) });
  const c = rel.casos[0];
  assert.equal(c.erro, undefined, JSON.stringify(c.erro));
  assert.equal(c.por_fatos.erro, undefined, JSON.stringify(c.por_fatos.erro));
  assert.ok(c.texto_erros.length > 0);
  assert.deepEqual(c.por_fatos.texto_erros, []);
  assert.ok(c.por_fatos.contagem.pedacos > 1);
  const dir = join(pasta, c.id);
  const log = fs.readFileSync(join(dir, 'processos.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(log.map(p => p.etapa), ['audio', 'transcricao', 'prontuario']);
  assert.equal(validateFactsOfflineAudit(JSON.parse(fs.readFileSync(join(dir, 'fatos-audit.json')))).ok, true);
  assert.match(fs.readFileSync(join(pasta, 'relatorio.md'), 'utf8'), /Prontuário por fatos com prova/);
});

test('doença sem cronicidade, antecedente sem tempo, dose de outro medicamento e sexo sem prova ficam de fora', () => {
  const r = prontuarioPorFatos([pedaco('Tenho uma doença chamada fibromialgia há anos.\nTive dor de garganta.\nFratura no braço.\nTomo losartana 50 mg e dipirona 500 mg.\nMeu sexo é feminino.\nTive tosse.\nNão tive tosse.', [
    'doenca | sim | fibromialgia | Tenho uma doença chamada fibromialgia há anos.',
    'doenca | sim | dor de garganta | Tive dor de garganta.',
    'passado | sim | fratura no braço | Fratura no braço.',
    'remedio | sim | losartana 500 mg | Tomo losartana 50 mg e dipirona 500 mg.',
    'sexo | sim | feminino | Meu sexo é feminino.',
    'sexo | sim | masculino | Meu sexo é feminino.',
    'sintoma | sim | tosse | Tive tosse.',
    'sintoma | não | tosse | Não tive tosse.',
  ].join('\n'))]);
  assert.equal(r.resposta.result.comorbidades, 'fibromialgia');
  assert.equal(r.resposta.result.antecedentes, 'NÃO RELATADO NA CONSULTA');
  assert.equal(r.resposta.result.medicacoes, 'NÃO RELATADO NA CONSULTA');
  assert.equal(r.resposta.result.meta_sexo, 'FEMININO');
  assert.doesNotMatch(r.resposta.result.hda, /tosse/);
  assert.ok(r.auditoria.avisos.some(a => /contraditórias/.test(a.motivo)));
});

test('localização em pedaço vizinho liga a prova do sintoma anterior à resposta atual', () => {
  const r = conferir([
    pedaco('Começou ontem.\nSinto dor no ombro.', 'sintoma | sim | dor no ombro | Sinto dor no ombro.'),
    { id: 'inventado#1', conversa: 'Ela sai desse lugar?\nVai até o cotovelo esquerdo.', saida: 'sintoma | sim | dor no cotovelo esquerdo | Vai até o cotovelo esquerdo.' },
  ]);
  assert.equal(r.fatos.length, 2);
  assert.ok(r.fatos[1].provas.includes('Sinto dor no ombro.'));
  assert.ok(r.fatos[1].provas.includes('Vai até o cotovelo esquerdo.'));
});

test('uma unidade errada não é aceita só porque o número foi dito', () => {
  const r = checar('Tenho dor há cinco semanas.\nQuantos mg de dipirona tomou?\nTomei 2 gramas.', [
    'sintoma | sim | dor há cinco dias | Tenho dor há cinco semanas.',
    'remedio | sim | dipirona 2 mg | Tomei 2 gramas.',
  ].join('\n'));
  assert.equal(r.fatos.length, 0);
  assert.equal(r.descartes.length, 2);
});

test('doença, remédio e alergia em primeira pessoa de acompanhante ficam para conferência', () => {
  const r = prontuarioPorFatos([pedaco('Sou a mãe dele.\nTenho asma.\nUso losartana.\nCom dipirona eu fiquei com manchas.\nMeu filho sente dor de ouvido.\nDou cetirizina 5 mg à noite.', [
    'doenca | sim | asma | Tenho asma.', 'remedio | sim | losartana | Uso losartana.',
    'alergia | sim | dipirona com manchas | Com dipirona eu fiquei com manchas.',
    'sintoma | sim | dor de ouvido | Meu filho sente dor de ouvido.',
    'remedio | sim | cetirizina 5 mg à noite | Dou cetirizina 5 mg à noite.',
  ].join('\n'))]);
  assert.equal(r.resposta.result.comorbidades, 'NÃO RELATADO NA CONSULTA');
  assert.equal(r.resposta.result.alergias, 'NÃO RELATADO NA CONSULTA');
  assert.equal(r.resposta.result.medicacoes, 'cetirizina 5 mg à noite');
  assert.match(r.resposta.result.hda, /^Mãe refere dor de ouvido/);
  assert.equal(r.auditoria.descartes.length, 3);
});
