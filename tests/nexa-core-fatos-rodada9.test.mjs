import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { lerPares } from '../tools/core-offline/fatos/pedacos.mjs';
import { nomesOuvidos } from '../tools/core-offline/fatos/nomes-ouvidos.mjs';
import { MEDICAMENTOS } from '../tools/core-offline/fatos/lexico-v1.mjs';
import { medirTexto } from '../tools/core-offline/ensaio.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';
import { sha256 } from '../core/lib/util.mjs';

function gerar(pares, tamanho = 6) {
  const blocos = [];
  for (let i = 0; i < pares.length; i += tamanho) {
    const grupo = pares.slice(i,i+tamanho);
    blocos.push({id:'inventado#'+blocos.length,
      pares:grupo.map(([p,r]) => ({p,r,papel:'paciente'})),
      saida:grupo.map(([, ,sim,nao],j) => sim == null && nao == null ? (j+1)+' | nada' :
        (j+1)+' | paciente | tem: '+(sim || '-')+' | não tem: '+(nao || '-')).join('\n')});
  }
  const transcricao = pares.map(([p,r]) => p+'\n'+r).join('\n');
  const r = prontuarioPorFatos(blocos,transcricao);
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
  assert.equal(r.auditoria.transcricao_sha256,sha256(transcricao));
  for (const [campo,texto] of Object.entries(r.resposta.result)) {
    assert.equal(r.auditoria.frases.filter(f => f.campo === campo).map(f => f.texto).join(campo === 'hda' ? ' ' : '; '),texto);
  }
  return r;
}
const hda = r => r.resposta.result.hda;
const temProvas = (r,re,...provas) => assert.ok(r.auditoria.frases.some(f => re.test(f.texto) && provas.every(p => f.provas.includes(p))),re.source);

test('lista repetida: prova na resposta pesa mais, prazo tem seu par, número e unidade distinguem fatos', () => {
  const lista = 'tosse seca há 2 semanas; losartana 25 mg; metformina 500 mg; losartana 25 ml; desmaio';
  const r = gerar([
    ['O que sente?','Tosse seca.',lista],
    ['Começou quando?','Umas duas semanas.',lista],
    ['Tem tosse seca?','Sim.',lista],
    ['Qual medicamento usa?','Losartana 25 mg.',lista],
    ['Qual outro medicamento?','Metformina 500 mg.',lista],
    ['Alguma febre?','Não.',lista,'febre'],
  ]);
  assert.match(hda(r),/tosse seca, há cerca de 2 semanas/i);
  assert.match(r.resposta.result.medicacoes,/losartana 25 mg.*metformina 500 mg/i);
  assert.doesNotMatch(hda(r),/desmaio/i);
  assert.doesNotMatch(r.resposta.result.medicacoes,/25 ml/);
  assert.ok(r.auditoria.fatos.some(f => f.fato === 'tosse seca' && f.origem === 'modelo' && f.linha === 1));
  assert.ok(!r.auditoria.fatos.some(f => f.fato === 'tosse seca' && f.origem === 'modelo' && f.linha === 3));
  assert.ok(r.auditoria.fatos.filter(f => f.tipo === 'remedio').every(f => f.linha === 4 && /losartana/i.test(f.fato) || f.linha === 5 && /metformina/i.test(f.fato)));
  temProvas(r,/há cerca de 2 semanas/,'Tosse seca.','Umas duas semanas.');
  for (const f of ['desmaio','losartana 25 ml']) {
    assert.ok(r.auditoria.descartes.some(d => d.linha === f));
    assert.ok(r.auditoria.avisos.some(a => a.motivo.includes(f)));
  }
});

