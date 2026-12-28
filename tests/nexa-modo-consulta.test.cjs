// Modo consulta: o que o NEXA aceita como avaliação do médico. Frases inventadas.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),raiz=path.join(__dirname,'..')
const M=require('../nexa-modo-consulta.js'),P=require('../nexa-radar-guiado-core.js'),o=t=>M.ouvirHipoteses(t).map(x=>x.nome+(x.cid?' '+x.cid:''))
test('hipótese dita pelo médico entra; com dúvida entra interrogada',()=>{
  for(const [t,r] of [['Médico: É amigdalite.','Amigdalite bacteriana'],['Médico: Isso é um resfriado.','IVAS'],['Você está com uma sinusite.','Rinossinusite'],['Médico: Tenho certeza que é dengue.','Dengue'],['Médico: Acho que é IVAS. Paciente: Tá. Médico: É IVAS mesmo.','IVAS']])assert.deepEqual(M.ouvirHipoteses(t).map(x=>x.nome),[r],t)
  for(const [t,r] of [['Médico: Acho que é uma pneumonia.','Pneumonia?'],['Médico: Acredito que seja dengue.','Dengue?'],['Isso parece uma gastroenterite.','Gastroenterite aguda?'],['Médico: Não tenho certeza, mas pode ser dengue.','Dengue?']])assert.deepEqual(M.ouvirHipoteses(t).map(x=>x.nome),[r],t)
  assert.deepEqual(o('Parece uma pneumonia. Não parece pneumonia, é uma IVAS.'),['IVAS J06.9'])
  assert.match(o('Médico: Pode ser uma pneumonia.').join(),/^Pneumonia.*\?/)
})
test('paciente, pergunta, negação, familiar e passado não viram avaliação',()=>{
  for(const t of ['Paciente: Acho que é gripe.','Médico: Será que é pneumonia?','Médico: Não é pneumonia.','Médico: Sua mãe tem pneumonia?','Médico: Já teve pneumonia?','Estou com tosse e febre.','','Médico: Acho que não é pneumonia.','Médico: O remédio é bom para gastrite.','Médico: Acho que você precisa descansar.','Acho que tenho gastrite.','Acho que é gripe.\nPaciente: Acho que é gripe. Médico: Vamos ver.'])assert.deepEqual(o(t),[],t)
})
test('quem falou: rótulo no meio da linha separa médico de paciente',()=>{
  assert.deepEqual(o('Médico: O que o senhor sente? Paciente: Isso parece uma pneumonia.'),[]);assert.deepEqual(o('Médico: Certo. Acompanhante: Pode ser dengue. Médico: Isso é uma IVAS.'),['IVAS J06.9'])
  assert.deepEqual(o('Isso é dengue, né?'),[]);assert.deepEqual(o('Médico: Isso é uma IVAS, né?'),['IVAS J06.9']);assert.deepEqual(o('Isso é uma gastroenterite, tá?'),['Gastroenterite aguda A09'])
  assert.deepEqual([M.ouvirHipoteses('Médico: Isso é uma IVAS.')[0].medico,M.ouvirHipoteses('Isso é uma IVAS.')[0].medico],[true,false])
})
test('sem hipótese dita: só os sintomas da queixa, sem negados e sem diagnóstico',()=>{
  const s=(...a)=>M.ouvirSintomas(...a).map(x=>(x.nome+' '+x.cid).trim())
  assert.deepEqual(s('Cefaleia e coriza há 2 dias'),['Cefaleia R51','Coriza']);assert.deepEqual(s('DOR DE GARGANTA, NEGA FEBRE'),['Odinofagia R07.0']);assert.deepEqual(s('Diarreia há 1 dia'),['Diarreia'])
  assert.deepEqual(s('','Médico: Tem febre?\nPaciente: Estou com tosse e dor no corpo. Não tive febre.'),['Tosse R05','Mialgia M79.1']);assert.deepEqual(s('Renovação de receita'),[]);assert.deepEqual(s('Pneumonia, dengue'),[])
})
test('texto da IA: hipótese, CID, conduta e orientação são descartados; o resto fica',()=>{
  const r=M.limpar({hda:'x',hipotese_diagnostica:'cefaleia',meta_cid:'R51',conduta:'dipirona',orientacoes_alta:'y',sugestoes_perguntas:'z'});assert.deepEqual(r,{hda:'x',hipotese_diagnostica:'',meta_cid:'',conduta:'',orientacoes_alta:'',sugestoes_perguntas:''})
assert.equal(M.doServidor,undefined,'hipótese do servidor nunca é aceita')
})
test('chamadas que sugerem são barradas; transcrição e estruturação seguem',()=>{
  for(const f of ['clinical-assistant','clinical-plan','realtime-radar'])assert.ok(M.barrada('https://x/functions/v1/'+f),f)
  for(const f of ['process-consultation','realtime-call','audio-backup'])assert.ok(!M.barrada('https://x/functions/v1/'+f),f)
})
test('todo roteiro citado pelos diagnósticos existe',()=>{for(const d of [...M.DIAG,...M.SINT])if(d.id)assert.ok(P.PROTOCOLOS[d.id],d.nome)})
test('conteúdo reservado fica fora do aplicativo; servidor não pede hipótese à IA',()=>{
  assert.ok(!fs.existsSync(path.join(raiz,'core/radar/condutas-reservadas.json')),'o site público não pode servir conduta reservada')
  for(const f of ['index.html','sw.js',...fs.readdirSync(raiz).filter(x=>/^nexa-.*\.js$/.test(x))])assert.doesNotMatch(fs.readFileSync(path.join(raiz,f),'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm,''),/condutas-reservadas/,f)
  const s=fs.readFileSync(path.join(raiz,'supabase/functions/process-consultation/index.ts'),'utf8');assert.doesNotMatch(s,/assistancePrompt|clinical_assistance|HIPÓTESE DITA/);assert.doesNotMatch(s,/physician_spoken/)
})
