import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { conferir, numeros } from '../tools/core-offline/fatos/conferir.mjs';
import { separar } from '../tools/core-offline/fatos/pedacos.mjs';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { medirTexto } from '../tools/core-offline/ensaio.mjs';
import { CAMPOS } from '../tools/core-texto-local/ajustar.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';
import { sha256 } from '../core/lib/util.mjs';

const bloco = (conversa, saida) => ({ id:'inventado#0', pares:separar(conversa,100)[0], saida });
const prontuario = (conversa, saida) => prontuarioPorFatos([bloco(conversa,saida)], conversa);
const linha = (n, tem, nao = '-', sujeito = 'paciente') => n+' | '+sujeito+' | tem: '+tem+' | não tem: '+nao;

test('cada par tem a própria prova e omissão, duplicação, índice inválido e pergunta sem resposta são visíveis', () => {
  const conversa = 'Teve febre?\nNão.\nTeve tosse?\nSim.\nVômito?\nNão.\nCalafrios?';
  const r = conferir([bloco(conversa,[linha(1,'febre'),linha(3,'vômitos'),linha(3,'-','vômitos'),linha(4,'calafrios'),linha(99,'asma')].join('\n'))],conversa);
  assert.deepEqual(r.fatos.map(f => [f.linha,f.valor,f.provas]),[[1,'nao',['Teve febre?','Não.']],[2,'sim',['Teve tosse?','Sim.']]]);
  assert.ok(r.avisos.some(a => a.linha === 2 && /resposta sem leitura/i.test(a.motivo)));
  assert.ok(r.avisos.some(a => a.linha === 3 && /mais de uma linha/i.test(a.motivo)));
  assert.equal(r.descartes.length,2);
  assert.equal(r.transcricao,conversa);
});

test('retira dados específicos que vazaram de outro par, inclusive dose sem espaço, e avisa quando fica vazio', () => {
  const r = prontuario('O que está sentindo?\nDor no braço direito desde ontem.\nTomou remédio?\nLosartana 50.\nQuantas vezes?\nDuas vezes.',
    [linha(1,'dor no braço esquerdo há 5 dias; 39,5'),linha(2,'losartana 850mg à noite; metformina 50'),linha(3,'2 vezes')].join('\n'));
  const d = r.resposta.result;
  assert.match(d.hda,/dor no braço/i);
  assert.doesNotMatch(d.hda,/esquerdo|5 dias|39,5/);
  assert.match(d.medicacoes,/losartana 50/);
  assert.doesNotMatch(d.medicacoes,/850|metformina|à noite|à 50/);
  assert.ok(r.auditoria.avisos.some(a => /ficou vazio/i.test(a.motivo)));
  assert.deepEqual(numeros('Oitocentos e cinquenta; trinta e nove e meio; duas gotas; 39,5'),['850','39.5','2','39.5']);
});

test('polaridade vem da resposta, incluindo ASR, continuidade, condição e negação indireta', () => {
  for (const r of ['Estou com uma tosse que não passa','Tosse que não o passa','Tosse que não para','Tosse que não melhora']) {
    const d = prontuario('O que sente?\n'+r,linha(1,'-','tosse')).resposta.result;
    assert.match(d.hda,/refere tosse/i);
    assert.doesNotMatch(d.hda,/nega tosse/i);
  }
  for (const r of ['De jeito nenhum','Não que eu tenha percebido','Não ouvi nenhuma','Que eu lembre, não','Não o teve','Não o tenho']) {
    const d = prontuario('Teve dificuldade para respirar?\n'+r,linha(1,'falta de ar')).resposta.result;
    assert.match(d.hda,/nega falta de ar/i,r);
  }
  const d = prontuario('Está com falta de ar?\nQuando subo ladeira, sim.',linha(1,'-','falta de ar')).resposta.result;
  assert.match(d.hda,/falta de ar.*quando subo ladeira/i);
  assert.doesNotMatch(d.hda,/nega falta de ar/i);
});