test('lista na linha 1 e empate: só associa à prova única, sem misturar pessoas', () => {
  const r = gerar([
    ['O que sente?','Dor no braço.','dor no braço; febre; calafrios'],
    ['Teve febre?','Sim.'],
    ['Teve calafrios?','Não sei.'],
  ]);
  assert.match(hda(r),/dor no braço.*febre/i);
  assert.doesNotMatch(hda(r),/calafrio/i);
  assert.ok(r.auditoria.fatos.some(f => f.fato === 'febre' && f.linha === 2 && f.origem === 'modelo'));
  assert.ok(r.auditoria.descartes.some(d => d.linha === 'calafrios'));
  const empate = gerar([['Tem tosse?','Sim.','tosse; dor no peito'],['Tem tosse?','Sim.'],['Algo mais?','Nada.']]);
  assert.ok(empate.auditoria.descartes.some(d => d.linha === 'tosse' && /única/.test(d.motivo)));
  assert.ok(!empate.auditoria.fatos.some(f => f.fato === 'tosse' && f.origem === 'modelo'));
  assert.doesNotMatch(hda(empate),/dor no peito/i);
  const parente = gerar([['O que sente?','Tontura.','tontura; asma'],['Seu irmão tem asma?','Sim.'],['Algo mais?','Não.']]);
  assert.doesNotMatch(parente.resposta.result.comorbidades,/asma/);
  assert.doesNotMatch(hda(parente),/asma/);
});

test('tempo aproximado fica aproximado, também se o modelo omitiu a aproximação', () => {
  for (const [fala,esperado] of [['Umas duas semanas.','2 semanas'],['Uns 10 dias.','10 dias'],['Mais ou menos três dias.','3 dias'],['Quase uma hora.','1 hora'],['Dez dias, mais ou menos.','10 dias']]) {
    const r = gerar([['O que sente?','Tosse.','tosse'],['Desde quando?',fala]]);
    assert.match(hda(r),new RegExp('há cerca de '+esperado));
  }
  const inline = gerar([['O que sente?','Tosse há umas duas semanas.','tosse há 2 semanas']]);
  assert.match(hda(inline),/há cerca de 2 semanas/i);
  const exato = gerar([['O que sente?','Tosse.','tosse'],['Desde quando?','Duas semanas.']]);
  assert.match(hda(exato),/há 2 semanas/i);
  assert.doesNotMatch(hda(exato),/cerca de/i);
  const duvida = gerar([['O que sente?','Tosse.','tosse'],['Desde quando?','Acho que dois dias.']]);
  assert.doesNotMatch(hda(duvida),/há cerca de 2 dias/i);
});

test('tempo corrigido substitui a duração, conserva as versões e ignora confirmação do médico', () => {
  for (const correcao of ['Na verdade, começou faz três semanas, não duas.','Na verdade, começou faz 3 semanas, não ou 2. Certo, 3 semanas. Isso.']) {
    const r = gerar([['O que sente?','Tosse.','tosse'],['Começou quando?','Umas duas semanas.'],
      ['Tem febre?','Não.'],['Algo mais?',correcao,'zumbido há 3 semanas'],['Certo, 3 semanas.','Isso.','3 semanas']],2);
    assert.match(hda(r),/tosse, há 3 semanas/i);
    assert.doesNotMatch(hda(r),/2 semanas|zumbido|Certo|Isso/i);
    temProvas(r,/há 3 semanas/,'Umas duas semanas.',correcao);
    assert.ok(r.auditoria.fatos.some(f => /há cerca de 2 semanas/.test(f.fato)));
    assert.ok(r.auditoria.avisos.some(a => /Tempo.*corrigido/.test(a.motivo)));
  }
  const inline = gerar([['O que sente?','Tosse há duas semanas.','tosse há 2 semanas'],['Algo mais?','Na verdade, começou faz três semanas, não duas.']]);
  assert.match(hda(inline),/tosse há 3 semanas/i);
  temProvas(inline,/há 3 semanas/,'Tosse há duas semanas.','Na verdade, começou faz três semanas, não duas.');
  const ambiguo = gerar([['O que sente?','Tosse há duas semanas.','tosse há 2 semanas'],['E a febre?','Febre há duas semanas.','febre há 2 semanas'],['Algo mais?','Na verdade, começou faz três semanas, não duas.']]);
  assert.doesNotMatch(hda(ambiguo),/há 3 semanas/);
  assert.ok(ambiguo.auditoria.avisos.some(a => /qual queixa/.test(a.motivo)));
});

