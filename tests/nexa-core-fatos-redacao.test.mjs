import test from 'node:test';
import assert from 'node:assert/strict';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';

const linha = (n, sim, nao = '-') => n+' | paciente | tem: '+sim+' | não tem: '+nao;
function gerar(pares, saidas) {
  const r = prontuarioPorFatos([{id:'redacao#0', pares:pares.map(([p,r,papel = 'paciente']) => ({p,r,papel})), saida:saidas.join('\n')}]);
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
  return r;
}

test('tempo curto é ligado à queixa com ambas as provas', () => {
  for (const [resposta, esperado] of [
    ['Já são quatro dias.','há 4 dias'], ['Faz dois dias.','há 2 dias'],
    ['Tem três semanas.','há 3 semanas'], ['Desde ontem.','desde ontem'],
    ['Uma hora.','há 1 hora'],
  ]) {
    const r = gerar([['O que sente?','Tosse.'],['Há quanto tempo?',resposta]], [linha(1,'tosse'),'2 | nada']);
    assert.equal(r.resposta.result.hda,'Paciente refere tosse, '+esperado+'. Sem demais queixas.');
    const frase = r.auditoria.frases.find(f => f.campo === 'hda');
    assert.equal(frase.fatos.length,2);
    assert.deepEqual(frase.provas,['O que sente?','Tosse.','Há quanto tempo?',resposta]);
  }
});

test('tempo com duas queixas, dúvida, relato familiar ou pergunta intermediária exige cuidado', () => {
  const queixas = ['O que sente?','Tosse e febre.'];
  const ambigua = gerar([queixas,['Há quanto tempo?','Quatro dias.']],[linha(1,'tosse; febre'),'2 | nada']);
  assert.match(ambigua.resposta.result.hda,/Tosse\. Febre\. Tempo informado: Quatro dias/i);
  const explicita = gerar([queixas,['Há quanto tempo a tosse?','Quatro dias.']],[linha(1,'tosse; febre'),'2 | nada']);
  assert.match(explicita.resposta.result.hda,/tosse, há 4 dias\. Febre/i);
  const duvida = gerar([['O que sente?','Tosse.'],['Desde quando?','Acho que dois dias.']],[linha(1,'tosse'),linha(2,'há 2 dias')]);
  assert.match(duvida.resposta.result.hda,/tosse\. Tempo informado: Acho que dois dias/i);
  const familiar = gerar([['O que sente?','Tosse.'],['Há quanto tempo seu irmão está com febre?','Três dias.']],[linha(1,'tosse'),linha(2,'febre há 3 dias')]);
  assert.doesNotMatch(familiar.resposta.result.hda,/3 dias|febre/);
  const intervalo = gerar([['O que sente?','Tosse.'],['Tem febre?','Não.'],['Desde quando?','Uma hora.']],[linha(1,'tosse'),linha(2,'-','febre'),'3 | nada']);
  assert.match(intervalo.resposta.result.hda,/tosse\. Tempo informado: Uma hora/i);
});

test('forma nominal e repetição com a mesma prova ficam legíveis', () => {
  const r = gerar([['Usa lente de contato?','Uso, mas parei desde que começou.'],['Como está?','Está mais quieto, mas responde.']],
    [linha(1,'uso de lente de contato interrompido'),linha(2,'agitação reduzida, resposta presente; está mais quieto, mas responde')]);
  assert.match(r.resposta.result.hda,/uso de lente de contato, interrompido/i);
  assert.match(r.resposta.result.hda,/está mais quieto, mas responde/i);
  assert.doesNotMatch(r.resposta.result.hda,/usa de|agitação reduzida|[“”]/i);
  assert.equal(r.auditoria.fatos.filter(f => f.linha === 2).length,2);
});

