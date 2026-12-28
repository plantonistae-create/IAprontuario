// CLI offline com processos falsos, no padrão dos demais ensaios.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosFatos } = await import('./helpers/core-offline.mjs');
  const { validateFactsOfflineAudit } = await import('../core/schemas/radar-record.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(),'nexa-redacao-e2e-'));
  let saida;
  try {
    const conversa = [
      'O que está incomodando?', 'Olho vermelho e lacrimejante.',
      'Há quanto tempo?', 'Já são quatro dias.',
      'Dói?', 'Não chega a doer, é mais uma areia.',
      'Usa lente de contato?', 'Uso, mas parei desde que começou.',
      'O que aconteceu com a mão?', 'Cortei o dedo com uma faca faz uma hora.',
      'Algum outro sintoma?', 'Tenho dia cheia.',
      'Teve febre?', 'Não.',
    ].join('\n');
    const linhas = [
      'paciente | tem: olho vermelho e lacrimejante | não tem: -',
      'nada',
      'paciente | tem: dor | não tem: -',
      'paciente | tem: uso de lente de contato interrompido | não tem: -',
      'paciente | tem: corte no dedo | não tem: -',
      'paciente | tem: vômito | não tem: diarreia',
      'paciente | tem: - | não tem: febre',
    ];
    const caso = {id:'inventado-redacao-e2e', falas:[{quem:'paciente',texto:'Referência inventada.'}], esperado:{
      transcricao:[{tipo:'sintoma',tem:'olho vermelho'}], texto:[
        {campo:'hda',tem:'lacrim[^.]*ha 4 dias'}, {campo:'hda',tem:'sensacao de areia'},
        {campo:'hda',tem:'nega[^.]*dor'}, {campo:'hda',tem:'uso de lente de contato, interrompido'},
        {campo:'hda',tem:'faca[^.]*1 hora'}, {campo:'hda',tem:'dia cheia \\[diarreia\\?\\]'},
        {campo:'hda',nao:'vomit|nega[^.]*diarreia|usa de lente'},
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
    assert.equal(audit.frases.filter(f => f.campo === 'hda').map(f => f.texto).join(' '),docs.hda);
    assert.ok(audit.frases.some(f => /há 4 dias/.test(f.texto) && f.provas.includes('Já são quatro dias.') && f.provas.includes('Olho vermelho e lacrimejante.')));
    assert.ok(audit.frases.some(f => /faca/.test(f.texto) && f.provas.includes('Cortei o dedo com uma faca faz uma hora.')));
    assert.ok(audit.frases.some(f => f.texto.includes('[diarreia?]') && f.provas.includes('Tenho dia cheia.')));
    assert.ok(audit.fatos.every(f => !/diarreia|vômito/.test(f.fato) && !f.confirmado_pelo_medico));
    assert.ok(audit.descartes.some(d => d.linha.includes('vômito')));
    assert.equal(audit.avisos.filter(a => a.motivo.includes('Pode ser diarreia?')).length,1);
    assert.equal(audit.elegivel_avaliacao,false);
    assert.equal(audit.elegivel_treino,false);
    console.log('PASS redação, termo ouvido e provas na saída offline');
  } finally {
    if (saida) fs.rmSync(saida,{recursive:true,force:true});
    fs.rmSync(pasta,{recursive:true,force:true});
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
