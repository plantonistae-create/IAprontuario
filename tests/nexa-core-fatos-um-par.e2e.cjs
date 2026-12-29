// Ensaio CLI com executáveis falsos, sem modelo, como os outros testes de fatos.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosFatos } = await import('./helpers/core-offline.mjs');
  const { validateFactsOfflineAudit } = await import('../core/schemas/radar-record.mjs');
  const { sha256 } = await import('../core/lib/util.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(),'nexa-um-par-e2e-'));
  let saida;
  try {
    const conversa = [
      'Boa tarde, me fala o que está acontecendo. Meu coração dispara do nada.',
      'Desde quando?', 'Há dois dias.',
      'Quanto tempo dura?', 'Uns 15 minutos.',
      'Quantas vezes por semana?', 'Três vezes.',
      'Sente falta de ar?', 'Sinto, junto com o aperto.',
      'Teve febre?', 'Não medi, mas acho que não.',
      'Tem pressão alta ou problema no coração?', 'Problema no coração não?', 'Pressão alta sim.',
      'Usa o quê?', 'Losartana 50.',
      'Que remédio mais usa?', 'Sertralina 50.',
      'Sertralina é para quê?', 'Para ansiedade.',
      'Tomou algo durante a crise?', 'Tomei clonazeta da minha esposa uma vez.',
      'Já fez algum exame do coração?', 'Fiz um eletro no mês passado, deu normal.',
      'Fuma?', 'Fumo 10 cigarros por dia.',
      'Idade?', '38.',
    ].join('\n');
    const linhas = [
      'paciente | tem: taquicardia | não tem: -',
      'paciente | tem: há 2 dias | não tem: -',
      'paciente | tem: dura 15 minutos | não tem: -',
      'paciente | tem: 3 vezes por semana | não tem: -',
      'paciente | tem: falta de ar; aperto | não tem: -',
      'paciente | tem: - | não tem: febre',
      'paciente | tem: pressão alta | não tem: problema no coração',
      'paciente | tem: losartana 50 | não tem: -',
      'paciente | tem: sertralina 50 | não tem: -',
      'paciente | tem: ansiedade | não tem: -',
      'paciente | tem: clonazepam | não tem: -',
      'paciente | tem: eletrocardiograma normal | não tem: -',
      'paciente | tem: fuma | não tem: -',
      'nada',
    ];
    const caso = {id:'inventado-um-par-e2e',falas:[{quem:'paciente',texto:'Referência inventada.'}],esperado:{
      transcricao:[{tipo:'sintoma',tem:'coracao dispara'}],texto:[
        {campo:'queixa_principal',tem:'coracao|palpit'},
        {campo:'hda',tem:'(?:palpit|coracao)[^.]*2 dias[^.]*15 minutos[^.]*3 vezes'},
        {campo:'hda',tem:'falta de ar'},
        {campo:'hda',tem:'nao aferiu temperatura; acredita nao ter tido febre'},
        {campo:'hda',tem:'clonazeta \\[clonazepam\\?\\] da esposa uma vez'},
        {campo:'hda',nao:'nega[^.]*febre|tempo informado'},
        {campo:'comorbidades',tem:'pressao alta'},
        {campo:'comorbidades',tem:'ansiedade'},
        {campo:'comorbidades',tem:'nega problema no coracao'},
        {campo:'medicacoes',tem:'losartana.*sertralina'},
        {campo:'medicacoes',nao:'clonaz'},
        {campo:'antecedentes',tem:'eletro.*normal.*cigarros'},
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
    assert.ok(audit.frases.some(f => /15 minutos/.test(f.texto) && f.provas.includes('Meu coração dispara do nada.') &&
      f.provas.includes('Há dois dias.') && f.provas.includes('Uns 15 minutos.')));
    assert.ok(audit.frases.some(f => /clonazepam\?/.test(f.texto) && f.provas.includes('Tomei clonazeta da minha esposa uma vez.')));
    assert.ok(audit.descartes.some(d => d.linha === 'febre'));
    assert.ok(audit.fatos.every(f => !f.confirmado_pelo_medico));
    assert.equal(audit.elegivel_avaliacao,false);
    assert.equal(audit.elegivel_treino,false);
    console.log('PASS uma resposta por pedido, destinos, transcrição e provas');
  } finally {
    if (saida) fs.rmSync(saida,{recursive:true,force:true});
    fs.rmSync(pasta,{recursive:true,force:true});
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
