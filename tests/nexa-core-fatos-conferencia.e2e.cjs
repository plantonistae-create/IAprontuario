// E2E do CLI com transcrição e saídas inventadas, no padrão do ensaio offline.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosFatos } = await import('./helpers/core-offline.mjs');
  const { validateFactsOfflineAudit } = await import('../core/schemas/radar-record.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-conferencia-e2e-'));
  let saida;
  try {
    const conversa = [
      'Oi, mãe. O que aconteceu com ela?', 'Ela está com o ouvido pinicando desde ontem.',
      'Teve febre?', 'Sim, trinta e oito e meio.', 'Teve vômitos?', 'Também não.',
      'Quais remédios usa?', 'Só vitamina D, duas gotas.', 'Tem alguma doença?',
      'Não, eu que tenho lúpus.', 'Tem alergia?', 'Que eu saiba, nenhuma.', 'Tomou algo hoje?', 'Dei pirona, quinze gotas.',
    ].join('\n');
    const linhas = [
      'sintoma | sim | irritação auricular | Ela está com o ouvido pinicando desde ontem.',
      'sintoma | sim | febre 38,5 graus | Sim, trinta e oito e meio.',
      'sintoma | sim | vômitos | Teve vômitos?',
      'remedio | sim | vitamina D 2 gotas | Só vitamina D, duas gotas.',
      'doenca | sim | lúpus | Não, eu que tenho lúpus.',
      'alergia | não | alergias | Que eu saiba, nenhuma.',
      'remedio | sim | dipirona | Dei pirona, quinze gotas.',
    ];
    const caso = {
      id: 'inventado-conferencia-e2e', falas: [{ quem:'mãe', texto:'Referência inventada.' }],
      esperado: { transcricao:[{ tipo:'sintoma', tem:'ouvido' }], texto:[
        { campo:'hda', tem:'^mae refere' }, { campo:'hda', tem:'pinicando' },
        { campo:'hda', tem:'nega[^.]*vomit' }, { campo:'medicacoes', tem:'vitamina d 2 gotas' },
        { campo:'comorbidades', nao:'lupus' }, { campo:'alergias', tem:'nega' },
        { campo:'medicacoes', tem:'pirona.*quinze gotas.*hoje' }, { campo:'medicacoes', nao:'dipirona' },
      ] },
    };
    const casos = join(pasta,'casos.json');
    fs.writeFileSync(casos, JSON.stringify([caso]));
    const p = spawnSync(process.execPath, [resolve(__dirname,'../tools/core-offline/ensaio.mjs'), casos,'--fatos'], {
      encoding:'utf8', env:prepararFalsosFatos(pasta, conversa, linhas),
    });
    saida = p.stdout.match(/^Relatório e áudio inventado em (.+)$/m)?.[1];
    assert.equal(p.status,0,p.stderr+p.stdout);
    assert.ok(saida);
    const rel = JSON.parse(fs.readFileSync(join(saida,'relatorio.json'),'utf8')).casos[0];
    assert.deepEqual(rel.por_fatos.texto_erros,[]);
    const dir = join(saida,caso.id);
    const audit = JSON.parse(fs.readFileSync(join(dir,'fatos-audit.json'),'utf8'));
    assert.equal(validateFactsOfflineAudit(audit).ok,true);
    assert.ok(audit.descartes.some(d => d.linha.includes('lúpus')));
    assert.ok(audit.fatos.some(f => f.valor === 'nao' && /vômito/.test(f.fato) && f.trecho === 'Também não.' && f.pergunta === 'Teve vômitos?'));
    assert.ok(audit.avisos.some(a => /Polaridade corrigida/.test(a.motivo)));
    assert.ok(audit.avisos.some(a => /Confira o trecho/.test(a.motivo)));
    assert.ok(audit.fatos.every(f => !f.confirmado_pelo_medico));
    const markdown = fs.readFileSync(join(saida,'relatorio.md'),'utf8');
    assert.match(markdown,/Prontuário por fatos com prova/);
    assert.match(markdown,/Sugestão: dipirona/);
    console.log('PASS conferência de fatos preserva provas e descarta fatos falsos');
  } finally {
    if (saida) fs.rmSync(saida,{recursive:true,force:true});
    fs.rmSync(pasta,{recursive:true,force:true});
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
