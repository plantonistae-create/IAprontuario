// Tela local com microfone e processos falsos, no padrão dos ensaios existentes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { chromium } = require('./helpers/radar3-harness.cjs');

(async () => {
  const { iniciarServidor } = await import('../tools/core-offline/tela/servidor.mjs');
  const { configurar } = await import('../tools/core-offline/ensaio.mjs');
  const { prepararFalsosFatos } = await import('./helpers/core-offline.mjs');
  const { processoFalso } = await import('./helpers/core-offline-tela.mjs');
  const raiz = fs.mkdtempSync(join(tmpdir(), 'nexa-robustez-e2e-'));
  const pasta = join(raiz, 'licoes'), temporaria = join(raiz, 'tmp');
  let app, browser;
  try {
    fs.mkdirSync(temporaria);
    const conversa = [
      'Qual o problema?', 'Ardor ao urinar.',
      'Como está a urina?', 'Urina rosada.',
      'Pode estar grávida?', 'Não, tomo anticoncepcional.',
      'Enjoada? Vomitou?', 'Enjoada sim, mas não o vomitei.',
      'Tomou algo?', 'Tomei amoxicilina três dias e parei.',
      'Mais alguma medicação?', 'Tomei dipirona e não melhorou.',
      'Tem alergia?', 'Norfloxacino me deu manchas na pele.',
      'Teve febre?', 'Sim.',
      'Teve febre?', 'Na verdade, não.',
    ].join('\n');
    const linhas = [
      'paciente | tem: urina rosada; ardor ao urinar | não tem: -',
      'paciente | tem: urina rosada | não tem: -',
      'nada',
      'paciente | tem: enjoo; vômito | não tem: -',
      'paciente | tem: amoxicilina | não tem: -',
      'paciente | tem: dipirona | não tem: -',
      'paciente | tem: norfloxacino | não tem: -',
      'paciente | tem: febre | não tem: -',
      'paciente | tem: febre | não tem: -',
    ];
    const cfg = configurar(prepararFalsosFatos(raiz, conversa, linhas));
    // Saída real do fluxo falso, com avisos inventados em quantidades fixas
    // para conferir a fronteira de três em cada grupo da tela.
    app = await iniciarServidor({ pasta, temporaria, configurarModelos: () => cfg,
      processar: async (...args) => {
        const resultado = await processoFalso(...args);
        resultado.avisos = [
          ...Array.from({length:5}, (_,i) => 'Confira o remédio inventado '+(i+1)+'.'),
          ...Array.from({length:3}, (_,i) => 'Confira a resposta inventada '+(i+1)+'.'),
          ...Array.from({length:4}, (_,i) => 'Dado retirado da resposta inventada '+(i+1)+'.'),
        ];
        return resultado;
      },
    });
    browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
    const ctx = await browser.newContext({ viewport: {width:390,height:844}, permissions:['microphone'], serviceWorkers:'block' });
    const externas = [], erros = [];
    await ctx.route('**/*', r => {
      if (new URL(r.request().url()).origin === app.origem) return r.continue();
      externas.push(r.request().url()); return r.abort();
    });
    await ctx.routeWebSocket('**/*', ws => ws.close());
    const p = await ctx.newPage();
    p.on('pageerror', e => erros.push(e.message));
    await p.goto(app.url, {waitUntil:'domcontentloaded'});
    await p.getByLabel('Confirmo que a consulta é inventada.').check();
    await p.getByLabel('Eu fiz os dois papéis').check();
    await p.locator('#gravar').click();
    await p.waitForFunction(() => document.getElementById('nivel').value > 0 && document.getElementById('tempo').textContent !== '00:00');
    await p.locator('#parar').click();
    await p.locator('#resultado').waitFor({state:'visible',timeout:20000});
    assert.match(await p.locator('#campo-queixa_principal .frases').textContent(),/ardor ao urinar/i);
    const hda = await p.locator('#campo-hda .frases').textContent();
    assert.equal((hda.match(/urina rosada/gi)||[]).length,1);
    assert.match(hda,/amoxicilina por 3 dias, interrompido/i);
    assert.match(hda,/dipirona e não melhorou/i);
    assert.match(hda,/Nega[^.]*vômito[^.]*febre/i);
    const meds = await p.locator('#campo-medicacoes .frases').textContent();
    assert.match(meds,/anticoncepcional/i);
    assert.doesNotMatch(meds,/amoxicilina|dipirona/i);
    assert.match(await p.locator('#campo-alergias .frases').textContent(),/norfloxacino \(manchas na pele\)/i);
    await p.locator('#campo-hda .frase').filter({hasText:/Nega.*febre/}).click();
    const prova = await p.locator('#campo-hda .prova').textContent();
    assert.match(prova,/Sim\./);
    assert.match(prova,/Na verdade, não\./);
    const grupos = p.locator('#lista-avisos > h3 + ul');
    assert.equal(await grupos.nth(0).locator('li:visible').count(),3);
    assert.equal(await grupos.nth(1).locator('li:visible').count(),3);
    const mais = p.getByText('Ver mais',{exact:true});
    assert.equal(await mais.count(),2); // Medicações e detalhes; conversa tem exatamente três.
    assert.equal(await mais.first().isVisible(),true);
    await mais.first().click();
    assert.equal(await p.getByText('Confira o remédio inventado 5.',{exact:true}).isVisible(),true);
    await mais.first().click();
    assert.equal(await p.getByText('Confira o remédio inventado 5.',{exact:true}).isVisible(),false);
    await p.getByText('Detalhes da conferência (4)',{exact:true}).click();
    assert.equal(await p.getByText('Dado retirado da resposta inventada 4.',{exact:true}).isVisible(),false);
    await mais.last().click();
    assert.equal(await p.getByText('Dado retirado da resposta inventada 4.',{exact:true}).isVisible(),true);
    for (const campo of await p.locator('.campo').all()) await campo.getByRole('button',{name:'Certo',exact:true}).click();
    await p.locator('#salvar').click();
    await p.getByText('Avaliação salva.',{exact:true}).waitFor();
    const notas = fs.readFileSync(join(pasta,fs.readdirSync(pasta)[0]),'utf8');
    assert.doesNotMatch(notas,/ardor|febre|auditoria/);
    await p.locator('#confirmar-guarda').check();
    await p.locator('#guardar').click();
    await p.getByText('Consulta inventada guardada.',{exact:true}).waitFor();
    const dir = join(pasta,'ficticias');
    const salvo = JSON.parse(fs.readFileSync(join(dir,fs.readdirSync(dir)[0]),'utf8'));
    assert.match(salvo.transcricao,/Teve febre\?\s*Sim\./);
    assert.match(salvo.transcricao,/Na verdade, não\./);
    assert.equal(salvo.auditoria,undefined);
    assert.equal(salvo.elegivel_treino,false);
    assert.deepEqual(externas,[]);
    assert.deepEqual(erros,[]);
    await ctx.close();
    console.log('PASS leitura robusta, provas, avisos limitados e guarda fictícia');
  } finally {
    await app?.fechar();
    await browser?.close();
    fs.rmSync(raiz,{recursive:true,force:true});
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