test('resposta estável nega alteração, sem colar a fala ao sintoma nem negar função preservada', () => {
  for (const fala of ['Continuo com o mesmo peso.','O mesmo.','Normal.','Igual.','Como sempre.']) {
    const r = gerar([['Emagreceu?',fala,'emagrecimento']]);
    assert.match(hda(r),/Nega perda de peso/i);
    assert.ok(r.auditoria.fatos.every(f => f.valor === 'nao'));
  }
  const febre = gerar([['Tem febre?','Está normal.','febre']]);
  assert.match(hda(febre),/Nega febre/i);
  assert.ok(!febre.revisao.avisos.some(a => /ao contrário/.test(a)));
  const normal = gerar([['Está conseguindo segurar o xixi?','Estou, normal.','controle de xixi normal']]);
  assert.match(hda(normal),/controle de xixi normal/i);
  assert.doesNotMatch(hda(normal),/nega/i);
  const duvida = gerar([['Emagreceu?','Não sei se o peso está igual.','perda de peso']]);
  assert.doesNotMatch(hda(duvida),/nega perda de peso/i);
});

test('doenças confirmadas vão para comorbidades, sem inferência por remédio ou sintoma', () => {
  for (const nome of ['osteoporose','artrose','gota','refluxo','enxaqueca','labirintite','glaucoma','fibromialgia','depressão','arritmia','hipertireoidismo','anemia','DPOC']) {
    const r = gerar([['Tem '+nome+'?','Tenho.']]);
    assert.equal(r.resposta.result.comorbidades,nome);
    assert.doesNotMatch(hda(r),new RegExp(nome,'i'));
    const n = gerar([['Tem '+nome+'?','Não.']]);
    assert.match(n.resposta.result.comorbidades,/^Nega /i);
  }
  const r = gerar([['Tem osteoporose?','Tenho, descobri ano passado.','osteoporose'],['Usa remédio?','Alendronato uma vez por semana.','alendronato uma vez por semana']]);
  assert.match(r.resposta.result.comorbidades,/osteoporose.*cerca de 1 ano/);
  assert.match(r.resposta.result.medicacoes,/alendronato/);
  const outro = gerar([['Tem gota?','Minha mãe tem.','gota']]);
  assert.doesNotMatch(outro.resposta.result.comorbidades,/gota/);
  const med = gerar([['Usa remédio?','Alendronato.','alendronato']]);
  assert.doesNotMatch(med.resposta.result.comorbidades,/osteoporose/);
});

test('exames prévios guardam nome, tempo e resultado; reação da alergia guarda as duas provas', () => {
  for (const exame of ['endoscopia','ultrassom','cateterismo']) {
    const r = gerar([['Já fez '+exame+'?','Fiz um há três anos, deu normal.']]);
    assert.match(r.resposta.result.antecedentes,new RegExp(exame+' há 3 anos, resultado normal','i'));
    assert.doesNotMatch(hda(r),new RegExp(exame,'i'));
    const negado = gerar([['Já fez '+exame+'?','Nunca.','exame normal']]);
    assert.equal(negado.resposta.result.antecedentes,'Nega '+exame);
  }
  const r = gerar([['Tem alergia?','À penicilina.'],['O que acontece?','Fico todo empolado.','empolamento']],1);
  assert.match(r.resposta.result.alergias,/penicilina.*empol/);
  assert.doesNotMatch(hda(r),/empol/i);
  temProvas(r,/penicilina.*empol/,'À penicilina.','Fico todo empolado.');
  const incerta = gerar([['Tem alergia?','Penicilina e dipirona.'],['O que acontece?','Fico todo empolado.','empolamento']]);
  assert.doesNotMatch(incerta.resposta.result.alergias,/empol/i);
  assert.doesNotMatch(hda(incerta),/empol/i);
  assert.ok(incerta.auditoria.avisos.some(a => /qual substância/.test(a.motivo)));
});

