/* S10.3d — fluxo REAL de autenticação da interface (botão Sair, formulário de login, outro médico) em laboratório: nenhum rascunho, resposta ou pergunta da consulta/médico anterior pode reaparecer.
 * O fixture só simula Supabase/IA; o aplicativo, o controlador e o módulo de respostas rápidas são os reais. Chromium + WebKit, desktop + mobile (ou um motor por argumento). */
const pw = require('playwright'), fs = require('fs'), http = require('http'), path = require('path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), fixture = fs.readFileSync(path.join(__dirname, 'browser-fixture.js'), 'utf8');
(async () => {
  const server = http.createServer((req, res) => { let f = decodeURIComponent(req.url.split('?')[0]); if (f === '/') f = '/index.html'; const full = path.join(root, f); if (!full.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    try { let b = fs.readFileSync(full); if (f === '/index.html') b = Buffer.from(b.toString().replace('<head>', '<head><script>' + fixture.replace(/<\/script/gi, '<\\/script') + '</script>')); res.setHeader('Content-Type', f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'application/octet-stream'); res.end(b); } catch { res.writeHead(404).end(); } });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port, rep = {}, failures = [];
  for (const engine of (process.argv[2] ? [process.argv[2]] : ['chromium'] /* Radar 3.3 cards exist only while recording; headless WebKit has no fake microphone. WebKit layout smoke: nexa-radar-visual-flow / nexa-radar-ps-mode */)) {
    const browser = await pw[engine].launch({ headless: true, args: engine === 'chromium' ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] : [] });
    for (const [label, vp] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
      const tag = engine + '/' + label, ctx = await browser.newContext({ viewport: vp, permissions: engine === 'chromium' ? ['microphone'] : [] }); await ctx.addInitScript(() => { try { localStorage.setItem('sb-synthetic-auth-mode', 'real'); if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('sb-synthetic-auth-token', JSON.stringify({ access_token: 'synthetic-token', user: { id: 'aaaaaaaa-0000-4000-8000-0000000000a1', email: 'a@example.invalid', user_metadata: { display_name: 'Médico A' } } })); } } catch {} }); const page = await ctx.newPage(); page.setDefaultTimeout(30000); const dialogs = []; page.on('dialog', d => { dialogs.push(d.message().slice(0, 80)); d.accept(); });
      let step = 'goto';
      try {
        await page.goto('http://127.0.0.1:' + port, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.currentProf?.clinical_access && window.nexaRadar && document.getElementById('nfStart'));
        const begin = async () => { try { await page.locator('#nexaNewCaseBtn').click({ timeout: 4000 }); } catch { /* button gone: the app already moved on */ }
          await page.waitForFunction(() => document.body.dataset.nexaClinicalPhase === 'consult');
          await page.evaluate(() => { const set = (k, v) => { const el = document.querySelector(`.field[data-key="${k}"] textarea`); if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } }; set('queixa_principal', 'Tosse e falta de ar há 3 dias.'); set('hda', 'Paciente refere tosse produtiva, falta de ar aos esforços e febre não aferida.'); });
          
          // Radar 3.3 shows its cards (and free-text complement inputs) only while recording: start the (fake) recording after each login/reset.
          if (!await page.evaluate(() => window.nexaRadarTransport.recording())) { if (!await page.locator('#consent').isChecked()) await page.locator('#consent').check(); await page.locator('#nfStart').click(); await page.waitForFunction(() => window.nexaRadarTransport.recording()); }
          await page.waitForFunction(() => window.nexaRadar.state.items.length >= 3, null, { timeout: 25000 });
          // 4.1.1: essentials are answered in their permanent card editor, not in the priority list.
          if (!await page.locator('#r3EssEdit [data-r3item]').count()) await page.locator('#r3Ess [data-c="allergies"]').click();
          await page.waitForFunction(() => document.querySelector('#nexaR3 [data-r3="comp"]'), null, { timeout: 25000 }); };
        const openComp = async () => { const L = page.locator('#nexaR3 [data-r3="comp"]').first(); if (!await L.isVisible()) { const d = page.locator('#nexaR3 .r3-card:has([data-r3="comp"]) [data-r3="detail"]').first(); if (await d.count()) await d.click(); } };
        const stopRec = async () => { await page.waitForTimeout(400); if (await page.evaluate(() => window.nexaRadarTransport?.recording?.())) { await page.locator('#nfTopEnd:visible,#nfFinish:visible').first().click(); await page.waitForFunction(() => !window.nexaRadarTransport.recording()); const cta = page.locator('#nfTopProcess:visible,#nfProcess:visible,#processBtn:visible').first(); const enabled = await page.waitForFunction(() => { const b = [...document.querySelectorAll('#nfTopProcess,#nfProcess,#processBtn')].find(x => x.getClientRects().length); return !!b && !b.disabled; }, null, { timeout: 6000 }).then(() => true, () => false);   /* no audio chunk (very short fake recording) => nothing to process, logout is not blocked */
 if (enabled) { await cta.click(); await page.waitForFunction(() => document.body.dataset.nexaClinicalPhase === 'review', null, { timeout: 25000 }); } } };   // product rule: logout is refused while unprocessed audio exists, so the consultation is processed first   // logout is a post-recording action in Radar 3.3
        // Corrigido: após logout→login na MESMA aba a barra de gravação (#nfStart) é reconstruída sem recarregar a página.
        const reloadSession = async id => { /* sem recarregar: a barra de gravação deve ser reconstruída após logout→login na MESMA aba (correção em nexa-final-ui-v18.js) */ await page.waitForFunction(i => window.currentProf?.id === i && window.nexaRadar && document.getElementById('nfStart'), id, { timeout: 30000 }); };
        const settle = async () => { await page.waitForLoadState('domcontentloaded'); await page.waitForTimeout(1200); await page.waitForLoadState('domcontentloaded'); };
        const quick = async () => { for (let i = 0; ; i++) { try { return await quickOnce(); } catch (e) { if (i > 4 || !/context was destroyed|navigation/i.test(e.message)) throw e; await settle(); } } };
        const quickOnce = () => page.evaluate(() => ({ id: document.querySelector('#nexaR3 [data-r3="comp"]')?.closest('.r3-card')?.dataset.r3item || null, value: document.querySelector('#nexaR3 [data-r3="comp"]')?.value ?? null, drafts: [...document.querySelectorAll('#nexaR3 input,#nexaR3 textarea')].filter(i => i.value && i.type !== 'checkbox').length, ledger: Object.keys(window.nexaRadar.snapshot().ledger) }));
        // ---- médico A, consulta 1: complemento digitado (não registrado) + uma resposta registrada ----
        step = 'begin A'; await begin(); const a = await quick(); assert.ok(a.id);
        await openComp(); await page.locator('#nexaR3 [data-r3="comp"]').first().fill('COMPLEMENTO-MEDICO-A'); await page.waitForTimeout(200);
        await page.evaluate(() => window.nexaRadar.respond('allergies', 'Alergia a dipirona')); const ledgerA = (await quick()).ledger; assert.ok(ledgerA.includes('allergies'));
        const profA = await page.evaluate(() => window.currentProf.id);
        step = 'logout A'; // ---- LOGOUT pelo botão real ----
        await stopRec(); await page.evaluate(() => document.getElementById('logoutBtn').click());
        await page.waitForSelector('#authEmail', { state: 'visible', timeout: 30000 });
        await settle(); const afterLogout = await quick(); assert.equal(afterLogout.drafts <= 0, true, tag + ': rascunhos limpos após logout (' + afterLogout.drafts + ')'); assert.deepEqual(afterLogout.ledger, [], tag + ': ledger do médico A limpo após logout');
        step = 'login B'; // ---- LOGIN pelo formulário real como OUTRO médico (B) ----
        await page.fill('#authEmail', 'b@example.invalid'); await page.fill('#authPassword', 'senha-sintetica-1'); await page.click('#authSubmitBtn');
        await page.waitForFunction(id => window.currentProf?.id && window.currentProf.id !== id, profA, { timeout: 25000 });
        const profB = await page.evaluate(() => window.currentProf.id); assert.notEqual(profB, profA);
        await reloadSession(profB);
        step = 'begin B'; await begin(); const b = await quick();
        assert.equal(b.value, '', tag + ': médico B não vê o complemento do médico A (' + b.value + ')'); assert.equal(b.ledger.includes('allergies'), false, tag + ': médico B não herda a resposta de alergias do A');
        const fieldsB = await page.evaluate(() => document.querySelector('.field[data-key="hda"] textarea').value); assert.ok(!/COMPLEMENTO-MEDICO-A|dipirona/i.test(fieldsB));
        // ---- B digita, sai, A volta: nada de B ----
        await openComp(); await page.locator('#nexaR3 [data-r3="comp"]').first().fill('COMPLEMENTO-MEDICO-B'); await page.waitForTimeout(200);
        step = 'logout B'; await stopRec(); await page.evaluate(() => document.getElementById('logoutBtn').click()); await page.waitForSelector('#authEmail', { state: 'visible', timeout: 30000 });
        step = 'login A'; await page.fill('#authEmail', 'a@example.invalid'); await page.fill('#authPassword', 'senha-sintetica-1'); await page.click('#authSubmitBtn');
        await page.waitForFunction(id => window.currentProf?.id === id, profA, { timeout: 25000 }); await reloadSession(profA); await begin(); const a2 = await quick();
        assert.equal(a2.value, '', tag + ': médico A de volta não vê o complemento do B (' + a2.value + ')'); assert.equal(a2.ledger.includes('allergies'), false, tag + ': nenhuma resposta antiga de A reaparece na nova consulta');
        rep[tag] = 'PASS';
      } catch (e) { failures.push(tag + ' [step: ' + step + '; dialogs: ' + JSON.stringify(dialogs) + ']: ' + String(e.message).split('\n').slice(0, 3).join(' | ').slice(0, 420)); rep[tag] = 'FAIL'; }
      await page.context().close();
    }
    await browser.close();
  }
  server.close(); console.log((failures.length ? 'S103D_AUTH_FAIL ' : 'S103D_AUTH_PASS ') + JSON.stringify({ ...rep, failures })); process.exit(failures.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
