import test from 'node:test';
import assert from 'node:assert/strict';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';
import { sha256 } from '../core/lib/util.mjs';

function gerar(pares) {
  const conversa = pares.flatMap(([p,r]) => [p,r]).join('\n');
  const r = prontuarioPorFatos(pares.map(([p,r,sim,nao],i) => ({
    id:'inventado#'+i, pares:[{p,r,papel:'paciente'}],
    saida:'paciente | tem: '+(sim || '-')+' | não tem: '+(nao || '-'),
  })),conversa);
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
  assert.equal(r.auditoria.transcricao_sha256,sha256(conversa));
  assert.equal(r.auditoria.confirmado_pelo_medico,false);
  assert.equal(r.auditoria.elegivel_avaliacao,false);
  assert.equal(r.auditoria.elegivel_treino,false);
  return r;
}
const docs = r => r.resposta.result;
const prova = (r,campo,re,fala) => assert.ok(r.auditoria.frases.some(f =>
  f.campo === campo && re.test(f.texto) && f.fatos.length && f.provas.includes(fala)),re.source);
const aviso = (r,re,fala) => assert.ok(r.auditoria.avisos.some(a =>
  re.test(a.motivo) && a.provas.includes(fala)),re.source);

test('nome partido vem da fala, inclusive em uso anterior; sugestão não vira fato', () => {
  const pares = [
    ['Qual medicamento usa?','Tomo a tenolol de 25.','tenolol 25'],
    ['O que passou no local?','Usei de pirona ontem.','pirona'],
    ['Que outro remédio usa?','Prednisolna 5.','prednisolona 5'],
  ];
  const r = gerar(pares);
  prova(r,'medicacoes',/a tenolol \[atenolol\?\] 25/i,pares[0][1]);
  prova(r,'hda',/de pirona \[dipirona\?\]/i,pares[1][1]);
  assert.match(docs(r).medicacoes,/Prednisolna 5/i);
  assert.doesNotMatch(docs(r).medicacoes,/prednisolona|prednisona/i);
  aviso(r,/Nome incerto/,pares[2][1]);
  assert.ok(r.auditoria.fatos.every(f => !/atenolol|dipirona|prednisolona/i.test(f.fato)));
  const fora = gerar([['O que sua irmã usa?','Ela toma a tenolol.','atenolol']]);
  assert.doesNotMatch(docs(fora).medicacoes,/tenolol/i);
});

test('sem jejum conserva o ouvido, dose duvidosa recebe aviso e dose sem nome fica literal', () => {
  const pares = [
    ['Qual medicamento de manhã?','O meprazol sem jejum.','omeprazol 100 em jejum'],
    ['Que outro remédio usa?','Trinta gotas.','30 gotas'],
  ];
  const r = gerar(pares);
  prova(r,'medicacoes',/O meprazol \[omeprazol\?\] sem jejum/i,pares[0][1]);
  assert.doesNotMatch(docs(r).medicacoes,/100|cem em jejum/i);
  aviso(r,/confira a dose.*cem em jejum/i,pares[0][1]);
  prova(r,'medicacoes',/\[nome não ouvido\] Trinta gotas/i,pares[1][1]);
  const passado = gerar([['Que remédio tomou?','Tomei 40 mg.','40 mg']]);
  assert.match(docs(passado).hda,/fez uso de \[nome não ouvido\] 40 mg/i);
  assert.doesNotMatch(docs(passado).medicacoes,/40/);
  const soNumero = gerar([['Qual remédio toma?','Quarenta.','40']]);
  assert.match(docs(soNumero).medicacoes,/\[nome não ouvido\] Quarenta/i);
  const normal = gerar([['Qual medicamento usa?','Omeprazol 20 em jejum.','omeprazol 20 em jejum']]);
  assert.match(docs(normal).medicacoes,/omeprazol 20 em jejum/i);
  assert.ok(!normal.auditoria.avisos.some(a => /cem em jejum/.test(a.motivo)));
});

