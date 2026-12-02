/* S10.3d — fluxo REAL de autenticação da interface (botão Sair, formulário de login, outro médico) em laboratório: nenhum rascunho, resposta ou pergunta da consulta/médico anterior pode reaparecer.
 * O fixture só simula Supabase/IA; o aplicativo, o controlador e o módulo de respostas rápidas são os reais. Chromium + WebKit, desktop + mobile (ou um motor por argumento). */
const pw = require('playwright'), fs = require('fs'), http = require('http'), path = require('path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), fixture = fs.readFileSync(path.join(__dirname, 'browser-fixture.js'), 'utf8');
(async () => {
  const server = http.createServer((req, res) => { let f = decodeURIComponent(req.url.split('?')[0]); if (f === '/') f = '/index.html'; const full = path.join(root, f); if (!full.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    try { let b = fs.readFileSync(full); if (f === '/index.html') b = Buffer.from(b.toString().replace('<head>', '<head><script>' + fixture.replace(/<\/script/gi, '<\\/script') + '</script>')); res.setHeader('Content-Type', f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'application/octet-stream'); res.end(b); } catch { res.writeHead(404).end(); } });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port, rep = {}, failures = [];
  for (const engine of (process.argv[2] ? [process.argv[2]] : ['chromium', 'webkit'])) {
    const browser = await pw[engine].launch({ headless: true });
    for (const [label, vp] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
      const tag = engine + '/' + label, ctx = await browser.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { localStorage.setItem('sb-synthetic-auth-mode', 'real'); if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('sb-synthetic-auth-token', JSON.stringify({ access_token: 'synthetic-token', user: { id: 'aaaaaaaa-0000-4000-8000-0000000000a1', email: 'a@example.invalid', user_metadata: { display_name: 'Médico A' } } })); } } catch {} }); const page = await ctx.newPage(); page.setDefaultTimeout(30000); page.on('dialog', d => d.accept());
      let step = 'goto';
      try {
        await page.goto('http://127.0.0.1:' + port, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.currentProf?.clinical_access && window.nexaRadar && document.getElementById('nfStart'));
        const begin = async () => { try { await page.locator('#nexaNewCaseBtn').click({ timeout: 4000 }); } catch { /* button gone: the app already moved on */ }
          await page.waitForFunction(() => document.body.dataset.nexaClinicalPhase === 'consult');
          await page.evaluate(() => { const set = (k, v) => { const el = document.querySelector(`.field[data-key="${k}"] textarea`); if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } }; set('queixa_principal', 'Tosse e falta de ar há 3 dias.'); set('hda', 'Paciente refere tosse produtiva, falta de ar aos esforços e febre não aferida.'); });
          await page.waitForFunction(() => window.nexaRadar.state.items.length >= 3 && document.querySelector('.nexa-quick18160 .nexa-quick-input18160'), null, { timeout: 25000 }); };
        const settle = async () => { await page.waitForLoadState('domcontentloaded'); await page.waitForTimeout(1200); await page.waitForLoadState('domcontentloaded'); };
        const quick = async () => { for (let i = 0; ; i++) { try { return await quickOnce(); } catch (e) { if (i > 4 || !/context was destroyed|navigation/i.test(e.message)) throw e; await settle(); } } };
        const quickOnce = () => page.evaluate(() => ({ id: document.querySelector('.nexa-quick18160')?.dataset.quickFor || null, value: document.querySelector('.nexa-quick18160 .nexa-quick-input18160')?.value ?? null, drafts: window.nexaRadarQuickAnswersS103?.draftCount?.() ?? -1, ledger: Object.keys(window.nexaRadar.snapshot().ledger) }));
        // ---- médico A, consulta 1: complemento digitado (não registrado) + uma resposta registrada ----
        step = 'begin A'; await begin(); const a = await quick(); assert.ok(a.id);
        await page.locator('.nexa-quick18160 .nexa-quick-input18160').fill('COMPLEMENTO-MEDICO-A'); await page.waitForTimeout(200);
        await page.evaluate(() => window.nexaRadar.respond('allergies', 'Alergia a dipirona')); const ledgerA = (await quick()).ledger; assert.ok(ledgerA.includes('allergies'));
        const profA = await page.evaluate(() => window.currentProf.id);
        step = 'logout A'; // ---- LOGOUT pelo botão real ----
        await page.evaluate(() => document.getElementById('logoutBtn').click());
        await page.waitForSelector('#authEmail', { state: 'visible', timeout: 30000 });
        await settle(); const afterLogout = await quick(); assert.equal(afterLogout.drafts <= 0, true, tag + ': rascunhos limpos após logout (' + afterLogout.drafts + ')'); assert.deepEqual(afterLogout.ledger, [], tag + ': ledger do médico A limpo após logout');
        step = 'login B'; // ---- LOGIN pelo formulário real como OUTRO médico (B) ----
        await page.fill('#authEmail', 'b@example.invalid'); await page.fill('#authPassword', 'senha-sintetica-1'); await page.click('#authSubmitBtn');
        await page.waitForFunction(id => window.currentProf?.id && window.currentProf.id !== id, profA, { timeout: 25000 });
        const profB = await page.evaluate(() => window.currentProf.id); assert.notEqual(profB, profA);
        step = 'begin B'; await begin(); const b = await quick();
        assert.equal(b.value, '', tag + ': médico B não vê o complemento do médico A (' + b.value + ')'); assert.equal(b.ledger.includes('allergies'), false, tag + ': médico B não herda a resposta de alergias do A');
        const fieldsB = await page.evaluate(() => document.querySelector('.field[data-key="hda"] textarea').value); assert.ok(!/COMPLEMENTO-MEDICO-A|dipirona/i.test(fieldsB));
        // ---- B digita, sai, A volta: nada de B ----
        await page.locator('.nexa-quick18160 .nexa-quick-input18160').fill('COMPLEMENTO-MEDICO-B'); await page.waitForTimeout(200);
        step = 'logout B'; await page.evaluate(() => document.getElementById('logoutBtn').click()); await page.waitForSelector('#authEmail', { state: 'visible', timeout: 30000 });
        step = 'login A'; await page.fill('#authEmail', 'a@example.invalid'); await page.fill('#authPassword', 'senha-sintetica-1'); await page.click('#authSubmitBtn');
        await page.waitForFunction(id => window.currentProf?.id === id, profA, { timeout: 25000 }); await begin(); const a2 = await quick();
        assert.equal(a2.value, '', tag + ': médico A de volta não vê o complemento do B (' + a2.value + ')'); assert.equal(a2.ledger.includes('allergies'), false, tag + ': nenhuma resposta antiga de A reaparece na nova consulta');
        rep[tag] = 'PASS';
      } catch (e) { failures.push(tag + ' [step: ' + step + ']: ' + String(e.message).split('\n').slice(0, 3).join(' | ').slice(0, 420)); rep[tag] = 'FAIL'; }
      await page.context().close();
    }
    await browser.close();
  }
  server.close(); console.log((failures.length ? 'S103D_AUTH_FAIL ' : 'S103D_AUTH_PASS ') + JSON.stringify({ ...rep, failures })); process.exit(failures.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
