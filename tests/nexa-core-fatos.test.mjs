import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { separar } from '../tools/core-offline/fatos/pedacos.mjs';
import { configurar, ensaiar, executarLocal } from '../tools/core-offline/ensaio.mjs';
import { prepararFalsosFatos, iniciarFalso, casoFatosFalso } from './helpers/core-offline.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';

test('pedaços mantêm todas as linhas e a pergunta junto da resposta', () => {
  const conversa = ['Oi.', 'Bom dia.', 'Como começou?', 'Ontem.', 'Estava em casa.', 'Certo.', 'Teve febre?', 'Não.', 'E tosse?', 'Sim.', 'Mais alguma coisa? Não.', 'Obrigado.'].join('\n');
  const partes = separar(conversa, 7);
  assert.ok(partes.length > 1);
  assert.equal(partes.join('\n'), conversa);
  assert.ok(partes.some(p => p.includes('Teve febre?\nNão.')));
  assert.ok(partes.every((p, i) => i === partes.length-1 || !p.endsWith('?')));
  assert.equal(separar(Array(25).fill('Uma fala completa.').join('\n')).length, 3);
  assert.deepEqual(separar(''), []);
});

test('ensaio com falsos: inteiro e vários pedaços no mesmo processo, provas e placar', t => {
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-fatos-teste-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const cfg = configurar(prepararFalsosFatos(pasta));
  const rel = ensaiar({ casos: [casoFatosFalso], pasta, cfg, fatos: true, executar: p => executarLocal(p, iniciarFalso) });
  const c = rel.casos[0];
  assert.equal(c.erro, undefined, JSON.stringify(c.erro));
  assert.equal(c.por_fatos.erro, undefined, JSON.stringify(c.por_fatos.erro));
  assert.ok(c.texto_erros.length > 0);
  assert.deepEqual(c.por_fatos.texto_erros, []);
  assert.ok(c.por_fatos.contagem.pedacos > 1);
  const dir = join(pasta, c.id);
  const log = fs.readFileSync(join(dir, 'processos.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(log.map(p => p.etapa), ['audio', 'transcricao', 'prontuario']);
  assert.equal(validateFactsOfflineAudit(JSON.parse(fs.readFileSync(join(dir, 'fatos-audit.json')))).ok, true);
  assert.match(fs.readFileSync(join(pasta, 'relatorio.md'), 'utf8'), /Prontuário por fatos com prova/);
});
