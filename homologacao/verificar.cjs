#!/usr/bin/env node
'use strict';
// Verifica um arquivo de homologação médica contra o HEAD EXATO e os cenários congelados. Saída 0 = apto para o merge protegido; 1 = não apto (motivos impressos).
// O arquivo é à prova de adulteração acidental (SHA-256 de integridade) mas NÃO prova a identidade do médico: a autoria é declarada na interface.
const fs = require('fs'), crypto = require('crypto'), { execFileSync } = require('child_process'), path = require('path');
const { CENARIOS, canonical } = require('./cenarios.cjs');
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
function verificar(r, { head, requireClean = true } = {}) {
  const why = [];
  if (!r || r.schema !== 'nexa.hml.result.v1') return { apto: false, motivos: ['arquivo inválido'] };
  const { integrity_sha256, ...rest } = r;
  if (sha256(JSON.stringify(rest, Object.keys(rest).sort())) !== integrity_sha256) why.push('integridade (SHA-256) não confere: arquivo alterado');
  if (r.origin !== 'physician-ui') why.push(`origem "${r.origin}" não é homologação médica`);
  if (!String(r.medico || '').trim()) why.push('médico responsável não informado');
  if (head && r.head !== head) why.push(`HEAD diferente (homologado ${String(r.head).slice(0, 8)}, atual ${head.slice(0, 8)})`);
  if (r.scenarios_sha256 !== sha256(canonical())) why.push('os cenários mudaram depois da homologação');
  if (requireClean && r.dirty_worktree) why.push('código com alterações não registradas durante a homologação');
  if (r.concluida !== true) why.push('homologação não concluída');
  const byId = Object.fromEntries((r.resultados || []).map(x => [x.id, x]));
  for (const c of CENARIOS) { const x = byId[c.id]; if (!x || x.veredito === 'pendente') why.push(`${c.id} sem decisão`); else if (x.veredito === 'reprovado') why.push(`${c.id} REPROVADO: ${x.nota}`); }
  return { apto: why.length === 0, motivos: why };
}
module.exports = { verificar };
if (require.main === module) {
  const file = process.argv[2], head = process.argv[3] || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8' }).trim();
  const out = verificar(JSON.parse(fs.readFileSync(file, 'utf8')), { head });
  console.log(out.apto ? `APTO para merge protegido no HEAD ${head}` : 'NÃO APTO:\n - ' + out.motivos.join('\n - '));
  process.exit(out.apto ? 0 : 1);
}