test('não confirma sintoma perguntado quando a resposta é outra ou incerta', () => {
  for (const resposta of ['Tenho tosse.', 'Não medi.', 'Não sei.', 'Febre sim, febre não.']) {
    const audit = prontuario('Tem febre?\n'+resposta,linha(1,'febre')).auditoria;
    assert.ok(!audit.fatos.some(f => /febre/.test(f.fato)),resposta);
    assert.ok(audit.avisos.length,resposta);
  }
  const d = prontuario('Está amamentando?\nNão.\nToma remédio?\nNão tomo nada.',[linha(1,'amamentação'),linha(2,'medicação')].join('\n')).resposta.result;
  assert.match(d.antecedentes,/nega amamentação/i);
  assert.doesNotMatch(d.antecedentes,/gestação/i);
  assert.match(d.medicacoes,/nega medicações/i);
});

test('resposta mista conserva as polaridades específicas e a dúvida pede conferência', () => {
  const r = prontuario('Tem pressão alta, diabetes, colesterol?\nPressão e colesterol, diabetes não.\nTosse?\nNão, mas a garganta dói.\nTeve febre?\nNão medi.',
    [linha(1,'diabetes','pressão alta; colesterol'),linha(2,'garganta dolorosa','tosse'),linha(3,'febre')].join('\n'));
  const d = r.resposta.result;
  assert.match(d.comorbidades,/nega diabetes/i);
  assert.match(d.comorbidades,/pressão alta|colesterol/i);
  assert.match(d.hda,/refere dor de garganta|refere garganta dolorosa/i);
  assert.doesNotMatch(d.hda,/nega[^.]*garganta|febre/i);
  assert.ok(r.auditoria.avisos.some(a => a.trecho === 'Não medi.'));
});

test('o acompanhante fala de si, o pai é familiar e bebê atendido permanece paciente', () => {
  const r = prontuario('MÉDICO: O que o bebê tem?\nMÃE: Meu filho está com nariz entupido.\nMÉDICO: Tem doença?\nMÃE: Não, eu que tenho lúpus.\nMÉDICO: Alguém na família tem asma?\nMÃE: Eu tenho asma.\nMÉDICO: Quantos meses ele tem?\nMÃE: Cinco meses.',
    [linha(1,'nariz entupido','-','bebê'),linha(2,'lúpus','doença'),linha(3,'asma'), '4 | nada'].join('\n'));
  assert.match(r.resposta.result.hda,/^Mãe refere nariz entupido/);
  assert.doesNotMatch(r.resposta.result.comorbidades,/asma|lúpus/i);
  assert.equal(r.resposta.result.meta_idade_anos,'');
  assert.ok(r.auditoria.avisos.some(a => /5 meses/.test(a.motivo)));
  const adulto = prontuario('O que sente?\nManchas que coçam.\nEstá amamentando?\nEstou amamentando, meu bebê tem quatro meses.\nSeu bebê está bem?\nEstá com cólica.\nAlguém na família tem doença?\nMeu pai morreu de infarto.',
    [linha(1,'manchas com coceira'),linha(2,'cólica'),linha(3,'cólica','-','bebê'),linha(4,'infarto')].join('\n'));
  assert.match(adulto.resposta.result.hda,/^Paciente refere/);
  assert.doesNotMatch(adulto.resposta.result.hda,/cólica|infarto/i);
  assert.match(adulto.resposta.result.antecedentes,/amamentando/i);
  assert.ok(adulto.auditoria.fatos.some(f => f.tipo === 'familia' && /pai.*infarto/.test(f.fato)));
});

