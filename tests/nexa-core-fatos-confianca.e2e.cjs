// Ensaio CLI com executáveis falsos; uma resposta por pedido, sem modelo.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosFatos } = await import('./helpers/core-offline.mjs');
  const { validateFactsOfflineAudit } = await import('../core/schemas/radar-record.mjs');
  const { sha256 } = await import('../core/lib/util.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(),'nexa-confianca-e2e-'));
  let saida;
  try {
    const conversa = [
      'O que sente?', 'Dói ao engolir.',
      'Que horas começou?', 'Às duas da tarde.',
      'Tem dor ao andar?', 'Dor ao correr.',
      'Teve tosse?', 'Não.',
      'Teve febre?', 'Não sei.',
      'Qual remédio usa?', 'Tomo enalaprio de 10.',
      'Algo mais?', 'Tenho azia e dor no ombro.',
      'Vou examinar você, tudo bem?', 'Tudo.',
    ].join('\n');
    const linhas = [
      'paciente | tem: odinofagia | não tem: -',
      'paciente | tem: início às 14h | não tem: -',
      'paciente | tem: dor ao correr | não tem: dor ao andar',
      'paciente | tem: tosse | não tem: -',
      'paciente | tem: - | não tem: febre',
      'paciente | tem: enalapril 20 | não tem: -',
      'paciente | tem: azia | não tem: -',
      'nada',
    ];
    const caso = {id:'inventado-confianca',falas:[{quem:'paciente',texto:'Referência inventada.'}],esperado:{
      transcricao:[{tipo:'sintoma',tem:'doi ao engolir'}],texto:[
        {campo:'hda',tem:'odinofagia'},
        {campo:'hda',tem:'14h'},
        {campo:'hda',tem:'dor ao correr'},
        {campo:'hda',nao:'nega[^.]*dor ao andar'},
        {campo:'hda',tem:'nega[^.]*tosse'},
        {campo:'hda',tem:'azia'},
        {campo:'hda',nao:'febre|ombro|tudo|as h\\b'},
        {campo:'medicacoes',tem:'enalaprio \\[enalapril\\?\\] 10'},
        {campo:'medicacoes',nao:'20'},
      ],
    }};
    const casos = join(pasta,'casos.json');
    fs.writeFileSync(casos,JSON.stringify([caso]));
    const p = spawnSync(process.execPath,[resolve(__dirname,'../tools/core-offline/ensaio.mjs'),casos,'--so-fatos'],{
      encoding:'utf8',env:prepararFalsosFatos(pasta,conversa,linhas),
    });
    saida = p.stdout.match(/^Relatório e áudio inventado em (.+)$/m)?.[1];
    assert.equal(p.status,0,p.stderr+p.stdout);
    assert.ok(saida);
    const rel = JSON.parse(fs.readFileSync(join(saida,'relatorio.json'),'utf8'));
    assert.deepEqual(rel.casos[0].por_fatos.texto_erros,[]);
    const dir = join(saida,caso.id);
    const audit = JSON.parse(fs.readFileSync(join(dir,'fatos-audit.json'),'utf8'));
    const docs = JSON.parse(fs.readFileSync(join(dir,'fatos-ajustado.json'),'utf8')).result;
    assert.equal(validateFactsOfflineAudit(audit).ok,true);
    assert.equal(audit.transcricao_sha256,sha256(conversa));
    assert.equal(audit.frases.filter(f => f.campo === 'hda').map(f => f.texto).join(' '),docs.hda);
    assert.ok(audit.fatos.some(f => f.fato === 'início às 14h' && f.origem === 'modelo' && f.provas.includes('Às duas da tarde.')));
    assert.ok(audit.descartes.some(d => /polaridade/i.test(d.motivo)));
    assert.ok(audit.descartes.some(d => /número|dose/i.test(d.motivo)));
    assert.ok(audit.descartes.some(d => /nome de remédio/i.test(d.motivo)));
    assert.ok(audit.avisos.some(a => /confira/i.test(a.motivo)));
    assert.equal(audit.elegivel_avaliacao,false);
    assert.equal(audit.elegivel_treino,false);
    assert.ok(audit.fatos.every(f => !f.confirmado_pelo_medico));
    console.log('PASS confiança na leitura de uma resposta e provas preservadas');
  } finally {
    if (saida) fs.rmSync(saida,{recursive:true,force:true});
    fs.rmSync(pasta,{recursive:true,force:true});
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