test('negativa com ressalva recupera os dois sentidos sem criar sintoma', () => {
  for (const [resposta, positivo] of [
    ['Não chega a doer, é mais uma areia.','sensação de areia'],
    ['Não dói, é só um ardor.','sensação de ardor'],
    ['Não dói, mas coça.','coça'],
    ['Não dói, só queima.','queima'],
  ]) {
    const r = gerar([['Dói?',resposta]],[linha(1,'dor')]);
    assert.match(r.resposta.result.hda,new RegExp(positivo,'i'));
    assert.match(r.resposta.result.hda,/Nega dor\./);
    assert.ok(!r.auditoria.fatos.some(f => f.valor === 'sim' && f.fato === 'dor'));
  }
  const r = gerar([['Dói?','Não sei, acho que é mais uma areia.']],['1 | nada']);
  assert.doesNotMatch(r.resposta.result.hda,/nega dor|sensação de areia/i);
  const condicao = gerar([['Tem falta de ar?','Não, só quando subo escada.']],[linha(1,'-','falta de ar')]);
  assert.match(condicao.resposta.result.hda,/“Não, só quando subo escada”/);
  assert.doesNotMatch(condicao.resposta.result.hda,/nega falta de ar/i);
  const duvida = gerar([['Tem tosse?','Não, mas acho que tenho febre.']],[linha(1,'febre','tosse')]);
  assert.ok(!duvida.auditoria.fatos.some(f => f.fato === 'febre'));
  const outro = gerar([['Dói?','Minha irmã está com dor.']],[linha(1,'dor')]);
  assert.doesNotMatch(outro.resposta.result.hda,/dor/i);
});

