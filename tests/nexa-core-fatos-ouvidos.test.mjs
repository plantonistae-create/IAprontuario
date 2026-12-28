import test from 'node:test';
import assert from 'node:assert/strict';
import { nomesOuvidos, termosOuvidos } from '../tools/core-offline/fatos/nomes-ouvidos.mjs';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';
import { sha256 } from '../core/lib/util.mjs';

const gerar = (pares, fatos) => prontuarioPorFatos([{ id:'novo#0', pares:pares.map(([p,r]) => ({p,r,papel:'paciente'})),
  saida:fatos.map((f,i) => f == null ? `${i+1} | nada` : `${i+1} | paciente | tem: ${f[0]} | não tem: ${f[1] || '-'}`).join('\n') }], pares.flat().join('\n'));
const sugestoes = t => nomesOuvidos(t).flatMap(a => a.sugestoes);

test('busca fonética geral junta até três palavras e conserva a grafia ouvida', () => {
  for (const [ouvido, nome] of [
    ['a moxi cilina','amoxicilina'], ['ceto profeno','cetoprofeno'], ['omé prasol','omeprazol'],
    ['enala prio','enalapril'], ['sim vastatina','sinvastatina'], ['levou tiroxina','levotiroxina'],
    ['buscou pão','buscopan'], ['um dancetrona','ondansetrona'], ['amlodipim','anlodipino'],
    ['abeclometasona','beclometasona'], ['sulufa','sulfa'],
  ]) {
    const a = nomesOuvidos(ouvido);
    assert.deepEqual(a.flatMap(x => x.sugestoes),[nome],ouvido);
    assert.equal(a[0].ouvido,ouvido);
  }
  for (const t of ['pão','levou','sim','pão levou sim','Só vitamina D','Losartana','ferro']) assert.deepEqual(sugestoes(t),[],t);
  for (const t of ['prednisona','prednisolona','clonazepam','clobazam','hidralazina','hidroclorotiazida','prednisolna','clonazabam','hidroclorazina']) assert.deepEqual(sugestoes(t),[],t);
});

test('nome corrigido pelo modelo volta ao ouvido, com sugestão e prova visíveis; nome ambíguo fica literal', () => {
  const pares = [['Usa remédio?', 'Enala prio 20, uma vez por dia.'], ['Tem alergia?', 'Buscou pão me dá coceira.'],
    ['Usa outro medicamento?', 'Prednisolna 5.'], ['Mais algum remédio?', 'Clonazabam 2.'], ['Outra alergia?', 'A moxi cilina me dá coceira.']];
  const r = gerar(pares,[['enalapril 20, uma vez por dia'],['buscopan'],['prednisolona 5'],['clonazepam 2'],['amoxicilina']]);
  const d = r.resposta.result;
  assert.match(d.medicacoes,/Enala prio \[enalapril\?\] 20, uma vez por dia/);
  assert.match(d.alergias,/Buscou pão \[buscopan\?\] me dá coceira/);
  assert.match(d.alergias,/A moxi cilina \[amoxicilina\?\] me dá coceira/);
  assert.match(d.medicacoes,/prednisolna 5/i);
  assert.match(d.medicacoes,/clonazabam 2/i);
  assert.doesNotMatch(d.medicacoes,/prednisolona|prednisona|clonazepam|clobazam/);
  assert.ok(r.auditoria.fatos.every(f => !/enalapril|buscopan|prednisolona|clonazepam/.test(f.fato)));
  assert.ok(r.auditoria.avisos.some(a => /Sugestão: enalapril.*fatos-pt-br\/1/.test(a.motivo) && a.provas.includes(pares[0][1])));
  assert.equal(r.auditoria.transcricao_sha256,sha256(pares.flat().join('\n')));
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
  assert.equal(r.auditoria.confirmado_pelo_medico,false);
});

test('nome ouvido em resposta direta é preservado quando o modelo omite o par', () => {
  const r = gerar([['Usa algum remédio?', 'Ceto profeno 50.']], [null]);
  assert.match(r.resposta.result.medicacoes,/Ceto profeno \[cetoprofeno\?\] 50/);
  assert.ok(r.auditoria.fatos.some(f => f.origem === 'regra' && f.fato === 'Ceto profeno 50'));
});