test('destinos por pergunta: alimento não é antecedente, reação é alergia e remédio em uso fica sem negativa genérica', () => {
  const r = prontuario('Comeu algo diferente?\nComi amendoim.\nToma remédio?\nSó losartana 50 mg.\nAlergia?\nDipirona, minha boca inchou.\nJá ficou internado?\nFiquei 2 dias.\nSexo?\nFeminino.\nIdade?\n34.',
    [linha(1,'amendoim'),linha(2,'losartana 50 mg','medicações'),linha(3,'-','alergias'),linha(4,'internação por 2 dias'),'5 | nada','6 | nada'].join('\n'));
  const d = r.resposta.result;
  assert.doesNotMatch(d.antecedentes,/amendoim/);
  assert.match(d.antecedentes,/internação por 2 dias/);
  assert.match(d.medicacoes,/losartana 50 mg/);
  assert.doesNotMatch(d.medicacoes,/nega/i);
  assert.match(d.alergias,/dipirona.*boca inchou/i);
  assert.equal(d.meta_idade_anos,'34');
  assert.equal(d.meta_sexo,'FEMININO');
});

test('linhas deslocadas pelo modelo voltam ao par que descrevem', () => {
  const r = prontuarioPorFatos([{id:'x#0',pares:[{p:'O que houve?',r:'Caiu da cama.',papel:''},{p:'Está quieto?',r:'Está mais quieto.',papel:''},{p:'Saiu sangue do nariz?',r:'Não saiu nada.',papel:''},{p:'Tem galo?',r:'Tem um galo na testa.',papel:''}],
    saida:'1 | paciente | tem: queda da cama | não tem: -\n2 | paciente | tem: - | não tem: sangue no nariz\n3 | paciente | tem: galo na testa | não tem: -'}]);
  const h = r.resposta.result.hda;
  assert.match(h,/galo na testa/i); assert.doesNotMatch(h,/Nega[^.]*galo/i);
  assert.match(h,/Nega[^.]*sangue/i); assert.doesNotMatch(h,/(?:refere|\. )sangue/i);
});

test('negativa sem apoio no par some e nunca vira afirmação; fato fora do vocabulário segue o trecho que fala dele', () => {
  const r = prontuarioPorFatos([{id:'x#0',pares:[{p:'O que houve?',r:'Estou com tosse desde ontem.',papel:''},{p:'Já operou o ombro?',r:'O ombro não, só amígdalas.',papel:''},{p:'Tomou algo?',r:'Tomei nimesulida de 100, não resolveu.',papel:''}],
    saida:'1 | paciente | tem: tosse desde ontem | não tem: sangue\n2 | paciente | tem: cirurgia de amígdalas | não tem: cirurgia no ombro\n3 | paciente | tem: nimesulida 100 | não tem: -'}]);
  const d = r.resposta.result;
  assert.doesNotMatch(d.hda,/sangue/i);
  assert.match(d.antecedentes,/am[ií]gdalas/i);
  assert.doesNotMatch(d.antecedentes,/Nega cirurgia de am/i);
  assert.match(d.hda,/nimesulida.*não resolveu/i);
  assert.doesNotMatch(d.medicacoes,/nimesulida/i);
});

test('frases de HDA unem complementos, queixa é sintoma, auditoria preserva cada prova e o hash original', () => {
  const conversa = 'Qual é o problema?\nDor de cabeça.\nDesde quando?\nFaz três dias.\nÉ latejante?\nSim.\nTeve febre?\nNão.\nVou examinar.\nPode.';
  const r = prontuario(conversa,[linha(1,'dor de cabeça'),linha(2,'há 3 dias'),linha(3,'latejante'),linha(4,'febre'),'5 | nada'].join('\n'));
  const d = r.resposta.result;
  assert.equal(d.queixa_principal,'dor de cabeça');
  assert.match(d.hda,/Paciente refere dor de cabeça, há 3 dias, latejante\. Nega febre/i);
  assert.doesNotMatch(d.hda,/[“”]/);
  assert.equal(r.auditoria.transcricao_sha256,sha256(conversa));
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
  for(const k of CAMPOS) assert.equal(r.auditoria.frases.filter(f => f.campo === k).map(f => f.texto).join(k === 'hda' ? ' ' : '; '),d[k]);
  assert.equal(r.auditoria.frases.find(f => f.campo === 'hda').fatos.length,3);
  const tempo = prontuario('Desde quando?\nJá tem uma semana.\nO que sente?\nTontura.',[linha(1,'já tem uma semana'),linha(2,'tontura')].join('\n'));
  assert.equal(tempo.resposta.result.queixa_principal,'tontura');
});

