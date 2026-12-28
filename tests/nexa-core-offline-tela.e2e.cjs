// Chromium com microfone e processos inventados. Nenhum modelo real.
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
  const { validateVoiceTest } = await import('../core/schemas/radar-record.mjs');
  const raiz = fs.mkdtempSync(join(tmpdir(), 'nexa-tela-e2e-'));
  let browser, app;
  try {
    browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
    for (const width of [1440, 390]) for (const colorScheme of ['light', 'dark']) {
      const rodada = join(raiz, width + '-' + colorScheme);
      fs.mkdirSync(rodada);
      const temporaria = join(rodada, 'tmp'), pasta = join(rodada, 'licoes');
      fs.mkdirSync(temporaria);
      const cfg = configurar(prepararFalsosFatos(rodada));
      app = await iniciarServidor({ pasta, temporaria, configurarModelos: () => cfg, processar: processoFalso });
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 975 },
        colorScheme, permissions: ['microphone'], serviceWorkers: 'block' });
      const externas = [], erros = [];
      await ctx.route('**/*', r => {
        if (new URL(r.request().url()).origin === app.origem) return r.continue();
        externas.push(r.request().url()); return r.abort();
      });
      await ctx.routeWebSocket('**/*', ws => ws.close());
      const p = await ctx.newPage();
      p.on('pageerror', e => erros.push(e.message));
      await p.goto(app.url, { waitUntil: 'domcontentloaded' });
      assert.equal(p.url(), app.origem + '/');
      assert.equal((await ctx.cookies())[0].httpOnly, true);
      assert.equal(await p.locator('#gravar').isDisabled(), true);
      await p.getByLabel('Confirmo que a consulta é inventada.').check();
      if (colorScheme === 'light') await p.getByLabel('Eu fiz os dois papéis').check();
      if (width === 1440 && colorScheme === 'light') {
        await p.evaluate(() => {
          window.microfoneOriginal = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Negado', 'NotAllowedError'); };
        });
        await p.locator('#gravar').click();
        await p.getByText(/Microfone negado/).waitFor();
        await p.evaluate(() => {
          navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Ausente', 'NotFoundError'); };
        });
        await p.locator('#gravar').click();
        await p.getByText(/Nenhum microfone encontrado/).waitFor();
        await p.evaluate(() => { navigator.mediaDevices.getUserMedia = window.microfoneOriginal; });
      }
      await p.locator('#gravar').click();
      await p.waitForFunction(() => document.getElementById('nivel').value > 0 && document.getElementById('tempo').textContent !== '00:00');
      await p.locator('#parar').click();
      await p.locator('#resultado').waitFor({ state: 'visible', timeout: 20000 });
      assert.match(await p.locator('#campo-hda').textContent(), /dor no peito/i);
      assert.equal(await p.locator('#conversa').evaluate(el => el.open), false);
      await p.locator('#campo-hda .frase').first().click();
      assert.match(await p.locator('#campo-hda .prova').textContent(), /dor no peito/i);
      await p.locator('#conversa summary').click();
      assert.match(await p.locator('#falas').textContent(), /dor no peito/);
      assert.equal(await p.locator('#ouvir').isEnabled(), true);
      await p.locator('#ouvir').click();
      assert.equal(await p.locator('#salvar').isDisabled(), true);
      for (const campo of await p.locator('.campo').all()) await campo.getByRole('button', { name: 'Certo', exact: true }).click();
      assert.equal(await p.locator('#guardar').isDisabled(), true);
      await p.locator('#salvar').click();
      await p.getByText('Avaliação salva.', { exact: true }).waitFor();
      const nome = fs.readdirSync(pasta)[0];
      const txt = fs.readFileSync(join(pasta, nome), 'utf8'), dados = JSON.parse(txt);
      assert.equal(validateVoiceTest(dados).ok, true);
      assert.equal(dados.somente_texto, colorScheme === 'light');
      assert.doesNotMatch(txt, /dor no peito|levotiroxina/);
      assert.deepEqual(fs.readdirSync(temporaria), []);
      await p.locator('#confirmar-guarda').check();
      await p.locator('#guardar').click();
      await p.getByText('Consulta inventada guardada.', { exact: true }).waitFor();
      const dir = join(pasta, 'ficticias');
      const ficticia = JSON.parse(fs.readFileSync(join(dir, fs.readdirSync(dir)[0]), 'utf8'));
      assert.equal(ficticia.sintetico, true);
      assert.equal(ficticia.elegivel_treino, false);
      assert.match(ficticia.transcricao, /dor no peito/);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await p.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), colorScheme === 'dark');
      await p.locator('#apagar').click();
      await p.locator('#resultado').waitFor({ state: 'hidden' });
      assert.equal(await p.locator('#ouvir').isDisabled(), true);
      const saida = p.waitForResponse(r => r.url().endsWith('/api/sair'));
      await p.locator('#sair').click();
      await p.locator('#fim').waitFor();
      assert.equal((await saida).status(), 200);
      await app.fechar();
      assert.deepEqual(erros, []);
      assert.deepEqual(externas, []);
      await ctx.close();
      app = undefined;
      console.log('PASS voz local', width, colorScheme);
    }
  } finally {
    await app?.fechar();
    await browser?.close();
    fs.rmSync(raiz, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