test('complementos e erro conhecido ficam em redação clínica, com prova de cada par', () => {
  const r = gerar([['O que aconteceu?','Caí em cima da mão.','queda na mão'],['Qual mão?','À direita.'],
    ['Quando foi?','Hoje de manhã.'],['De zero a dez, quanto dói?','Uns seis.'],['Inchou?','Enchou bastante e está roxo.']]);
  assert.match(hda(r),/mão direita, hoje de manhã, dor 6\/10/i);
  assert.match(hda(r),/Inchou bastante e está roxo/);
  assert.doesNotMatch(hda(r),/[“”\[]/);
  temProvas(r,/mão direita.*6\/10/,'Caí em cima da mão.','À direita.','Hoje de manhã.','Uns seis.');
  assert.ok(!r.auditoria.avisos.some(a => /Pode ser inchou/.test(a.motivo)));
  const outro = gerar([['O que sente?','Tosse.','tosse'],['Encheu a garrafa?','Enchou bastante.']]);
  assert.doesNotMatch(hda(outro),/inchou/i);
  const escala = gerar([['O que sente?','Enjoo.','enjoo'],['De 0 a 10, quanto enjoa?','Uns seis.']]);
  assert.doesNotMatch(hda(escala),/dor 6\/10/);
});

test('negações equivalentes não se repetem e conservam ambas as provas; não apagam outros hábitos', () => {
  const r = gerar([['Fuma?','Não fumo.','-','fumo'],['Tem tabagismo?','Não.','-','tabagismo'],['Bebe álcool?','Não.','-','álcool']]);
  assert.equal((r.resposta.result.antecedentes.match(/tabagismo/g)||[]).length,1);
  assert.match(r.resposta.result.antecedentes,/nega álcool/i);
  temProvas(r,/Nega tabagismo/,'Não fumo.','Tem tabagismo?');
  const sintomas = gerar([['Vomitou?','Não.','-','vômito'],['Teve vômitos?','Nunca.','-','vômitos']]);
  assert.equal((hda(sintomas).match(/vômito/g)||[]).length,1);
  temProvas(sintomas,/Nega vômito/,'Não.','Nunca.');
});

const lerFixture = nome => JSON.parse(fs.readFileSync(new URL('./fixtures/'+nome,import.meta.url)));
test('rodada 9: critérios originais e novos, sem falsas afirmações e com auditoria de correção', () => {
  const {casos} = lerFixture('core-fatos-pares-saida-real.json');
  const novos = casos.filter(c => c.id.startsWith('nono-'));
  assert.equal(novos.length,2);
  for (const c of novos) {
    const r = prontuarioPorFatos(c.blocos);
    const d = r.resposta.result;
    assert.deepEqual(medirTexto({esperado:{texto:c.esperado}},d),[],c.id);
    assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
    assert.ok(r.auditoria.fatos.every(f => !f.confirmado_pelo_medico));
    assert.equal(r.auditoria.elegivel_avaliacao,false);
    assert.equal(r.auditoria.elegivel_treino,false);
    if (c.id === 'nono-longa') {
      assert.ok(!r.auditoria.fatos.some(f => /desmaio|zumbido/.test(f.fato)));
      assert.ok(r.auditoria.fatos.some(f => f.fato === 'há cerca de 2 semanas'));
      assert.ok(r.auditoria.fatos.some(f => f.fato === 'há 3 semanas'));
      assert.equal((d.antecedentes.match(/tabagismo/g)||[]).length,1);
    } else {
      assert.ok(!r.auditoria.fatos.some(f => /vermelhidão/.test(f.fato)));
      assert.doesNotMatch(d.queixa_principal,/\bca[ií](?=\s|$)/i);
    }
    console.log(c.id,c.esperado.length+'/'+c.esperado.length);
  }
});

test('léxico ampliado: todas as falas das quatro fixtures de fatos, sem sugestões em palavras comuns', () => {
  assert.ok(MEDICAMENTOS.length >= 300 && MEDICAMENTOS.length <= 380);
  assert.equal(new Set(MEDICAMENTOS).size,MEDICAMENTOS.length);
  for (const nome of ['alendronato','risedronato','rosuvastatina','cálcio','insulina nph','ceftriaxona','bupropiona','timolol','mometasona','candesartana']) {
    assert.ok(nomesOuvidos(nome).some(a => a.exato),nome);
  }
  const falas = new Set();
  const adicionar = texto => {
    for (const linha of texto.split(/\r?\n/)) {
      const t = linha.replace(/^\d+[.)|:]?\s+/,'').replace(/^(?:médico|paciente|mãe|pai|acompanhante|incerto)\s*:\s*/i,'').trim();
      if (t) falas.add(t);
    }
  };
  for (const nome of ['core-fatos-saida-real.json','core-fatos-saida-real-2.json','core-fatos-linhas-saida-real.json','core-fatos-pares-saida-real.json']) {
    const fixture = lerFixture(nome);
    for (const p of fixture.pedacos || []) adicionar(p.conversa);
    for (const c of fixture.casos || []) {
      if (c.transcricao) adicionar(c.transcricao);
      for (const p of c.pedacos || []) adicionar(p.numerado);
      for (const f of c.falas || []) adicionar(f.texto);
      for (const b of c.blocos || []) for (const par of lerPares(b.pares)) { adicionar(par.p); adicionar(par.r); }
    }
  }
  // Nomes ouvidos de medicamentos nas fixtures, incluindo os incertos.
  // Nunca autoriza escolher um candidato quando há mais de um possível.
  const ouvidos = {
    'a moxicilina':'amoxicilina', sufa:'sulfa', 'de pirona':'dipirona', 'enala prio':'enalapril',
    'sim vastatina':'sinvastatina', 'levou tiroxina':'levotiroxina', amlodipim:'anlodipino',
    sulufa:'sulfa', abeclometasona:'beclometasona', 'buscou pao':'buscopan',
    'um dancetrona':'ondansetrona', enalaprio:'enalapril', adipirona:'dipirona',
    oxicilina:null, 'na fazolina':'nafazolina', 'a zipromicina':'azitromicina', 'a ciclovir':'aciclovir', 'na proxeno':'naproxeno', predinizona:'prednisona', metrazol:null, duvastatina:null, alembronato:'alendronato', clonazeta:'clonazepam',
  };
  const t = performance.now();
  for (const fala of falas) for (const achado of nomesOuvidos(fala)) if (!achado.exato) {
    assert.ok(Object.hasOwn(ouvidos,achado.nome),achado.ouvido);
    const esperado = ouvidos[achado.nome];
    assert.deepEqual(achado.sugestoes,esperado ? [esperado] : [],achado.ouvido);
  }
  const ms = performance.now()-t;
  assert.ok(falas.size >= 1000);
  assert.ok(ms < 10000,'Busca demorou mais de 10 s');
  console.log('Falas distintas:',falas.size,'; busca:',ms.toFixed(1),'ms');
  for (const fala of ['pra mim','líquidas ou','vitamina','pão','água','comida','normal','igual','quase todo dia']) assert.deepEqual(nomesOuvidos(fala),[],fala);
  const exame = gerar([['Como estava o cálcio?','Cálcio baixo.','cálcio baixo']]);
  assert.doesNotMatch(exame.resposta.result.medicacoes,/cálcio/i);
  const amb = nomesOuvidos('duvastatina')[0];
  assert.deepEqual(amb.sugestoes,[]);
  assert.ok(amb.alternativas.includes('rosuvastatina') && amb.alternativas.length > 1);
});