test('palavras comuns não viram remédio e busca farmacológica não roda em sintomas', () => {
  const r = gerar([['O que comeu?', 'Pão.'], ['O que aconteceu?', 'Levou tiroxina para a vizinha.'], ['Usa remédio?', 'Sim.'], ['Que medicamento?', 'Pão.']],
    [['pão'],['levou tiroxina para a vizinha'],['sim'],['pão']]);
  assert.doesNotMatch(r.resposta.result.medicacoes,/pão|sim|levotiroxina/i);
  assert.doesNotMatch(r.resposta.result.hda,/\[levotiroxina\?\]/i);
  assert.ok(!r.auditoria.avisos.some(a => /Sugestão: levotiroxina/.test(a.motivo)));
});

test('termo clínico na pergunta gera somente aviso, inclusive sem resposta', () => {
  const pares = [['Tem dia cheia também?', 'Não.'], ['Dói para encolher?', 'Dói.'], ['Enchou?', ''], ['Está com tosse?', 'Não.']];
  const r = gerar(pares,[null,null,null,['-','tosse']]);
  for (const [i,nome] of ['diarreia','engolir','inchou'].entries()) {
    assert.deepEqual(termosOuvidos(pares[i][0]).flatMap(a => a.sugestoes),[nome]);
    assert.ok(r.auditoria.avisos.some(a => a.motivo.includes(`Pode ser ${nome}?`) && a.provas.includes(pares[i][0])));
  }
  assert.doesNotMatch(r.resposta.result.hda,/diarreia|engolir|inchou/i);
  assert.deepEqual(termosOuvidos('Está com tosse?'),[]);
});

test('redação dos pares preserva provas, junta detalhe do local, evita suposição e mantém fala fora da tabela', () => {
  const pares = [['O que houve?', 'Corte no dedo.'], ['Qual dedo?', 'O indicador da mão esquerda.'],
    ['Conseguiu andar?', 'Consegui dar uns passos.'], ['Está ouvindo bem?', 'Ouço bem.'], ['Lavou o corte?', 'Lavei com água.'],
    ['Você é destro?', 'Sou canhoto.'], ['O que fez?', 'Mergulhei na piscina.'], ['A faca estava suja?', 'Estava cortando carne crua.'],
    ['Já fez operação?', 'Não.'], ['Alguma cirurgia?', 'Não.'], ['Quando foi a última menstruação?', 'Faz duas semanas.']];
  const r = gerar(pares,[['corte no dedo'],null,null,null,null,null,null,['faca suja estava cortando carne crua'],['-','operação'],['-','cirurgias'],null]);
  const d = r.resposta.result;
  assert.match(d.hda,/corte no dedo, o indicador da mão esquerda\./i);
  for (const t of ['Conseguiu dar uns passos','Ouve bem','Lavou com água','Canhoto','“Mergulhei na piscina”','faca estava cortando carne crua']) assert.ok(d.hda.toLowerCase().includes(t.toLowerCase()),d.hda);
  assert.doesNotMatch(d.hda,/suja/i);
  assert.equal(d.antecedentes,'Nega cirurgias; Última menstruação há 2 semanas');
  const cirurgia = r.auditoria.frases.find(f => f.texto === 'Nega cirurgias');
  assert.ok(cirurgia.fatos.length >= 2);
  assert.ok(cirurgia.provas.includes(pares[8][0]) && cirurgia.provas.includes(pares[9][0]));
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
});

test('motivo dito é comorbidade com prova, AVC é antecedente; indicação não é inferida', () => {
  const pares = [['Toma medicamento?', 'Sertralina 50 para ansiedade.'], ['Outra doença?', 'Tenho diabetes e já tive um AVC.'], ['Outros remédios?', 'Fluoxetina 20.']];
  const r = gerar(pares,[['sertralina 50'],['diabetes e histórico de acidente vascular cerebral'],['fluoxetina 20']]);
  assert.match(r.resposta.result.comorbidades,/ansiedade/);
  assert.match(r.resposta.result.comorbidades,/diabetes/);
  assert.doesNotMatch(r.resposta.result.comorbidades,/avc|derrame|depressão/i);
  assert.match(r.resposta.result.antecedentes,/AVC/);
  assert.ok(r.auditoria.fatos.some(f => f.tipo === 'doenca' && f.fato === 'ansiedade' && f.provas.includes(pares[0][1])));
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
});
