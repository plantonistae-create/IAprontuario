// E2E do comando de laboratório, com executáveis falsos e regras reais.
// Sem navegador, rede ou modelos; executar apenas fora do sandbox de desenvolvimento.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsos, casoFalso } = await import('./helpers/core-offline.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-offline-e2e-'));
  let saida;
  try {
    const env = prepararFalsos(pasta);
    const casos = join(pasta, 'casos.json');
    fs.writeFileSync(casos, JSON.stringify([casoFalso]));
    const cli = resolve(__dirname, '../tools/core-offline/ensaio.mjs');
    const p = spawnSync(process.execPath, [cli, casos], {
      encoding: 'utf8',
      env: { ...env, NEXA_PATHS: join(pasta, 'ausente.txt'), NEXA_CAPTURE_TRANSCRIPT: '1', NEXA_CASE_MODE: 'upper' },
    });
    saida = p.stdout.match(/^Relatório e áudio inventado em (.+)$/m)?.[1];
    assert.equal(p.status, 0, p.stderr + p.stdout);
    assert.ok(saida);
    const rel = JSON.parse(fs.readFileSync(join(saida, 'relatorio.json'), 'utf8'));
    const c = rel.casos[0];
    assert.equal(c.erro, undefined);
    assert.deepEqual(Object.keys(c.etapas), ['audio', 'transcricao', 'prontuario', 'ajustar', 'revisar']);
    assert.deepEqual(c.texto_erros, []);
    assert.deepEqual(c.transcricao_erros, []);
    assert.ok(c.etapas.transcricao.rss_bytes > 0);
    const site = JSON.parse(fs.readFileSync(join(saida, casoFalso.id, 'resposta-site.json'), 'utf8'));
    assert.deepEqual(site, c.resposta_site);
    assert.equal(site.fields.hda, 'NEGA FEBRE. SEM DEMAIS QUEIXAS.');
    assert.equal(site.fields.hipotese_diagnostica, '');
    assert.equal(site.transcript_is_training_label, false);
    assert.match(fs.readFileSync(join(saida, 'relatorio.md'), 'utf8'), /Auditoria/);
    console.log('PASS ensaio local do áudio falso à resposta do site e aos relatórios');
  } finally {
    if (saida) fs.rmSync(saida, { recursive: true, force: true });
    fs.rmSync(pasta, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
