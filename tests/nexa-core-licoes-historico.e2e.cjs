// E2E local com consultas inventadas e modelo falso. Usa a interface e a guarda reais.
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm, stat } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('./helpers/radar3-harness.cjs');

(async () => {
  const { iniciarServidor } = await import('../tools/core-licoes/servidor.mjs');
  const { gerarConversasFalsas } = await import('./helpers/core-licoes-historico.mjs');
  const pasta = await mkdtemp(join(tmpdir(), 'nexa-historico-e2e-'));
  const arquivo = join(pasta, 'casos.jsonl');
  let app, browser;
  try {
    app = await iniciarServidor({ pasta, gerar: gerarConversasFalsas });
    browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 975 }, serviceWorkers: 'block' });
    await ctx.route('**/*', rota => new URL(rota.request().url()).origin === app.origem ? rota.continue() : rota.abort());
    await ctx.routeWebSocket('**/*', ws => ws.close());
    const p = await ctx.newPage();
    const erros = [];
    p.on('pageerror', e => erros.push(e.message));
    await p.goto(app.url, { waitUntil: 'domcontentloaded' });
    await p.getByRole('button', { name: 'Usar meu histórico' }).click();
    await p.waitForFunction(() => document.getElementById('mensagem').textContent.includes('Leitura do histórico real desligada'));
    assert.equal(await p.locator('#licao').inputValue(), '');
    await p.getByRole('button', { name: 'Testar com consultas inventadas' }).click();
    await p.getByRole('heading', { name: 'Conferência do médico' }).waitFor();
    assert.match(await p.locator('#hda').inputValue(), /punho esquerdo há 6 dias.*Piora/);
    assert.match(await p.locator('#antecedentes').inputValue(), /Fratura no antebraço esquerdo há 8 anos/);
    assert.equal(await p.locator('#medicacoes').inputValue(), 'Enalapril 2,5 mg');
    assert.equal(await p.locator('#meta_idade_anos').inputValue(), '43');
    await assert.rejects(stat(arquivo), { code: 'ENOENT' });
    await p.locator('#aprovar').click();
    await p.waitForFunction(() => document.getElementById('contador').textContent.includes('Caso 2 de 2'));
    await p.locator('#descartar').click();
    await p.getByRole('heading', { name: 'Conferência concluída' }).waitFor();
    const texto = await readFile(arquivo, 'utf8');
    const casos = texto.trim().split('\n').map(JSON.parse);
    assert.deepEqual(casos.map(c => c.situacao), ['aprovado', 'descartado']);
    assert.ok(casos.every(c => c.origem.tipo === 'derivado de histórico, transformado' && !c.elegivel_treino));
    assert.doesNotMatch(texto, /consulta-inventada-|2000-01-0|Melhora ao|punho direito/);
    assert.deepEqual(erros, []);
    console.log('PASS Gerador pelo histórico inventado, conferência e guarda local');
  } finally {
    await browser?.close();
    await app?.fechar();
    await rm(pasta, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
