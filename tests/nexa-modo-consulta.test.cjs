// Modo consulta: o que o NEXA aceita como avaliação do médico. Frases inventadas.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),raiz=path.join(__dirname,'..')
const M=require('../nexa-modo-consulta.js'),P=require('../nexa-radar-guiado-core.js'),o=t=>M.ouvirHipoteses(t).map(x=>x.nome+(x.cid?' '+x.cid:''))
test('hipótese dita pelo médico entra; com dúvida entra interrogada',()=>{
  assert.deepEqual(o('Médico: Isso parece uma gastroenterite.'),['Gastroenterite aguda A09'])
  assert.deepEqual(o('Parece uma pneumonia. Não parece pneumonia, é uma IVAS.'),['IVAS J06.9'])
  assert.match(o('Médico: Pode ser uma pneumonia.').join(),/^Pneumonia.*\?/)
})
test('paciente, pergunta, negação, familiar e passado não viram avaliação',()=>{
  for(const t of ['Paciente: Acho que é gripe.','Médico: Será que é pneumonia?','Médico: Não é pneumonia.','Médico: Sua mãe tem pneumonia?','Médico: Já teve pneumonia?','Estou com tosse e febre.',''])assert.deepEqual(o(t),[],t)
})
test('texto da IA: hipótese, CID, conduta e orientação são descartados; o resto fica',()=>{
  const r=M.limpar({hda:'x',hipotese_diagnostica:'cefaleia',meta_cid:'R51',conduta:'dipirona',orientacoes_alta:'y',sugestoes_perguntas:'z'});assert.deepEqual(r,{hda:'x',hipotese_diagnostica:'',meta_cid:'',conduta:'',orientacoes_alta:'',sugestoes_perguntas:''})
  assert.deepEqual(M.doServidor({fields:{hipotese_diagnostica:'cefaleia'}}),[],'servidor antigo não vale');assert.equal(M.doServidor({assessment_source:'physician_spoken',fields:{hipotese_diagnostica:'gastroenterite'}})[0].cid,'A09')
})
test('chamadas que sugerem são barradas; transcrição e estruturação seguem',()=>{
  for(const f of ['clinical-assistant','clinical-plan','realtime-radar'])assert.ok(M.barrada('https://x/functions/v1/'+f),f)
  for(const f of ['process-consultation','realtime-call','audio-backup'])assert.ok(!M.barrada('https://x/functions/v1/'+f),f)
})
test('todo roteiro citado pelos diagnósticos existe',()=>{for(const d of M.DIAG)if(d.id)assert.ok(P.PROTOCOLOS[d.id],d.nome)})
test('conteúdo reservado fica fora do aplicativo; servidor só transcreve a hipótese',()=>{
  assert.ok(!fs.existsSync(path.join(raiz,'core/radar/condutas-reservadas.json')),'o site público não pode servir conduta reservada')
  for(const f of ['index.html','sw.js',...fs.readdirSync(raiz).filter(x=>/^nexa-.*\.js$/.test(x))])assert.doesNotMatch(fs.readFileSync(path.join(raiz,f),'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm,''),/condutas-reservadas/,f)
  const s=fs.readFileSync(path.join(raiz,'supabase/functions/process-consultation/index.ts'),'utf8');assert.match(s,/NUNCA deduza, sugira/);assert.equal(s.split('assessment_source: "physician_spoken"').length,3)
})
