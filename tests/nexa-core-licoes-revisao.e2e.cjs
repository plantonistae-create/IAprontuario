// E2E da revisão das consultas, só com consultas inventadas. FOTO=prefixo guarda imagens.
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('./helpers/radar3-harness.cjs');
(async () => {
  const { iniciarServidor } = await import('../tools/core-licoes/servidor.mjs');
  const { consultasInventadas } = await import('../tools/core-licoes/revisao.mjs');
  const consultas = await consultasInventadas(), pasta = await mkdtemp(join(tmpdir(), 'nexa-revisao-e2e-'));
  const buscar = async url => ({ ok: true, json: async () => url.includes('/token') ? { access_token: 't', user: { id: '11111111-1111-4111-8111-111111111111' } }
    : url.includes('nexa_transcricoes') ? consultas.filter(c => c.transcricao).map(c => ({ consulta: c.id, texto: c.transcricao }))
      : consultas.map(c => ({ id: c.id, created_at: c.quando, fields: c.fields, original: c.original })) });
  const app = await iniciarServidor({ pasta, fetch: buscar }), browser = await chromium.launch();
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const p = await (await browser.newContext({ viewport: { width, height } })).newPage(), erros = [];
      p.on('pageerror', e => erros.push(e.message)); p.on('console', m => m.type() === 'error' && erros.push(m.text()));
      await p.goto(app.url + 'revisar');
      const foto = nome => process.env.FOTO ? p.screenshot({ path: `${process.env.FOTO}${width}-${nome}.png` }) : null;
      await p.locator('#entrar').waitFor(); await foto('entrar');
      if (width > 700) {
        await p.fill('#email', 'medico@example.invalid'); await p.fill('#senha', 'inventada'); await p.click('#form-entrar button[type=submit]');
      } else await p.click('#experimentar');
      await p.locator('#revisar').waitFor();
      assert.equal(await p.inputValue('#senha'), '');
      assert.match(await p.textContent('#transcricao'), /levotiroxina/);
      assert.equal(await p.textContent('#guardar'), 'Está certo');
      await p.fill('#campo-medicacoes', 'LEVOTIROXINA 50 MCG');
      assert.equal(await p.textContent('#guardar'), 'Guardar correção'); await foto('corrigir');
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await p.click('#guardar'); await p.getByText('Consulta 2 de 3').waitFor();
      await p.keyboard.press('Meta+Enter'); await p.getByText('Consulta 3 de 3').waitFor();
      assert.match(await p.textContent('#transcricao'), /não foi guardada/); await foto('reprovar');
      await p.click('#reprovar'); await p.locator('#fim').waitFor();
      assert.match(await p.textContent('#texto-fim'), /Certas: 1\. Corrigidas: 1\. Reprovadas: 1\./);
      await p.click('#voltar-fim'); await p.getByText('Consulta 3 de 3').waitFor();
      await p.click('#pular'); await p.locator('#fim').waitFor(); await foto('fim');
      await p.click('#sair'); await p.locator('#entrar').waitFor();
      assert.deepEqual(erros, []); await p.context().close();
    }
    assert.equal((await readFile(join(pasta, 'revisoes.jsonl'), 'utf8')).trim().split('\n').length, 3);
    console.log('PASS revisão das consultas');
  } finally { await browser.close(); await app.fechar(); await rm(pasta, { recursive: true }); }
})().catch(e => { console.error('FAIL', e); process.exit(1); });