test('mecanismo e contexto explícitos sobrevivem à omissão, sem duplicar o evento', () => {
  for (const [fala, modelo, esperado] of [
    ['Caí na escada ontem.','queda ontem',/caiu na escada ontem/i],
    ['Cortei o braço com uma faca faz duas horas.','corte no braço',/cortou o braço com uma faca há 2 horas/i],
    ['Torci o pé jogando vôlei.','torção do pé',/torção do pé jogando vôlei/i],
  ]) {
    const r = gerar([['O que aconteceu?',fala]],[linha(1,modelo)]);
    assert.match(r.resposta.result.hda,esperado);
    const frase = r.auditoria.frases.find(f => f.campo === 'hda');
    assert.ok(frase.provas.includes(fala));
    assert.equal(r.auditoria.fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim').length,1);
  }
  const negada = gerar([['Caiu?','Não caí da escada.']],[linha(1,'queda da escada')]);
  assert.match(negada.resposta.result.hda,/Nega queda/);
  const incerta = gerar([['O que aconteceu?','Acho que caí da escada.']],[linha(1,'queda da escada')]);
  assert.match(incerta.resposta.result.hda,/“Acho que caí da escada”/);
  assert.ok(!incerta.auditoria.fatos.some(f => f.fato === 'queda da escada'));
  const familiar = gerar([['O que aconteceu?','Minha irmã caiu da escada.']],[linha(1,'queda da escada')]);
  assert.doesNotMatch(familiar.resposta.result.hda,/escada/i);
});

test('termo ouvido na resposta permanece literal e candidato fica entre colchetes', () => {
  for (const fala of ['Tenho dia cheia.','Não tenho dia cheia.','Acho que dia cheia.','Tenho dia cheia e febre.']) {
    const r = gerar([['O que sente?',fala]],[linha(1,'vômito','diarreia')]);
    assert.match(r.resposta.result.hda,/dia cheia \[diarreia\?\]/);
    assert.doesNotMatch(r.resposta.result.hda,/vômito|nega diarreia/i);
    assert.ok(r.auditoria.fatos.every(f => !/diarreia|vômito/.test(f.fato)));
    assert.ok(r.auditoria.descartes.some(f => /vômito/.test(f.linha)));
    assert.ok(r.auditoria.frases.some(f => f.texto.includes('[diarreia?]') && f.provas.includes(fala)));
    assert.equal(r.auditoria.avisos.filter(a => a.motivo.includes('Pode ser diarreia?')).length,1);
  }
  const outroTermo = gerar([['Tem algum sintoma?','Tenho formiga mento.']],[linha(1,'formigamento')]);
  assert.match(outroTermo.resposta.result.hda,/formiga mento \[formigamento\?\]/);
  const repetido = gerar([['Tem dia cheia?','Dia cheia.']],[linha(1,'diarreia')]);
  assert.equal(repetido.auditoria.avisos.filter(a => a.motivo.includes('Pode ser diarreia?')).length,1);
  const conhecido = gerar([['Vomitou?','Vomitou ontem.']],[linha(1,'vômito ontem')]);
  assert.doesNotMatch(conhecido.resposta.result.hda,/\[/);
  const familiar = gerar([['Alguém na família tem sintomas?','Minha irmã tem dia cheia.']],[linha(1,'diarreia')]);
  assert.doesNotMatch(familiar.resposta.result.hda,/diarreia|dia cheia/);
  assert.ok(familiar.auditoria.fatos.every(f => !/diarreia/.test(f.fato)));
  const alimento = gerar([['O que comeu?','Dia cheia.']],[linha(1,'diarreia')]);
  assert.ok(!alimento.auditoria.avisos.some(a => /Pode ser diarreia/.test(a.motivo)));
});

test('termo incerto na pergunta impede trocar a resposta por outro sintoma', () => {
  const r = gerar([['Tem dia cheia também?','Começou de manhã, bem líquida.']],[linha(1,'vômito de manhã')]);
  assert.match(r.resposta.result.hda,/começou de manhã, bem líquida/i);
  assert.doesNotMatch(r.resposta.result.hda,/vômito|diarreia/i);
  assert.ok(r.auditoria.descartes.some(d => d.linha.includes('vômito')));
});

test('queixa principal sai em forma de nome, nunca em primeira pessoa', async () => {
  const { prontuarioPorFatos } = await import('../tools/core-offline/fatos/montar.mjs');
  for (const [fala, esperado] of [['Cortei o dedo com uma faca.', /^corte no dedo/i], ['Caí da escada ontem.', /^queda da escada/i], ['Bati a cabeça na porta.', /^batida na cabeça/i]]) {
    const r = prontuarioPorFatos([{ id: 'x#0', pares: [{ p: 'O que aconteceu?', r: fala, papel: '' }], saida: '1 | paciente | tem: ' + fala + ' | não tem: -' }]);
    assert.match(r.resposta.result.queixa_principal, esperado);
  }
});

test('dois remédios não se cortam, associação fica junta e "só" afirma o que foi dito', async () => {
  const { prontuarioPorFatos } = await import('../tools/core-offline/fatos/montar.mjs');
  const um = (p, r, linha) => prontuarioPorFatos([{ id: 'x#0', pares: [{ p, r, papel: '' }], saida: '1 | paciente | ' + linha }]).resposta.result;
  const m = um('Usa algum remédio?', 'Vitamina D e ferro.', 'tem: vitamina D e ferro | não tem: -').medicacoes;
  assert.match(m, /vitamina d/i); assert.match(m, /ferro/i);
  assert.match(um('Usa bombinha?', 'Formoterol com budesonida, duas vezes por dia.', 'tem: formoterol com budesonida, 2x/dia | não tem: -').medicacoes, /formoterol com budesonida, 2 vezes por dia/i);
  const h = um('Está vomitando?', 'Só golfa um pouco.', 'tem: vômito leve | não tem: -').hda;
  assert.match(h, /golfa/i); assert.doesNotMatch(h, /v[oô]mito/i);
  assert.match(um('Tem dor no peito?', 'Só quando tusso.', 'tem: dor no peito ao tossir | não tem: -').hda, /dor no peito/i);
  assert.match(um('Teve febre ou calafrio?', 'Febre não, calafrio tive ontem à noite.', 'tem: febre ontem à noite | não tem: -').hda, /Nega febre\./);
});
