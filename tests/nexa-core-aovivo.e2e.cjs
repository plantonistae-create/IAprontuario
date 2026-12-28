// E2E do CLI com WAV inventado e processos falsos. Sem navegador ou modelos.
// Rodar apenas fora do sandbox de desenvolvimento (time -l do macOS).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosAoVivo, pcmFalso } = await import('./helpers/core-offline.mjs');
  const { fazerWav } = await import('../tools/core-offline/aovivo.mjs');
  const pasta = fs.mkdtempSync('/tmp/nexa-aovivo-e2e-');
  let saida;
  try {
    const env = prepararFalsosAoVivo(pasta, ['Estou com dor de garganta. Tem febre?', 'Tem febre? Não.']);
    const wav = join(pasta, 'consulta.wav'), txt = join(pasta, 'transcricao.txt');
    fs.writeFileSync(wav, fazerWav(pcmFalso([13000, 3000], [500, 0])));
    fs.writeFileSync(txt, 'Estou com dor de garganta. Tem febre? Não.');
    const p = spawnSync(process.execPath, [resolve(__dirname, '../tools/core-offline/aovivo.mjs'), wav, txt], { encoding: 'utf8', env });
    saida = p.stdout.match(/^Relatório e áudio inventado em (.+)$/m)?.[1];
    assert.equal(p.status, 0, p.stderr + p.stdout);
    assert.ok(saida);
    const rel = JSON.parse(fs.readFileSync(join(saida, 'relatorio.json')));
    const a = rel.casos[0].aovivo;
    assert.equal(rel.sintetico, true);
    assert.equal(a.trechos.length, 2);
    assert.equal(a.eventos[1].transcript, 'Não.');
    assert.equal(a.trechos[0].processo.carga_modelo_ms, 23.5);
    assert.equal(a.diferenca.taxa, 0);
    assert.ok(a.mudancas.length);
    assert.ok(a.perguntas_vivo > 0);
    assert.equal(a.perguntas_vivo, a.perguntas_final);
    assert.equal(a.registro_vivo.eligibility.training, false);
    assert.match(fs.readFileSync(join(saida, 'relatorio.md'), 'utf8'), /## Ao vivo/);
    console.log('PASS ensaio ao vivo do WAV aos eventos, Radar e relatórios');
  } finally {
    if (saida) fs.rmSync(saida, { recursive: true, force: true });
    fs.rmSync(pasta, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
