// E2E do CLI com tons inventados e processos falsos, fora do sandbox de desenvolvimento.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsosVozes } = await import('./helpers/core-offline.mjs');
  const { conversaVozes, temNumpy } = await import('./helpers/core-offline-vozes.mjs');
  if (!temNumpy()) { console.log('SKIP numpy indisponível na venv local'); return; }
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-vozes-e2e-'));
  let saida;
  try {
    const env = prepararFalsosVozes(pasta, conversaVozes);
    const caso = { id: 'inventado-vozes', falas: conversaVozes.map(f => ({ texto: f.texto, hz: f.hz, quem: f.papel === 'MÉDICO' ? 'médico' : 'paciente' })),
      esperado: { transcricao: [{ tipo: 'fala', tem: 'febre' }], texto: [{ campo: 'hda', tem: 'febre' }] } };
    const entrada = join(pasta, 'casos.json');
    fs.writeFileSync(entrada, JSON.stringify([caso]));
    const p = spawnSync(process.execPath, [resolve(__dirname, '../tools/core-offline/ensaio.mjs'), entrada, '--quem-falou', '--ruido=forte'], { encoding: 'utf8', env });
    saida = p.stdout.match(/^Relatório e áudio inventado em (.+)$/m)?.[1];
    assert.equal(p.status, 0, p.stderr + p.stdout);
    assert.ok(saida);
    const dir = join(saida, caso.id);
    const ler = nome => JSON.parse(fs.readFileSync(join(dir, nome), 'utf8'));
    const voz = ler('quem-falou.json'), texto = ler('quem-falou-texto.json');
    assert.equal(voz.confirmado_pelo_medico, false);
    assert.equal(voz.medida.acerto, voz.medida.palavras_referencia);
    assert.ok(texto.medida.incerto > 0);
    assert.deepEqual(voz.linhas.map(l => l.papel), conversaVozes.map(f => f.papel));
    for (const l of voz.linhas) assert.deepEqual(Object.keys(l).sort(), ['folga', 'grupo', 'papel', 'texto']);
    const { segments } = ler('consultation-speakers.json');
    assert.deepEqual(segments.map(s => s.speaker), ['A', 'B', 'A', 'B', 'A', 'B']);
    assert.deepEqual(segments.map(s => s.text), conversaVozes.map(f => f.texto));
    assert.ok(fs.existsSync(join(dir, 'com-papeis-resposta-site.json')));
    const processos = fs.readFileSync(join(dir, 'processos.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(processos.map(p => p.etapa), ['audio', 'transcricao', 'prontuario']);
    assert.match(fs.readFileSync(join(saida, 'relatorio.md'), 'utf8'), /Voz e texto/);
    console.log('PASS voz e texto, comparação e segmentos do site');
  } finally {
    if (saida) fs.rmSync(saida, { recursive: true, force: true });
    fs.rmSync(pasta, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
