// CLI com processos falsos e dados inventados, sem modelos nem navegador.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosFatos } = await import('./helpers/core-offline.mjs');
  const { validateFactsOfflineAudit } = await import('../core/schemas/radar-record.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(),'nexa-so-fatos-e2e-'));
  let saida;
  try {
    const conversa = ['O que aconteceu?', 'Corte no dedo.', 'Qual dedo?', 'O indicador da mão esquerda.',
      'Lavou o corte?', 'Lavei com água.', 'Tem dia cheia também?', 'Não.', 'Usa algum medicamento?',
      'Ceto profeno 50.', 'Outro remédio?', 'Sertralina 50 para ansiedade.', 'Tem alergia?', 'A moxi cilina, me deu coceira.'].join('\n');
    const linhas = ['paciente | tem: corte no dedo | não tem: -','nada','nada','nada',
      'paciente | tem: cetoprofeno 50 | não tem: -', 'paciente | tem: sertralina 50 | não tem: -',
      'paciente | tem: amoxicilina | não tem: -'];
    const caso = { id:'inventado-so-fatos', falas:[{quem:'paciente',texto:'Referência inventada.'}], esperado:{
      transcricao:[{tipo:'sintoma',tem:'corte no dedo'}], texto:[
        {campo:'hda',tem:'corte no dedo, o indicador da mao esquerda'}, {campo:'hda',tem:'lavou com agua'},
        {campo:'hda',nao:'diarreia'}, {campo:'medicacoes',tem:'ceto profeno \\[cetoprofeno\\?\\] 50'},
        {campo:'comorbidades',tem:'ansiedade'}, {campo:'alergias',tem:'a moxi cilina \\[amoxicilina\\?\\]'},
      ]}};
    const casos = join(pasta,'casos.json');
    fs.writeFileSync(casos,JSON.stringify([caso]));
    const p = spawnSync(process.execPath,[resolve(__dirname,'../tools/core-offline/ensaio.mjs'),casos,'--so-fatos'],{
      encoding:'utf8',env:prepararFalsosFatos(pasta,conversa,linhas),
    });
    saida = p.stdout.match(/^Relatório e áudio inventado em (.+)$/m)?.[1];
    assert.equal(p.status,0,p.stderr+p.stdout);
    assert.ok(saida);
    const rel = JSON.parse(fs.readFileSync(join(saida,'relatorio.json'),'utf8'));
    const c = rel.casos[0], dir = join(saida,caso.id);
    assert.equal(rel.so_fatos,true);
    assert.deepEqual(c.por_fatos.texto_erros,[]);
    assert.equal(c.core_text_ajustado,undefined);
    assert.equal(fs.existsSync(join(dir,'resposta-site.json')),false);
    const pedidos = fs.readFileSync(join(dir,'pedidos.jsonl'),'utf8').trim().split('\n').slice(1).map(JSON.parse);
    assert.deepEqual(pedidos.map(p => p.id),[0,1,2,3,4,5,6].map(n => caso.id+'#'+n));
    const processos = fs.readFileSync(join(dir,'processos.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(processos.map(p => p.etapa),['audio','transcricao','prontuario']);
    const audit = JSON.parse(fs.readFileSync(join(dir,'fatos-audit.json'),'utf8'));
    assert.equal(validateFactsOfflineAudit(audit).ok,true);
    assert.ok(audit.fatos.some(f => /ceto profeno/i.test(f.fato) && f.trecho === 'Ceto profeno 50.'));
    assert.ok(audit.avisos.some(a => /Pode ser diarreia\?/.test(a.motivo)));
    assert.ok(audit.fatos.every(f => !f.confirmado_pelo_medico));
    console.log('PASS só fatos, nomes ouvidos e redação com provas');
  } finally {
    if (saida) fs.rmSync(saida,{recursive:true,force:true});
    fs.rmSync(pasta,{recursive:true,force:true});
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
