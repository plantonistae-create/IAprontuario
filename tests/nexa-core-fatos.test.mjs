import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { separar, montarPares, numerar } from '../tools/core-offline/fatos/pedacos.mjs';
import { configurar, ensaiar, executarLocal } from '../tools/core-offline/ensaio.mjs';
import { prepararFalsosFatos, iniciarFalso, casoFatosFalso } from './helpers/core-offline.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';

test('seis pares por bloco; falas médicas e respostas curtas ficam juntas', () => {
  const conversa = ['O que sente?', 'Dor.', 'Desde quando?', 'Ontem.', 'Teve febre?', 'Não.', 'Tosse?', 'Sim.', 'Tem alergia?', 'Não.', 'Idade?', '45.', 'Vou escutar o pulmão.', 'Pode.'].join('\n');
  const partes = separar(conversa);
  assert.deepEqual(partes.map(p => p.length), [6,1]);
  assert.equal(partes.flat().flatMap(p => [p.p,p.r]).join('\n'), conversa);
  assert.equal(numerar(partes[1]), '1 P: Vou escutar o pulmão. R: Pode.');
  assert.deepEqual(separar(''), []);
  assert.deepEqual(montarPares('Teve tosse? Não.'), [{p:'Teve tosse?',r:'Não.',papel:''}]);
});

test('papéis prevalecem sobre pontuação e fala médica sem pergunta abre outro par', () => {
  const conversa = 'MÉDICO: O que sente\nMÃE: Ele está com dor.\nMÉDICO: Vou examinar.\nMÃE: Pode.\nPACIENTE: Dói aqui?';
  const pares = montarPares(conversa);
  assert.deepEqual(pares, [
    {p:'O que sente',r:'Ele está com dor.',papel:'mae'},
    {p:'Vou examinar.',r:'Pode.',papel:'mae'},
    {p:'',r:'Dói aqui?',papel:'paciente'},
  ]);
  assert.match(numerar(pares), /R: mae: Ele está/);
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

test('ensaio só por fatos: pedidos, saídas e relatório sem documentação inteira', t => {
  const pasta = fs.mkdtempSync(join(tmpdir(), 'nexa-so-fatos-teste-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const cfg = configurar(prepararFalsosFatos(pasta));
  const rel = ensaiar({ casos:[casoFatosFalso], pasta, cfg, soFatos:true, executar:p => executarLocal(p,iniciarFalso) });
  const c = rel.casos[0], dir = join(pasta,c.id);
  assert.equal(rel.so_fatos,true);
  assert.equal(c.erro,undefined,JSON.stringify(c.erro));
  assert.equal(c.por_fatos.erro,undefined,JSON.stringify(c.por_fatos.erro));
  assert.deepEqual(c.por_fatos.texto_erros,[]);
  assert.equal(c.core_text_ajustado,undefined);
  assert.equal(c.resposta_site,undefined);
  const [prefixo,...pedidos] = fs.readFileSync(join(dir,'pedidos.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(prefixo.prefixo,'');
  assert.deepEqual(pedidos.map(p => p.id),[c.id+'#0',c.id+'#1']);
  assert.deepEqual(fs.readFileSync(join(dir,'gerado.jsonl'),'utf8').trim().split('\n').map(l => JSON.parse(l).id),pedidos.map(p => p.id));
  assert.equal(fs.existsSync(join(dir,'cru.json')),false);
  assert.equal(validateFactsOfflineAudit(JSON.parse(fs.readFileSync(join(dir,'fatos-audit.json')))).ok,true);
  assert.match(fs.readFileSync(join(pasta,'relatorio.md'),'utf8'),/Somente os pedaços de fatos/);
});
