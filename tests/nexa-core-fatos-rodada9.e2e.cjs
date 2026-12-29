// CLI offline, com executáveis falsos do mesmo padrão dos ensaios de fatos.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosFatos } = await import('./helpers/core-offline.mjs');
  const { validateFactsOfflineAudit } = await import('../core/schemas/radar-record.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(),'nexa-rodada9-e2e-'));
  let saida;
  try {
    const conversa = [
      'O que sente?', 'Dor no ombro.',
      'Começou quando?', 'Umas duas semanas.',
      'Qual lado?', 'À direita.',
      'De zero a dez, quanto dói?', 'Uns seis.',
      'Piora com o quê?', 'Piora ao levantar o braço.',
      'Tem febre?', 'Não.',
      'Tem osteoporose?', 'Tenho.',
      'Usa remédio?', 'Alembronato uma vez por semana e cálcio.',
      'Tem alergia?', 'Penicilina.',
      'O que acontece?', 'Fico todo empolado.',
      'Já fez ultrassom?', 'Fiz um há três anos, deu normal.',
      'Fuma?', 'Não.',
      'Mais alguma coisa?', 'Na verdade, começou faz três semanas, não duas. Certo, três semanas. Isso.',
    ].join('\n');
    // Uma resposta por vez: a queixa copiada em outras linhas precisa sair.
    const linhas = [
      'paciente | tem: dor no ombro | não tem: -', 'paciente | tem: há cerca de 2 semanas | não tem: -',
      'paciente | tem: dor no ombro, lado direito | não tem: desmaio', 'paciente | tem: dor de 6 | não tem: -',
      'paciente | tem: dor no ombro; piora ao levantar o braço | não tem: -', 'paciente | tem: dor no ombro | não tem: febre',
      'nada',
      'paciente | tem: alembronato uma vez por semana; cálcio | não tem: -',
      'paciente | tem: penicilina | não tem: -',
      'paciente | tem: empolamento | não tem: -',
      'paciente | tem: ultrassom | não tem: -',
      'paciente | tem: - | não tem: fumo; tabagismo',
      'paciente | tem: zumbido há 3 semanas | não tem: -',
    ];
    const caso = {id:'inventado-rodada9-e2e',falas:[{quem:'paciente',texto:'Referência inventada.'}],esperado:{
      transcricao:[{tipo:'sintoma',tem:'dor no ombro'}],texto:[
        {campo:'hda',tem:'dor no ombro[^.]*ha 3 semanas[^.]*direit[^.]*6/10'},
        {campo:'hda',tem:'levantar o braco'},
        {campo:'hda',tem:'nega[^.]*febre'},
        {campo:'hda',nao:'2 semanas|desmaio|zumbido|empol|certo|[“”]'},
        {campo:'comorbidades',tem:'osteoporose'},
        {campo:'medicacoes',tem:'alembronato \\[alendronato\\?\\].*calcio'},
        {campo:'alergias',tem:'penicilina.*empol'},
        {campo:'antecedentes',tem:'ultrassom.*normal.*nega tabagismo'},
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
    assert.ok(audit.frases.some(f => /há 3 semanas/.test(f.texto) && f.provas.includes('Dor no ombro.') &&
      f.provas.includes('Umas duas semanas.') && f.provas.includes('Na verdade, começou faz três semanas, não duas. Certo, três semanas. Isso.')));
    assert.ok(audit.frases.some(f => f.campo === 'alergias' && f.provas.includes('Penicilina.') && f.provas.includes('Fico todo empolado.')));
    assert.equal((docs.antecedentes.match(/tabagismo/g)||[]).length,1);
    assert.ok(audit.descartes.some(f => f.linha === 'desmaio'));
    assert.ok(audit.fatos.every(f => !f.confirmado_pelo_medico && !/desmaio|zumbido/.test(f.fato)));
    assert.equal(audit.elegivel_avaliacao,false);
    assert.equal(audit.elegivel_treino,false);
    console.log('PASS distribuição, correção, destinos e provas na saída offline');
  } finally {
    if (saida) fs.rmSync(saida,{recursive:true,force:true});
    fs.rmSync(pasta,{recursive:true,force:true});
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
