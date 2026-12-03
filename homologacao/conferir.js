/* Conferência INFORMATIVA dos cenários de homologação (não substitui a decisão do médico). Funciona no navegador (global NexaHml) e no Node (module.exports). */
(function (root) {
  'use strict';
  const has = (arr, f) => (arr || []).some(f);
  function conferir(auto, a, extra = {}) {
    const facts = a.facts || {}, items = a.items || [], out = [];
    for (const c of auto || []) {
      let ok, desc;
      if (c.fato) { ok = facts[c.fato]?.state === c.estado; desc = `${c.fato} = ${c.estado}`; }
      else if (c.fatoNao) {
        const f = facts[c.fatoNao];
        ok = c.temporalAtual ? !(f?.state === c.estado && !['prior', 'resolved'].includes(f?.temporal)) : f?.state !== c.estado;
        desc = `${c.fatoNao} ≠ ${c.estado}${c.temporalAtual ? ' (como achado atual)' : ''}`;
      }
      else if (c.naoPergunta) { ok = !has(items, i => i.concept === c.naoPergunta || i.id === c.naoPergunta); desc = `não pergunta ${c.naoPergunta}`; }
      else if (c.pergunta) { ok = has(items, i => i.concept === c.pergunta || i.id === c.pergunta); desc = `pergunta ${c.pergunta} pendente`; }
      else if (c.alerta) { ok = (a.alerts || []).length > 0 || has(items, i => i.priority === 'critical'); desc = 'alerta/prioridade crítica'; }
      else if (c.contradicao) { ok = has(items, i => i.id === 'conflict:' + c.contradicao); desc = `contradição ${c.contradicao}`; }
      else if (c.atribuicao) { ok = facts[c.atribuicao]?.currentEvidence?.attribution?.source === c.fonte; desc = `${c.atribuicao}: origem ${c.fonte}`; }
      else if (c.ledgerVazio) { ok = Object.keys(extra.ledger || {}).length === 0; desc = 'nenhuma resposta herdada'; }
      else continue;
      out.push({ ok, desc });
    }
    return out;
  }
  const api = { conferir };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NexaHml = api;
})(typeof window !== 'undefined' ? window : globalThis);