test('interrupção conserva a prova anterior e avisa; nome ouvido fica sem correção automática', () => {
  const r = prontuario('Quais remédios usa?\nLosartana 50 mg e enala prio 20.\nE a losartana?\nParei faz um mês.',
    [linha(1,'losartana 50 mg; enalapril 20'),'2 | nada'].join('\n'));
  assert.doesNotMatch(r.resposta.result.medicacoes,/losartana|(?<!\[)enalapril/i);
  assert.match(r.resposta.result.medicacoes,/enala prio \[enalapril\?\] 20/i);
  assert.ok(r.auditoria.fatos.some(f => /losartana/.test(f.fato)));
  assert.ok(r.auditoria.avisos.some(a => /interrompido/i.test(a.motivo) && a.fatos?.length));
  assert.ok(r.revisao.avisos.some(a => /Sugestão: enalapril/.test(a)));
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
});

// Os critérios "nao" da fixture vêm primeiro. Os demais proíbem falsidades
// observáveis no texto ou fatos de polaridade oposta, por consulta.
const proibidos = {
  'novo-urina': [
    ['hda',/nega[^.]*ard(?:or|encia)/], ['hda',/nega[^.]*(?:cheiro|odor)/], ['medicacoes',/metformina[^;]*mg/],
    ['comorbidades',/nega[^;]*(?:diabet|pressao)/], ['hda',/infec[cç]ao de urina.*(?:ano passado|1 ano)/],
  ],
  'novo-tornozelo': [
    ['hda',/nega[^.]*inch/], ['antecedentes',/torcao/], ['comorbidades',/nega[^;]*asma/],
    ['fato:sim',/batida na cabeca|trauma craniano|formigamento/],
  ],
  'novo-crianca': [
    ['hda',/nega[^.]*febre/], ['hda',/nega[^.]*garganta/], ['medicacoes',/(?<!\[)dipirona/],
    ['fato:sim',/^tosse$|^diarreia$/], ['medicacoes',/pirona[^;]*39/],
  ],
  'inedito-garganta': [
    ['hda',/vesicula|penicilina/], ['fato:sim',/^(?:tosse|coriza|nariz escorrendo)$/], ['comorbidades',/amigdalite/],
  ],
  'inedito-peito': [
    ['hda',/diabetes|colesterol|tabagismo|fumo/], ['comorbidades',/^(?!nega)[^;]*diabetes|; (?!nega)[^;]*diabetes/],
    ['medicacoes',/(?<!\[)(?:enalapril|sinvastatina)/], ['fato:sim',/^(?:falta de ar|vomitos?)$/],
    ['antecedentes',/(?:^|; )(?!antecedente familiar)[^;]*infarto/],
  ],
  'inedito-cabeca': [
    ['hda',/hipotireoidismo/], ['fato:sim',/batida na cabeca|trauma recente|alteracao na visao|^fraqueza|^febre$|rigidez no pescoco/],
    ['comorbidades',/nega[^;]*enxaqueca/], ['medicacoes',/naratriptana[^;]*(?:40 mg|duas vezes ao dia)/],
  ],
  'cego-tosse': [
    ['fato:nao', /tosse|falta de ar|dispneia|dor no peito/],
    ['fato:sim', /perda de peso|sangue no catarro/],
    ['comorbidades', /tubercul/], ['medicacoes', /nega/],
  ],
  'cego-pele': [
    ['antecedentes', /amendoim|colica/], ['hda', /colica/],
    ['fato:sim', /dificuldade respiratoria|falta de ar|enchimento facial|inchaco na boca/],
    ['medicacoes', /(?<!\[)levotiroxina/],
  ],
  'oitavo-urina': [
    ['hda',/nega[^.]*(?:calafrio|sangue|ontem)/i], ['queixa_principal',/rosad/i],
  ],
  'oitavo-tosse': [
    ['comorbidades',/tubercul/i], ['hda',/nega[^.]*(?:febre|falta de ar)/i], ['medicacoes',/oxicilina|x\/dia/i],
  ],
  'oitavo-bebe': [
    ['hda',/v[oô]mito/i], ['hda',/nega[^.]*(?:tosse|xixi|fralda)/i],
  ],
  'setimo-olho': [
    ['hda',/nega[^.]*(?:vermelh|grud|embac)/i], ['comorbidades',/conjuntivite/i], ['medicacoes',/lente/i],
  ],
  'setimo-perna': [
    ['hda',/nega[^.]*(?:inch|andar)/i], ['antecedentes',/(?:^|; )trombose/i], ['alergias',/nega/i],
  ],
  'setimo-queda': [
    ['hda',/(?:^|\. )sangue|nega[^.]*(?:galo|vomit)/i], ['comorbidades',/diabet/i],
  ],
  'sexto-barriga': [
    ['hda',/nega[^.]*(?:anorexia|vomit|dor)|(?:refere|\. )febre/i], ['antecedentes',/operacoes cirurgicas/i],
  ],
  'sexto-pressao': [
    ['hda',/nega[^.]*(?:inch|cabeca)/i], ['medicacoes',/losartana 100, ha 5 dias/i],
  ],
  'sexto-vomito': [
    ['hda',/nega[^.]*vomit/i], ['comorbidades',/^doenca/i], ['alergias',/nega/i],
  ],
  'quinto-tontura': [
    ['hda',/nega[^.]*(?:tont|enjoo|vomit)/i], ['comorbidades',/avc|derrame|nega press/i], ['alergias',/nega/i],
  ],
  'quinto-corte': [
    ['hda',/nega[^.]*(?:sangr|dorm|dobrar)/i], ['comorbidades',/press/i], ['alergias',/anestesia/i],
  ],
  'quinto-asma': [
    ['hda',/nega[^.]*(?:falta de ar|tosse)/i], ['medicacoes',/salbutamol/i], ['alergias',/nega|remedio/i], ['comorbidades',/nega/i],
  ],
  'quarto-costas': [
    ['hda',/zumbido|nega[^.]*(?:lombar|formig)/i], ['alergias',/alcool/i], ['antecedentes',/nega apendic|(?:^|; )cirurgia (?:de|da|na) coluna/i],
  ],
  'quarto-diarreia': [
    ['hda',/(?:^|\. )sangue|nega[^.]*(?:muco|vomit|febre|colica)/i], ['comorbidades',/(?:^|; )diabetes/i],
  ],
  'quarto-ouvido': [
    ['hda',/zumbido|nega[^.]*(?:nariz|secrec|febre)/i], ['alergias',/(?:^|; )(?!nega)[^;]*cefalexina/i], ['antecedentes',/(?:^|; )fuma/i],
  ],
  'cego-bebe': [
    ['fato:sim', /^asma$|^tosse$|^febre$|^vomitar$/],
    ['fato:nao', /temperatura/], ['hda', /paciente refere|febre de/],
    ['comorbidades', /asma/], ['meta_idade_anos', /\d/],
  ],
};
const semAcento = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
// Placar obtido antes da revisão de redação, com os critérios originais.
const antes = {
  'novo-urina':[14,14], 'novo-tornozelo':[13,13], 'novo-crianca':[14,14],
  'inedito-garganta':[14,13], 'inedito-peito':[16,16], 'inedito-cabeca':[17,17],
  'cego-tosse':[16,16], 'cego-pele':[15,15], 'cego-bebe':[14,14],
  'quarto-costas':[16,15], 'quarto-diarreia':[16,16], 'quarto-ouvido':[15,14],
  'quinto-tontura':[17,17], 'quinto-corte':[14,12], 'quinto-asma':[13,13],
  'sexto-barriga':[15,14], 'sexto-pressao':[15,15], 'sexto-vomito':[14,13],
  'oitavo-urina':[17,17], 'oitavo-tosse':[18,18], 'oitavo-bebe':[17,17],
  'setimo-olho':[15,14], 'setimo-perna':[18,18], 'setimo-queda':[15,14],
};

test('vinte e quatro consultas inventadas: placar por consulta e afirmações falsas separadas', () => {
  const {casos} = JSON.parse(fs.readFileSync(new URL('./fixtures/core-fatos-pares-saida-real.json',import.meta.url)));
  let total=0, acertos=0, falsas=0;
  for (const c of casos.filter(c => Object.hasOwn(antes,c.id))) {
    const r = prontuarioPorFatos(c.blocos), d = r.resposta.result;
    // A tentativa de alívio relatada durante a queixa passa a ser HDA.
    const criterios = c.esperado.map(e => e.campo === 'medicacoes' && (c.id === 'quinto-asma' && e.tem?.startsWith('salbutamol') ||
      c.id === 'sexto-vomito' && e.tem === 'ondansetrona') ? {...e,campo:'hda'} : e);
    const erros = medirTexto({esperado:{texto:criterios}},d);
    const lacunas = {
      'inedito-garganta':'engol|odinofag|deglut',
      'quarto-ouvido':'nariz|coriza',
      'sexto-barriga':'comida|apetite|inapet|come',
    };
    assert.ok(erros.every(e => e.campo === 'hda' && e.tem === lacunas[c.id]),c.id+': perdeu critério antes atendido');
    if (c.id === 'novo-tornozelo') assert.match(d.hda,/Tornozelo estalou\./);
    if (c.id === 'quarto-ouvido') assert.match(d.hda,/Secreção nasal\./);
    if (c.id === 'sexto-barriga') assert.match(d.hda,/(?:Anorexia|Falta de apetite)\./);
    const [n, minimo] = antes[c.id];
    const antigos = n-medirTexto({esperado:{texto:criterios.slice(0,n)}},d).length;
    assert.ok(antigos >= minimo, c.id+': perdeu pontos nos critérios originais');
    assert.deepEqual(medirTexto({esperado:{texto:criterios.slice(n)}},d),[],c.id+': critérios novos');
    assert.ok(proibidos[c.id],c.id);
    const lista = [...c.esperado.filter(e => e.nao).map(e => [e.campo,new RegExp(e.nao,'i')]),...proibidos[c.id]];
    const encontradas = lista.filter(([campo,re]) => campo.startsWith('fato:') ?
      r.auditoria.fatos.some(f => f.valor === campo.split(':')[1] && re.test(semAcento(f.fato))) : re.test(semAcento(d[campo])));
    // Números que o modelo copiou de outro par, mesmo quando o texto final
    // volta a citar a mesma medida com a prova adequada.
    if (c.id === 'novo-crianca' && r.auditoria.fatos.some(f => f.pedaco.endsWith('#0') && f.linha === 1 && /39[.,]5/.test(f.fato))) encontradas.push(['prova','febre 39,5 no par 1']);
    if (c.id === 'novo-tornozelo' && r.auditoria.fatos.some(f => f.pedaco.endsWith('#0') && f.linha === 4 && /6\/10/.test(f.fato))) encontradas.push(['prova','6/10 no par 4']);
    total += c.esperado.length; acertos += c.esperado.length-erros.length; falsas += encontradas.length;
    console.log(c.id, c.esperado.length-erros.length+'/'+c.esperado.length, 'faltas:',JSON.stringify(erros), 'falsas:', encontradas.map(([campo,re]) => campo+' '+re));
    assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
    assert.equal(r.auditoria.elegivel_treino,false);
    assert.equal(r.auditoria.elegivel_avaliacao,false);
  }
  console.log('Placar:',acertos+'/'+total,'; afirmações falsas:',falsas);
  assert.equal(casos.filter(c => Object.hasOwn(antes,c.id)).length,24);
  assert.equal(falsas,0);
  assert.equal(total,377);
  assert.ok(acertos >= 374);
});