test('orações independentes omitidas mantêm a polaridade e a prova do par', () => {
  const pares = [
    ['Está aceitando o peito?','Está mamando, mas dormindo pouco.','mamando'],
    ['Como foi o episódio?','Bebeu água e vomitou duas vezes.','bebeu água'],
    ['Tem tosse?','Dorme mal, mas tosse não.','dorme mal'],
  ];
  const r = gerar(pares);
  prova(r,'hda',/dormindo pouco/i,pares[0][1]);
  prova(r,'hda',/vômitos duas vezes/i,pares[1][1]);
  prova(r,'hda',/nega[^.]*tosse/i,pares[2][1]);
  for (const [fato,valor] of [['dormindo pouco','sim'],['vomitou duas vezes','sim'],['tosse','nao']])
    assert.ok(r.auditoria.fatos.some(f => f.fato === fato && f.valor === valor && f.origem === 'regra'),fato);
});

test('dúvida, sujeito diferente e trecho nominal sem prova única deixam aviso sem novo achado', () => {
  const pares = [
    ['O que está sentindo?','Tenho enjoo e dor no quadril.','enjoo'],
    ['O que mais sente?','Tenho enjoo, mas talvez esteja com dor na nuca.','enjoo'],
    ['Está com tosse?','Minha irmã está tossindo.','tosse'],
  ];
  const r = gerar(pares);
  aviso(r,/detalhe.*dor no quadril/i,pares[0][1]);
  aviso(r,/detalhe.*talvez.*dor na nuca/i,pares[1][1]);
  assert.doesNotMatch(docs(r).hda,/quadril|nuca|tosse/i);
  assert.ok(!r.auditoria.fatos.some(f => f.tipo === 'sintoma' && /quadril|nuca|tosse/i.test(f.fato)));
  const unica = gerar([['Qual a queixa?','Dor na canela com irradiação para a coxa.','dor na canela']]);
  aviso(unica,/detalhe.*coxa/i,'Dor na canela com irradiação para a coxa.');
  assert.doesNotMatch(docs(unica).hda,/coxa/i);
  const negativa = gerar([['O tornozelo trava?','Trava não, mas parece frouxo.','tornozelo frouxo']]);
  prova(negativa,'hda',/nega travamento/i,'Trava não, mas parece frouxo.');
  aviso(negativa,/parece frouxo/i,'Trava não, mas parece frouxo.');
  assert.doesNotMatch(docs(negativa).hda,/frouxo/i);
  const alergia = gerar([['Tem alergia a algum medicamento?','Tenho a contraste, fiquei toda empolada.','contraste']]);
  prova(alergia,'alergias',/contraste.*empolada/i,'Tenho a contraste, fiquei toda empolada.');
  assert.doesNotMatch(docs(alergia).hda,/empolada/i);
  const incerto = gerar([['Tem dor ao pisar?','Não sei, talvez quando corro.','dor ao pisar']]);
  assert.ok(!incerto.auditoria.fatos.some(f => f.valor === 'sim' && /dor ao pisar/i.test(f.fato)));
});

test('redação de intensidade, tempo, vacinação e remédio usado para a queixa', () => {
  const pares = [
    ['A dor está incomodando?','Dor sete.','dor 7'],
    ['Há quanto tempo?','Uns sete.','há cerca de 7'],
    ['Quando tomou a vacina de tétano?','Tomei há uns quatro meses.','vacina há 4 meses'],
    ['Tomou algum remédio para a dor?','Não tomei nada.','-','remédio para dor'],
  ];
  const r = gerar(pares);
  prova(r,'hda',/dor de intensidade 7 \(escala não informada\)/i,pares[0][1]);
  assert.doesNotMatch(docs(r).hda,/7\/10|há cerca de 7[. ]|uns sete/i);
  aviso(r,/unidade do tempo/i,pares[1][1]);
  assert.match(docs(r).antecedentes,/vacina de tétano: tomada há uns quatro meses/i);
  // Remédio não tomado fica na conferência, nunca no texto.
  assert.ok(r.auditoria.fatos.some(f => f.valor === 'nao' && /remédio para dor/.test(f.fato)));
  assert.doesNotMatch(docs(r).hda,/remédio/i);
  assert.doesNotMatch(docs(r).medicacoes,/dor/i);
});

