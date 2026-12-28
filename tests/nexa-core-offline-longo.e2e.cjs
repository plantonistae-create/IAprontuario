// E2E do CLI com processos falsos. Rodar fora do sandbox de desenvolvimento.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

(async () => {
  const { prepararFalsos } = await import('./helpers/core-offline.mjs');
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-longo-e2e-'));
  let saida;
  try {
    const env = prepararFalsos(pasta);
    const casos = resolve(__dirname, '../tools/core-offline/casos-longos.json');
    const p = spawnSync(process.execPath, [resolve(__dirname, '../tools/core-offline/ensaio.mjs'), casos, '--quem-falou', '--ruido=leve'], {
      encoding: 'utf8', env: { ...env, NEXA_PATHS: join(pasta, 'ausente.txt') },
    });
    saida = p.stdout.match(/^Relatório e áudio inventado em (.+)$/m)?.[1];
    assert.equal(p.status, 0, p.stderr + p.stdout);
    assert.ok(saida);
    const rel = JSON.parse(fs.readFileSync(join(saida, 'relatorio.json'), 'utf8'));
    assert.equal(rel.classe, 'desenvolvimento');
    assert.equal(rel.casos.length, 4);
    for (const c of rel.casos) {
      const dir = join(saida, c.id);
      assert.equal(c.erro, undefined);
      assert.equal(c.com_quem_falou.erro, undefined);
      assert.equal(c.ruido.nivel, 'leve');
      assert.equal(c.quem_falou.confirmado_pelo_medico, false);
      // O processo falso devolve uma fala curta fixa, independente do caso.
      assert.ok(c.transcricao_erros.length > 0);
      assert.ok(c.texto_erros.length > 0);
      assert.ok(c.com_quem_falou.texto_erros.length > 0);
      const processos = fs.readFileSync(join(dir, 'processos.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
      assert.deepEqual(processos.map(p => p.etapa), ['audio', 'transcricao', 'prontuario']);
      assert.notDeepEqual(fs.readFileSync(join(dir, 'consulta.wav')), fs.readFileSync(join(dir, 'consulta-limpa.wav')));
      assert.ok(fs.existsSync(join(dir, 'com-papeis-resposta-site.json')));
    }
    assert.match(fs.readFileSync(join(saida, 'relatorio.md'), 'utf8'), /Quem falou/);
    console.log('PASS comparação de papéis e ruído no ensaio local');
  } finally {
    if (saida) fs.rmSync(saida, { recursive: true, force: true });
    fs.rmSync(pasta, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
