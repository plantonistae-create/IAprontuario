/* S10.3d — a interface de homologação médica funciona (mecânica) e NÃO aprova nada sozinha.
 * Este teste automatizado grava só em diretório temporário com origin="automated-test"; o verificador RECUSA esse arquivo como homologação médica (controle negativo). */
const pw = require('playwright'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('node:assert/strict');
process.env.HML_TEST = '1'; process.env.HML_NO_OPEN = '1';
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'hml-')); process.env.HML_OUT = OUT;
const H = require('../homologacao/servidor.cjs'), { verificar } = require('../homologacao/verificar.cjs'), { CENARIOS } = require('../homologacao/cenarios.cjs');

(async () => {
  await new Promise(r => H.server.listen(0, '127.0.0.1', r)); const port = H.server.address().port, base = `http://127.0.0.1:${port}/`;
  const browser = await pw.chromium.launch({ headless: true }); const rep = {};
  try {
    const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); page.setDefaultTimeout(60000);
    page.on('dialog', d => d.accept()); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(base); await page.waitForSelector('#list button');
    // 1) nada nasce aprovado
    assert.equal(await page.locator('#list button.st-aprovado').count(), 0, 'nenhum cenário nasce aprovado');
    assert.equal(await page.locator('#list button').count(), CENARIOS.length);
    assert.ok(await page.locator('#aprova').isDisabled(), 'aprovar fica desabilitado até reproduzir a consulta');
    assert.ok(await page.locator('#testmode').isVisible(), 'modo de teste aparece marcado');
    // 2) cenário C05 ("Nego febre"): reproduz no app real, conferência automática, decisão
    await page.fill('#medico', 'Teste Automatizado');
    await page.locator('#list button[data-id="C05"]').click();
    await page.waitForFunction(() => document.querySelector('#cTitulo').textContent.startsWith('C05'));
    await page.waitForFunction(() => document.getElementById('app').contentWindow.document.body?.dataset.nexaClinicalPhase === 'consult');
    await page.waitForFunction(() => !document.getElementById('play').disabled, null, { timeout: 90000 }); await page.click('#play');
    await page.waitForFunction(() => /✓|✗/.test(document.getElementById('auto').textContent), null, { timeout: 90000 });
    const auto = await page.locator('#auto').innerText(); assert.ok(!/✗/.test(auto), 'conferência C05: ' + auto); rep.c05_auto = auto.replace(/\n/g, ' | ');
    const fever = await page.evaluate(() => document.getElementById('app').contentWindow.nexaRadar.state.facts.fever.state); assert.equal(fever, 'known_absent');
    await page.fill('#nota', 'ok (teste)'); await page.click('#aprova');
    await page.waitForFunction(() => /Salvo/.test(document.getElementById('saved').textContent));
    const file = H.fileFor(H.info().head), rec = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(rec.origin, 'automated-test'); assert.equal(rec.resultados.find(r => r.id === 'C05').veredito, 'aprovado'); assert.equal(rec.resultados.filter(r => r.veredito === 'aprovado').length, 1);
    // 3) reprovar exige motivo
    await page.locator('#list button[data-id="C13"]').click(); await page.waitForFunction(() => document.querySelector('#cTitulo').textContent.startsWith('C13'));
    await page.waitForFunction(() => document.getElementById('app').contentWindow.document.body?.dataset.nexaClinicalPhase === 'consult');
    await page.waitForFunction(() => !document.getElementById('play').disabled, null, { timeout: 90000 }); await page.click('#play'); await page.waitForFunction(() => /✓|✗/.test(document.getElementById('auto').textContent), null, { timeout: 90000 });
    assert.ok(!/✗/.test(await page.locator('#auto').innerText()), 'contradição C13 detectada no app real');
    await page.fill('#nota', ''); await page.click('#reprova');
    assert.equal((await page.locator('#list button[data-id="C13"]').getAttribute('class')).includes('st-reprovado'), false, 'reprovar sem motivo não registra');
    // 3b) S11.0 — interlocutores no app real: relato de terceiro sem rótulo NÃO vira achado do paciente e aparece rotulado
    await page.locator('#list button[data-id="C09"]').click(); await page.waitForFunction(() => document.querySelector('#cTitulo').textContent.startsWith('C09'));
    await page.waitForFunction(() => !document.getElementById('play').disabled, null, { timeout: 90000 }); await page.click('#play');
    await page.waitForFunction(() => /✓|✗/.test(document.getElementById('auto').textContent), null, { timeout: 90000 });
    assert.ok(!/✗/.test(await page.locator('#auto').innerText()), 'C09 conferência no app real');
    const c09 = await page.evaluate(() => { const w = document.getElementById('app').contentWindow, st = w.nexaRadar.state; return { state: st.facts.comorbidities.state, code: st.evidenceStates?.comorbidities?.code, label: st.evidenceStates?.comorbidities?.label, review: st.evidenceStates?.comorbidities?.requires_physician_review }; });
    assert.equal(c09.state, 'unknown'); assert.equal(c09.code, 'reported_by_third_party'); assert.match(c09.label, /terceiro/i); assert.equal(c09.review, true); rep.c09 = c09.label;
    // 4) consultas consecutivas (C15): ação do médico + nova consulta automática
    await page.locator('#list button[data-id="C15"]').click(); await page.waitForFunction(() => document.querySelector('#cTitulo').textContent.startsWith('C15'));
    await page.waitForFunction(() => document.getElementById('app').contentWindow.document.body?.dataset.nexaClinicalPhase === 'consult');
    await page.waitForFunction(() => !document.getElementById('play').disabled, null, { timeout: 90000 }); await page.click('#play');
    await page.waitForSelector('#acao', { state: 'visible' });
    await page.waitForFunction(() => document.getElementById('app').contentWindow.document.querySelector('.nexa-quick18160 .nexa-quick-input18160'), null, { timeout: 30000 });
    await page.evaluate(() => { const i = document.getElementById('app').contentWindow.document.querySelector('.nexa-quick18160 .nexa-quick-input18160'); i.value = 'COMPLEMENTO-NAO-REGISTRADO'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.click('#acaoOk'); await page.waitForSelector('#acao', { state: 'visible', timeout: 30000 }); await page.click('#acaoOk');
    await page.waitForFunction(() => /✓|✗/.test(document.getElementById('auto').textContent), null, { timeout: 30000 });
    const leak = await page.evaluate(() => [...document.getElementById('app').contentWindow.document.querySelectorAll('.nexa-quick-input18160')].map(i => i.value).filter(Boolean));
    assert.deepEqual(leak, [], 'o complemento da consulta A não aparece na B (no fluxo real da interface)'); rep.c15_leak = leak;
    assert.ok(!/✗/.test(await page.locator('#auto').innerText()), 'C15 conferência');
    assert.deepEqual(errs.filter(e => !/CAMPOS_ALTERADOS_DURANTE_SALVAMENTO/.test(e)), [], 'sem erros de página (exceto o já conhecido CAMPOS_ALTERADOS_DURANTE_SALVAMENTO)');
    // 5) verificador: o arquivo do teste NÃO vale como homologação médica
    const v = verificar(JSON.parse(fs.readFileSync(file, 'utf8')), { head: H.info().head });
    assert.equal(v.apto, false); assert.ok(v.motivos.some(m => /origem/.test(m)) && v.motivos.some(m => /sem decisão/.test(m)), v.motivos.join('; ')); rep.verificador_recusa = v.motivos.length;
    // 6) verificador (unitário): só aprova com tudo aprovado, HEAD exato, integridade e origem médica
    const head = H.info().head, base0 = { schema: 'nexa.hml.result.v1', head, branch: 'x', dirty_worktree: false, scenarios_sha256: H.info().scenarios_sha256, origin: 'physician-ui', medico: 'Dra. Teste Sintético', iniciado_em: 'x', atualizado_em: 'x', concluida: true,
      resultados: CENARIOS.map(c => ({ id: c.id, veredito: 'aprovado', nota: '', decidido_em: 'x', conferencia_automatica: null })) };
    const ok = H.seal({ ...base0 }); assert.equal(verificar(ok, { head }).apto, true);
    assert.equal(verificar(ok, { head: 'f'.repeat(40) }).apto, false, 'HEAD diferente invalida');
    const tamper = JSON.parse(JSON.stringify(ok)); tamper.resultados[0].veredito = 'reprovado'; assert.equal(verificar(tamper, { head }).apto, false, 'adulteração detectada');
    const rep1 = H.seal({ ...base0, resultados: base0.resultados.map((r, i) => i === 3 ? { ...r, veredito: 'reprovado', nota: 'erro' } : r) }); assert.equal(verificar(rep1, { head }).apto, false, 'um reprovado impede');
    assert.equal(verificar(H.seal({ ...base0, concluida: false }), { head }).apto, false); assert.equal(verificar(H.seal({ ...base0, medico: '' }), { head }).apto, false);
    assert.equal(verificar(H.seal({ ...base0, scenarios_sha256: '0'.repeat(64) }), { head }).apto, false, 'cenários alterados invalidam');
    console.log('S103D_HML_PASS ' + JSON.stringify(rep));
  } finally { await browser.close(); H.server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