test('resposta descritiva não vira negativa do que foi perguntado', () => {
  const r = gerar([
    ['O que sente?','Fraqueza.','fraqueza'],
    ['Perdeu peso?','Baixei quatro quilos.','perda de quatro quilos','perda de peso'],
    ['Teve bolinhas no corpo?','Saíram no braço.','bolinhas no braço','bolinhas no corpo'],
    ['Tem tosse?','Não.','-','tosse'],
  ]);
  assert.doesNotMatch(docs(r).hda,/nega[^.]*(?:peso|corpo)/i);
  prova(r,'hda',/nega tosse/i,'Não.');
});

test('duas negativas com nem são registradas; "nem tive tempo" não vira sintoma', () => {
  const r = gerar([['O que sente?','Dor na barriga.','dor na barriga'],['Vomitou?','Nem vomitei nem tive febre.','-','vômito']]);
  assert.match(docs(r).hda,/nega[^.]*vômito/i); assert.match(docs(r).hda,/nega[^.]*febre/i);
  const s = gerar([['O que sente?','Dor na barriga.','dor na barriga'],['Vomitou?','Nem vomitei nem tive tempo.','-','vômito']]);
  assert.doesNotMatch(docs(s).hda,/tempo/i);
});

test('parente atendido é o paciente; pai dele continua sendo familiar', () => {
  const montar = pares => prontuarioPorFatos(pares.map(([p,r,saida],i) => ({id:'p#'+i,pares:[{p,r,papel:'paciente'}],saida}))).resposta.result;
  const mae = montar([['O que aconteceu com a sua mãe?','Ela está tonta desde cedo.','mãe | tem: tontura desde cedo | não tem: -']]);
  assert.match(mae.hda,/tont/i); assert.doesNotMatch(mae.antecedentes,/mãe/i);
  const avo = montar([['O que ele sente?','Dor na perna.','paciente | tem: dor na perna | não tem: -'],['E o pai dele, tem alguma doença?','O pai dele tem diabetes.','pai | tem: diabetes | não tem: -']]);
  assert.doesNotMatch(avo.comorbidades,/diabetes/i);
});

test('alergia dita com pergunta mal ouvida, medida sem febre e remédio de uso diário', () => {
  const r = gerar([
    ['O que sente?','Dor no pé.','dor no pé'],
    ['E há remédio?','Tenho a dipirona, coceira no corpo.','dipirona; coceira'],
    ['Teve febre?','Deu trinta e seis e oito.','febre de 36,8 °C'],
    ['Já está tratando?','Enalapril dez, duas vezes ao dia.','enalapril 10, duas vezes ao dia'],
  ]);
  assert.match(docs(r).alergias,/dipirona/i); assert.doesNotMatch(docs(r).medicacoes,/dipirona/i);
  aviso(r,/confira a alergia/i,'Tenho a dipirona, coceira no corpo.');
  assert.doesNotMatch(docs(r).hda,/febre de 36/i);
  assert.match(docs(r).medicacoes,/enalapril 10/i);
  const uso = gerar([['O que sente?','Dor no pé.','dor no pé'],['Tomou algo?','Tomei a dipirona e deu coceira.','dipirona']]);
  assert.doesNotMatch(docs(uso).hda,/nega/i);
  const febre = gerar([['O que sente?','Febre.','febre'],['Quanto deu a febre?','Trinta e oito e meio.','febre de 38,5 °C']]);
  assert.match(docs(febre).hda,/38,5/);
});
