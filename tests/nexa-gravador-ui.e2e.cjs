/* Executar futuramente com Playwright disponível. Usa o servidor local do
 * radar3-harness, uma página exclusiva e duas instâncias ligadas em memória.
 * Nenhum microfone, dado real, serviço externo ou alteração em index.html. */
'use strict';
const h = require('./helpers/radar3-harness.cjs');
const assert = require('node:assert/strict');

const html = `<!doctype html><html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/nexa-commercial-41.css">
<link rel="stylesheet" href="/nexa-gravador-ui.css">
<style>body{margin:0;padding:16px;background:var(--ce-bg)}section{margin-bottom:16px}</style>
<script src="/nexa-gravador-core.js"></script>
<script src="/tests/helpers/gravador-memoria.js"></script>
</head><body><div id="pc"></div><main id="cel" hidden></main></body></html>`;

async function abrir(browser, port, largura, tema) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.__errs = [];
  page.on('pageerror', e => page.__errs.push(e.message));
  const origin = 'http://127.0.0.1:' + port;
  await ctx.routeWebSocket('**/*', ws => ws.close());
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/gravador-lab.html') return route.fulfill({ contentType: 'text/html', body: html });
    return route.continue();
  });
  await page.goto(origin + '/gravador-lab.html');
  // A inclusão solta do script é inócua até o flag explícito.
  await page.addScriptTag({ url: origin + '/nexa-gravador-ui.js' });
  assert.equal(await page.evaluate(() => typeof window.NexaGravadorUI), 'undefined');
  await page.evaluate(tema => {
    document.documentElement.dataset.theme = tema;
    window.NEXA_GRAVADOR = true;
  }, tema);
  await page.addScriptTag({ url: origin + '/nexa-gravador-ui.js' });
  await page.evaluate(() => {
    let tempo = 1000;
    let emitir;
    const agora = () => tempo;
    const rede = window.criarGravadorMemoria({ agora });
    const frases = [];
    const chamadas = [];
    const pc = window.NexaGravadorUI.montar(document.getElementById('pc'), {
      papel: 'computador', transporte: rede.computador,
      conta: 'ficticia', atendimento: 'opaco-A', agora, aoFrase: f => frases.push(f.seq)
    });
    const cel = window.NexaGravadorUI.montar(document.getElementById('cel'), {
      papel: 'celular', transporte: rede.celular, gravador: 'ficticio', nome: 'Celular de teste', agora,
      captura: {
        iniciar(fn) { emitir = fn; chamadas.push('iniciar'); },
        pausar() { chamadas.push('pausar'); emitir('Frase final sintética.'); },
        interromper() { chamadas.push('interromper'); }
      }
    });
    window.lab = {
      pc, cel, rede, frases, chamadas, emitir: t => emitir(t), avancar: ms => { tempo += ms; },
      tick() { pc.adaptador.tick(); cel.adaptador.tick(); rede.esvaziar(); }
    };
  });
  return page;
}

async function layout(page, seletor, tema) {
  const medidas = await page.locator(seletor).evaluate(el => {
    const visivel = x => Boolean(x.getClientRects().length);
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      alvos: Array.from(el.querySelectorAll('button,input')).filter(visivel)
        .map(x => ({ largura: x.getBoundingClientRect().width, altura: x.getBoundingClientRect().height })),
      fundo: getComputedStyle(el.querySelector('.ng-card')).backgroundColor,
      status: el.querySelector('[role=status]').getAttribute('aria-live')
    };
  });
  assert.equal(medidas.overflow, false);
  assert.ok(medidas.alvos.length > 0);
  assert.ok(medidas.alvos.every(x => x.largura >= 44 && x.altura >= 44));
  assert.equal(medidas.fundo, tema === 'dark' ? 'rgb(20, 45, 52)' : 'rgb(255, 255, 255)');
  assert.equal(medidas.status, 'polite');
}

async function mostrar(page, papel) {
  await page.evaluate(papel => {
    document.getElementById('pc').hidden = papel !== 'pc';
    document.getElementById('cel').hidden = papel !== 'cel';
  }, papel);
}

