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
      casos[1].blocos[0].paciente = 'Maria refere dor.';
    } else {
      const i = pedido.roteiros[0].findIndex(b => b.tipo === 'medicacoes');
      casos[0].blocos[i].paciente = 'Uso enalapril 25 mg.';
    }
    rodada++;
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
    await p.locator('#historico-real').waitFor();
    assert.equal(await p.locator('#historico-real').textContent(), 'Ler histórico e ver os erros');
    const bloqueio = await p.evaluate(async () => {
      const resposta = await fetch('api/historico-real', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      return { status: resposta.status, ...await resposta.json() };
    });
    assert.equal(bloqueio.status, 400);
    assert.match(bloqueio.erro, /desligada/);
    assert.equal(chamadas.length, 0);
    await p.locator('#historico-real').click();
    assert.equal(await p.locator('#gerar-conta').isVisible(), false);
    await p.getByLabel('E-mail do NEXA').fill('medico@example.invalid');
    await p.getByLabel('Senha do NEXA').fill('senha-ficticia');
    await p.locator('#ler-conta').click();
    await p.getByRole('heading', { name: 'Resumo de erros do histórico' }).waitFor();
    assert.equal(await p.locator('#senha-conta').inputValue(), '');
    assert.equal(rodada, 0);
    assert.equal(await p.locator('#revisao').isVisible(), false);
    assert.match(await p.locator('#consultas-lidas').textContent(), /2 consultas lidas/);
    assert.match(await p.locator('#resumo-erros').textContent(), /História da doença atual.*outro.*menos de 3/);
    if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO, fullPage: true });
    const resumo = JSON.parse(await readFile(join(pasta, 'resumo-erros.json'), 'utf8'));
    assert.equal(resumo.consultas_lidas, 2);
    assert.deepEqual(resumo.por_campo, { hda: { outro: 'menos de 3' } });
    assert.deepEqual(chamadas.map(c => c.opcoes.method), ['POST', 'GET']);
    assert.doesNotMatch(JSON.stringify(await p.evaluate(async () => (await fetch('api/estado')).json())), /senha-ficticia|token-ficticio|consulta-inventada-|punho/);
    await assert.rejects(stat(arquivo), { code: 'ENOENT' });
    await p.getByRole('button', { name: 'Sair', exact: true }).click();
    await p.locator('#sessao-conta').waitFor({ state: 'hidden' });
    assert.equal(await p.evaluate(async () => (await (await fetch('api/estado')).json()).conta_conectada), false);

    await p.getByRole('button', { name: 'Testar com consultas inventadas' }).click();
    await p.getByRole('heading', { name: 'Conferência do médico' }).waitFor();
    assert.match(await p.locator('#mensagem').textContent(), /2 casos criados/);
    assert.doesNotMatch(await p.locator('#mensagem').textContent(), /Maria/);
    assert.equal(await p.locator('#aviso-historico').textContent(), 'Este caso partiu de uma consulta real transformada. Se reconhecer alguém, descarte.');
    assert.equal(await p.locator('#aviso-historico').isVisible(), true);
    assert.match(await p.locator('#contador').textContent(), /1 de 11 falas escritas pelo programa/);
    assert.doesNotMatch(await p.locator('#conversa').inputValue(), /Maria/i);
    await p.locator('#aprovar').click();
    await p.waitForFunction(() => document.getElementById('contador').textContent.includes('Caso 2 de 2'));
    assert.doesNotMatch(await p.locator('#conversa').inputValue(), /Maria/i);
    await p.locator('#descartar').click();
    await p.getByRole('heading', { name: 'Conferência concluída' }).waitFor();
    await p.locator('#nova').click();

    await p.getByRole('button', { name: 'Testar com consultas inventadas' }).click();
    await p.getByRole('heading', { name: 'Conferência do médico' }).waitFor();
    assert.match(await p.locator('#hda').inputValue(), /punho esquerdo há 6 dias.*Piora/);
    assert.match(await p.locator('#antecedentes').inputValue(), /Fratura no antebraço esquerdo há 8 anos/);
    assert.equal(await p.locator('#medicacoes').inputValue(), 'Enalapril 2,5 mg');
    assert.equal(await p.locator('#meta_idade_anos').inputValue(), '43');
    assert.match(await p.locator('#contador').textContent(), /1 de 11 falas escritas pelo programa/);
    assert.doesNotMatch(await p.locator('#conversa').inputValue(), /25 mg/);
    await p.locator('#hda').fill('Dor no punho esquerdo.');
    await p.locator('#conversa').fill('MÉDICO: Qual a queixa?\nPACIENTE: Dor no punho esquerdo.');
    await p.locator('#corrigir').click();
    await p.waitForFunction(() => document.getElementById('contador').textContent.includes('Caso 2 de 2'));
    assert.equal(await p.locator('#aviso-historico').isVisible(), true);
    await p.locator('#descartar').click();
    await p.getByRole('heading', { name: 'Conferência concluída' }).waitFor();
    const texto = await readFile(arquivo, 'utf8');
    const linhas = texto.trim().split('\n');
    const casos = linhas.map(JSON.parse);
    assert.deepEqual(casos.map(c => c.situacao), ['aprovado', 'descartado', 'corrigido_e_aprovado', 'descartado']);
    assert.ok([casos[0], casos[2]].every(c => c.origem.tipo === 'derivado de histórico, transformado' && !c.elegivel_treino && c.versoes.length === 1));
    assert.deepEqual(casos[2].versoes[0].campos_alterados, ['conversa', 'hda']);
    assert.doesNotMatch(linhas[2], /Piora ao dobrar/);
    assert.deepEqual(Object.keys(casos[3]).sort(), ['blocos', 'dia', 'id', 'situacao']);
    assert.equal(casos[3].blocos, 11);
    assert.doesNotMatch(texto, /Maria|consulta-inventada-|2000-01-0|Melhora ao|punho direito/);
    assert.deepEqual(erros, []);
    assert.equal(chamadas.length, 2);
    console.log('PASS Resumo sem geração, bloqueio real, recusa e guarda reduzida do histórico inventado');
  } finally {
    await browser?.close();
    await app?.fechar();
    await rm(pasta, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
