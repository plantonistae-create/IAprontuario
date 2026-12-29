// CLI offline com transcrição inventada e executáveis falsos.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosFatos } = await import('./helpers/core-offline.mjs');
  const { validateFactsOfflineAudit } = await import('../core/schemas/radar-record.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(),'nexa-complementos-e2e-'));
  let saida;
  try {
    const falas = [
      'O que sente?', 'Dor no tornozelo.',
      'Consegue andar?', 'Estou andando, mas manca um pouco.',
      'Tem tosse?', 'Durmo mal, mas tosse não.',
      'Qual medicamento usa?', 'Tomo a tenolol de 25.',
      'Qual outro medicamento?', 'O meprazol sem jejum.',
      'Tomou algo para a dor?', 'Não tomei nada.',
    ];
    const linhas = [
      'paciente | tem: dor no tornozelo | não tem: -',
      'paciente | tem: andando | não tem: -',
      'paciente | tem: durmo mal | não tem: -',
      'paciente | tem: tenolol 25 | não tem: -',
      'paciente | tem: omeprazol 100 em jejum | não tem: -',
      'paciente | tem: - | não tem: uso de remédio para dor',
    ];
    const caso = {id:'inventado-complementos',falas:[{quem:'paciente',texto:'Consulta inventada.'}],esperado:{
      transcricao:[{tipo:'sintoma',tem:'dor no tornozelo'}],texto:[
        {campo:'hda',tem:'manca[^.]*pouco'},
        {campo:'hda',tem:'nega[^.]*tosse'},
        {campo:'medicacoes',tem:'a tenolol \\[atenolol\\?\\] 25'},
        {campo:'medicacoes',tem:'o meprazol \\[omeprazol\\?\\] sem jejum'},
        {campo:'medicacoes',nao:'100|remedio para dor'},
      ],
    }};
    const casos = join(pasta,'casos.json');
    fs.writeFileSync(casos,JSON.stringify([caso]));
    const p = spawnSync(process.execPath,[resolve(__dirname,'../tools/core-offline/ensaio.mjs'),casos,'--so-fatos'],{
      encoding:'utf8',env:prepararFalsosFatos(pasta,falas.join('\n'),linhas),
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
    assert.equal(audit.frases.filter(f => f.campo === 'hda').map(f => f.texto).join(' '),docs.hda);
    assert.ok(audit.frases.some(f => /manca.*pouco/i.test(f.texto) && f.provas.includes(falas[3])));
    assert.ok(audit.frases.some(f => /nega[^.]*tosse/i.test(f.texto) && f.provas.includes(falas[5])));
    assert.ok(audit.avisos.some(a => /confira a dose.*cem em jejum/i.test(a.motivo) && a.provas.includes(falas[9])));
    assert.ok(audit.fatos.every(f => !f.confirmado_pelo_medico && !/atenolol|omeprazol|100/.test(f.fato)));
    assert.equal(audit.elegivel_avaliacao,false);
    assert.equal(audit.elegivel_treino,false);
    console.log('PASS nomes, detalhes, polaridade e provas na saída offline');
  } finally {
    if (saida) fs.rmSync(saida,{recursive:true,force:true});
    fs.rmSync(pasta,{recursive:true,force:true});
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
