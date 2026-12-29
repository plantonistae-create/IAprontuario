// E2E do CLI offline com executáveis falsos. Requer sandbox do macOS.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosFatos, casoFatosFalso } = await import('./helpers/core-offline.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-fatos-e2e-'));
  let saida;
  try {
    const casos = join(pasta, 'casos.json');
    fs.writeFileSync(casos, JSON.stringify([casoFatosFalso]));
    const p = spawnSync(process.execPath, [resolve(__dirname, '../tools/core-offline/ensaio.mjs'), casos, '--fatos'], {
      encoding: 'utf8', env: prepararFalsosFatos(pasta),
    });
    saida = p.stdout.match(/^Relatório e áudio inventado em (.+)$/m)?.[1];
    assert.equal(p.status, 0, p.stderr + p.stdout);
    assert.ok(saida);
    const c = JSON.parse(fs.readFileSync(join(saida, 'relatorio.json'), 'utf8')).casos[0];
    assert.ok(c.texto_erros.length > 0);
    assert.deepEqual(c.por_fatos.texto_erros, []);
    const dir = join(saida, c.id);
    const processos = fs.readFileSync(join(dir, 'processos.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(processos.map(p => p.etapa), ['audio', 'transcricao', 'prontuario']);
    const audit = JSON.parse(fs.readFileSync(join(dir, 'fatos-audit.json'), 'utf8'));
    assert.ok(audit.fatos.some(f => f.origem === 'regra' && f.pergunta === 'Teve febre?' && f.pedaco.endsWith('#1')));
    assert.ok(audit.avisos.some(a => /resposta sem leitura/i.test(a.motivo)));
    assert.ok(audit.frases.every(f => f.fatos.every(id => audit.fatos.some(a => a.id === id))));
    assert.match(fs.readFileSync(join(saida, 'relatorio.md'), 'utf8'), /Prontuário por fatos com prova/);
    console.log('PASS ensaio por fatos com uma carga, comparação e provas');
  } finally {
    if (saida) fs.rmSync(saida, { recursive: true, force: true });
    fs.rmSync(pasta, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
