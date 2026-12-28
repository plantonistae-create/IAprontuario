// E2E local com consultas inventadas, Auth, histórico e modelo falsos. Usa a interface e a guarda reais.
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm, stat } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('./helpers/radar3-harness.cjs');

(async () => {
  const { iniciarServidor } = await import('../tools/core-licoes/servidor.mjs');
  const { gerarConversasFalsas, fetchContaFalsa } = await import('./helpers/core-licoes-historico.mjs');
  const { fonteInventada } = await import('../tools/core-licoes/historico.mjs');
  const chamadas = [];
  let rodada = 0;
  const gerar = async pedido => {
    const { casos } = await gerarConversasFalsas(pedido);
    if (rodada === 0) {
      const i = pedido.roteiros[0].findIndex(b => b.tipo === 'medicacoes');
      casos[0].blocos[i].paciente = 'Uso enalapril.';
      casos[1].blocos = [];
    } else {
      const i = pedido.roteiros[0].findIndex(b => b.tipo === 'medicacoes');
      casos[0].blocos[i].paciente = 'Uso enalapril 25 mg.';
    }
    return { casos };
  };
  const pasta = await mkdtemp(join(tmpdir(), 'nexa-historico-e2e-'));
  const arquivo = join(pasta, 'casos.jsonl');
  let app, browser;
  try {
    app = await iniciarServidor({ pasta, gerar, fetch: fetchContaFalsa(await fonteInventada(), chamadas) });
    browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 975 }, serviceWorkers: 'block' });
    await ctx.route('**/*', rota => new URL(rota.request().url()).origin === app.origem ? rota.continue() : rota.abort());
    await ctx.routeWebSocket('**/*', ws => ws.close());
    const p = await ctx.newPage();
    const erros = [];
    p.on('pageerror', e => erros.push(e.message));
    await p.goto(app.url, { waitUntil: 'domcontentloaded' });
    await p.getByRole('button', { name: 'Usar meu histórico' }).click();
    await p.getByLabel('E-mail do NEXA').fill('medico@example.invalid');
    await p.getByLabel('Senha do NEXA').fill('senha-ficticia');
    await p.getByRole('button', { name: 'Ler histórico e gerar casos' }).click();
    await p.getByRole('heading', { name: 'Conferência do médico' }).waitFor();
    assert.equal(await p.locator('#senha-conta').inputValue(), '');
    assert.match(await p.locator('#mensagem').textContent(), /1 recusada: 1 com formato inválido/);
    assert.match(await p.locator('#contador').textContent(), /1 de 10 falas escritas pelo programa/);
    assert.match(await p.locator('#conversa').inputValue(), /Uso Enalapril 2,5 mg/);
    assert.match(await p.locator('#consultas-lidas').textContent(), /2 consultas lidas/);
    assert.match(await p.locator('#resumo-erros').textContent(), /História da doença atual.*outro.*menos de 3/);
    const resumo = JSON.parse(await readFile(join(pasta, 'resumo-erros.json'), 'utf8'));
    assert.equal(resumo.consultas_lidas, 2);
    assert.deepEqual(resumo.por_campo, { hda: { outro: 'menos de 3' } });
    assert.deepEqual(chamadas.map(c => c.opcoes.method), ['POST', 'GET']);
    assert.doesNotMatch(JSON.stringify(await p.evaluate(async () => (await fetch('api/estado')).json())), /senha-ficticia|token-ficticio|consulta-inventada-/);
    await p.getByRole('button', { name: 'Sair', exact: true }).click();
    await p.getByRole('heading', { name: 'Qual erro deve ser evitado?' }).waitFor();
    assert.equal(await p.locator('#licao').inputValue(), '');
    assert.equal(await p.evaluate(async () => (await (await fetch('api/estado')).json()).conta_conectada), false);
    rodada++;
    await p.getByRole('button', { name: 'Testar com consultas inventadas' }).click();
    await p.getByRole('heading', { name: 'Conferência do médico' }).waitFor();
    assert.match(await p.locator('#hda').inputValue(), /punho esquerdo há 6 dias.*Piora/);
    assert.match(await p.locator('#antecedentes').inputValue(), /Fratura no antebraço esquerdo há 8 anos/);
    assert.equal(await p.locator('#medicacoes').inputValue(), 'Enalapril 2,5 mg');
    assert.equal(await p.locator('#meta_idade_anos').inputValue(), '43');
    await assert.rejects(stat(arquivo), { code: 'ENOENT' });
    assert.match(await p.locator('#contador').textContent(), /1 de 10 falas escritas pelo programa/);
    assert.doesNotMatch(await p.locator('#conversa').inputValue(), /25 mg/);
    await p.locator('#aprovar').click();
    await p.waitForFunction(() => document.getElementById('contador').textContent.includes('Caso 2 de 2'));
    assert.match(await p.locator('#contador').textContent(), /0 de 10 falas escritas pelo programa/);
    await p.locator('#descartar').click();
    await p.getByRole('heading', { name: 'Conferência concluída' }).waitFor();
    const texto = await readFile(arquivo, 'utf8');
    const casos = texto.trim().split('\n').map(JSON.parse);
    assert.deepEqual(casos.map(c => c.situacao), ['aprovado', 'descartado']);
    assert.ok(casos.every(c => c.origem.tipo === 'derivado de histórico, transformado' && !c.elegivel_treino));
    assert.equal(casos[0].origem.roteiro.trocados, 1);
    assert.equal(casos[0].origem.roteiro.motivos.dose_trocada, 1);
    assert.equal(casos[1].origem.roteiro.trocados, 0);
    assert.doesNotMatch(texto, /consulta-inventada-|2000-01-0|Melhora ao|punho direito/);
    assert.deepEqual(erros, []);
    assert.equal(chamadas.length, 2);
    console.log('PASS Conta falsa, resumo, recusa, saída e conferência do histórico inventado');
  } finally {
    await browser?.close();
    await app?.fechar();
    await rm(pasta, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