async function fluxo(page, tema) {
  const pc = page.locator('#pc'), cel = page.locator('#cel');
  await layout(page, '#pc', tema);
  await pc.getByRole('button', { name: 'Usar o celular como gravador' }).click();
  await pc.locator('[data-ng=codigo]').waitFor({ state: 'visible' });
  const codigo = await pc.locator('[data-ng=codigo]').textContent();
  assert.match(codigo, /^\d{6}$/);
  assert.equal(await pc.getByRole('status').filter({ hasText: 'Aguardando' }).count(), 1);
  await layout(page, '#pc', tema);
  await mostrar(page, 'cel');
  await layout(page, '#cel', tema);
  await cel.getByLabel('Código do computador').fill(codigo);
  await cel.getByRole('button', { name: 'Conectar' }).click();
  await cel.getByRole('button', { name: 'Iniciar' }).waitFor({ state: 'visible' });
  assert.equal(await cel.getByRole('button', { name: 'Iniciar' }).isDisabled(), true);
  assert.doesNotMatch(await cel.innerText(), /prontuário|radar/i);
  assert.equal(await page.locator('#nexaR3, #mainApp, textarea').count(), 0);
  await cel.getByLabel('Confirmo que o paciente consentiu com a gravação.').check();
  await layout(page, '#cel', tema);
  await cel.getByRole('button', { name: 'Iniciar' }).click();
  await cel.getByRole('button', { name: 'Pausar' }).waitFor({ state: 'visible' });
  await page.evaluate(() => {
    const l = window.lab;
    l.emitir('Uma.'); l.emitir('Duas.'); l.emitir('Três.');
    const pacotes = l.rede.fila.splice(0);
    l.rede.entregar(pacotes[1]); l.rede.entregar(pacotes[1]);
    l.avancar(4000); l.tick();
  });
  assert.deepEqual(await page.evaluate(() => window.lab.frases), [1, 2, 3]);
  assert.equal(await cel.getByRole('timer').textContent(), '00:04');
  await mostrar(page, 'pc');
  assert.match(await pc.innerText(), /Celular de teste/);
  assert.match(await pc.innerText(), /Gravando/);
  await mostrar(page, 'cel');
  await page.evaluate(() => {
    const l = window.lab;
    l.rede.conectar(false); l.avancar(20000); l.tick();
  });
  assert.match(await cel.innerText(), /Conexão perdida/i);
  assert.equal(await cel.getByRole('button', { name: 'Iniciar' }).isDisabled(), true);
  await page.evaluate(() => {
    const l = window.lab;
    l.rede.conectar(true); l.avancar(5000); l.tick(); l.tick();
  });
  assert.match(await cel.getByRole('status').innerText(), /Pausado/);
  await cel.getByRole('button', { name: 'Iniciar' }).click();
  await cel.getByRole('button', { name: 'Pausar' }).waitFor({ state: 'visible' });
  await cel.getByRole('button', { name: 'Pausar' }).click();
  await cel.getByRole('status').filter({ hasText: 'Pausado' }).waitFor();
  await mostrar(page, 'pc');
  await pc.getByRole('button', { name: 'Desconectar' }).click();
  await page.evaluate(async () => {
    const l = window.lab;
    l.tick(); await Promise.resolve(); l.tick(); l.tick();
  });
  await pc.getByRole('status').filter({ hasText: 'Encerrado' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.lab.frases), [1, 2, 3, 4]);
  assert.deepEqual(await page.evaluate(() => window.lab.chamadas), ['iniciar', 'interromper', 'iniciar', 'pausar']);
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  assert.deepEqual(page.__errs, []);
}

(async () => {
  const { server, port } = await h.serve();
  let browser;
  let ok = true;
  try {
    browser = await h.chromium.launch({ headless: true });
    for (const largura of [390, 1440]) {
      for (const tema of ['light', 'dark']) {
        let page;
        try {
          page = await abrir(browser, port, largura, tema);
          await fluxo(page, tema);
          console.log('PASS', largura, tema);
        } catch (e) {
          ok = false;
          console.log('FAIL', largura, tema, String(e.message).split('\n')[0]);
        } finally {
          await page?.context().close();
        }
      }
    }
  } finally {
    await browser?.close();
    server.close();
  }
  process.exitCode = ok ? 0 : 1;
})().catch(() => { process.exitCode = 1; });
