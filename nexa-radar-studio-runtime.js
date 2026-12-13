/* NEXA Radar Studio Runtime 1.1 — contrato único entre catálogo clínico (seed), Radar Studio (configuração versionada) e motor operacional.
 *
 * Contrato:   seed (congelado, com digest)  +  configuração ATIVA do médico  --compile-->  "runtime-config" (dados puros, sem código)
 *             runtime-config + resultado do motor (E.analyze)                 --apply-->    resultado ajustado (mesma forma do motor)
 *
 * Garantias (todas testadas em tests/nexa-radar-studio-runtime.test.mjs):
 *  - REVERSÍVEL/ISOLADO: sem configuração ativa, sem chave "aplicar ao Radar operacional" ligada, com seed divergente, com configuração
 *    adulterada ou diante de qualquer exceção, o resultado é EXATAMENTE o do motor existente (fallback). O motor não é substituído.
 *  - Regras bloqueadas (blocked_pending_validation) NUNCA são habilitadas por esta camada: overrides sobre elas são descartados.
 *  - Gravidade sempre antes da ordem personalizada; no máximo 3 perguntas prioritárias; alertas não são limitados por esse teto.
 *  - Consultivo: nunca grava no prontuário, nunca responde por pergunta, nunca converte NSA/Não sabe em negativa.
 *  - Versão fixada por consulta (begin/end): publicar ou reverter durante o atendimento só vale para a próxima consulta.
 */
(function (root, factory) { var api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.NexaRadarStudioRuntime = api; })(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  var CONTRACT = 'nexa.radar.runtime-config/1', VERSION = 'nexa-radar-studio-runtime-1.1.0';
  // pathway operacional -> trilhas do catálogo. Trilhas sem pathway operacional (dor abdominal, urinário, síndrome febril) NÃO são ligadas ao motor.
  var PATH_FAMILY = { 'pw.cefaleia': ['cefaleia'], 'pw.lombalgia': ['lombalgia'], 'pw.artralgia': ['artralgia'], 'pw.entorse': ['entorse'], 'pw.contusao': ['contusao'], 'pw.trauma-extremidades': ['trauma_extremidades'], 'pw.respiratorio': ['dispneia', 'ivas'], 'pw.gastrointestinal': ['diarreia'] };
  // conceito do catálogo -> conceito do motor, SOMENTE onde a equivalência é inequívoca (nomenclatura). Os demais conceitos do catálogo sem par no motor ficam fora (relatório de cobertura).
  var ALIAS = { headTrauma: 'trauma', patternChange: 'headachePattern', confusion: 'consciousness' };
  var UNWIRED = [];
  // Trilhas ativadas por contexto sintomático do motor (sem pathway pw.*): equivalência declarada, não inferida.
  // abdomen -> dor_abdominal; urinary -> urinario (colic NÃO é mapeado: cólica renal não é a trilha de cistite não complicada);
  // fever -> sindrome_febril (contexto 'fever' do próprio motor). Conceitos da trilha sem equivalente no motor (ex.: giVomiting x vomiting) NÃO são mapeados.
  var PACK_FAMILY = { abdomen: ['dor_abdominal'], urinary: ['urinario'], fever: ['sindrome_febril'] };
  var TIER_PRIORITY = { severity: 'critical', severity_conditional: 'critical', essential: 'high', complementary: 'moderate' };
  var LEVEL_PRIORITY = { prioritario: 'critical', atencao: 'high', informativo: 'moderate' };
  var RANK = { critical: 0, high: 1, moderate: 2, low: 3 };
  var VITAL_FACT = { spo2: 'spo2', fr: 'rr', fc: 'hr', pas: 'bp', temp: 'temperature' };
  var clone = function (v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); };

  function getCore() { var c = (root && root.NexaRadarStudio) || null; if (!c && typeof require === 'function') { try { c = require('./nexa-radar-studio-core.js'); } catch (e) { c = null; } } return c; }

  // ---------------------------------------------------------------- compile
  /** Converte a configuração ativa (efetiva) em runtime-config. Retorna {ok, config|reason}. */
  function compile(seed, cfg, core) {
    core = core || getCore();
    if (!core) return { ok: false, reason: 'CORE_UNAVAILABLE' };
    if (!seed || !cfg) return { ok: false, reason: 'NO_CONFIG' };
    if (cfg.state !== 'active') return { ok: false, reason: 'NOT_ACTIVE' };
    if ((cfg.base_seed || null) !== (seed.digest || null)) return { ok: false, reason: 'SEED_DIGEST_MISMATCH' };
    var v = core.validateConfig(seed, cfg); if (!v.ok) return { ok: false, reason: 'INVALID_CONFIG', errors: v.errors };
    var last = (cfg.approvals || [])[(cfg.approvals || []).length - 1];
    if (!last) return { ok: false, reason: 'NOT_APPROVED' };
    var tests = core.autoTests(seed, cfg); if (!tests.ok || last.config_digest !== tests.config_digest) return { ok: false, reason: 'DIGEST_MISMATCH' };
    var eff = core.effective(seed, cfg), fams = {}, alerts = [], blocked = 0;
    Object.keys(eff.families).forEach(function (fid) {
      if (UNWIRED.indexOf(fid) >= 0) return;
      var F = eff.families[fid], qs = {}, anyOrder = false;
      F.questions.forEach(function (q) {
        if (q.readiness && q.readiness.status === 'blocked_pending_validation') { blocked++; return; } // nunca habilita bloqueadas
        if (q.customized) { if (q.order !== undefined) anyOrder = true; }
        qs[ALIAS[q.concept || q.id] || q.concept || q.id] = { id: q.id, enabled: q.enabled !== false, order: q.order, priority_eligible: q.priority_eligible !== false, tier: q.tier, base_tier: q.base_tier || q.tier, text: q.text, base_text: seed.families[fid].questions.filter(function (b) { return b.id === q.id; }).map(function (b) { return b.text; })[0] || null, show_if: q.show_if || null, omit_if: q.omit_if || null, customized: !!q.customized, origin: q.origin || 'factory_research', essential: q.essential === true };
      });
      fams[fid] = { priority: F.settings.priority || 0, enabled: F.settings.enabled, entry_if: F.settings.entry_if, exit_if: F.settings.exit_if, reactivate_if: F.settings.reactivate_if, population_if: F.settings.population_if, order_customized: Object.keys(qs).some(function (k) { return qs[k].customized && cfg.q && cfg.q[fid + ':' + qs[k].id] && cfg.q[fid + ':' + qs[k].id].order != null; }), questions: qs, cut: F.cut };
      F.alerts.forEach(function (a) {
        if (a.readiness && a.readiness.status === 'blocked_pending_validation') { blocked++; return; }
        if (!a.customized && a.enabled !== false) return; // sem mudança => motor decide
        alerts.push({ id: a.id, family: fid, concept: ALIAS[a.concept] || a.concept || null, enabled: a.enabled !== false, level: a.level || null, title: a.title, message: a.message || null, justification: a.justification || null, activate_if: a.activate_if || null, deactivate_if: a.deactivate_if || null, reactivate_if: a.reactivate_if || null, origin: a.origin || 'factory_research' });
      });
    });
    var differentials = {}; Object.keys(eff.families).forEach(function (fid) { var d = (cfg.differentials || {})[fid]; if (d) differentials[fid] = clone(d); });
    return { ok: true, config: { contract: CONTRACT, source: { version: cfg.version, config_digest: last.config_digest, seed_digest: seed.digest, owner_bound: true }, max_priority: Math.min(3, eff.max_priority || 3), families: fams, alerts: alerts, transitions: eff.transitions, differentials: differentials, blocked_ignored: blocked, unwired: UNWIRED.slice() } };
  }

  // ---------------------------------------------------------------- avaliação de condições a partir dos fatos do motor
  function ctxFromState(state) {
    var facts = state.facts || {}, findings = {}, vitals = {};
    Object.keys(facts).forEach(function (id) { var f = facts[id]; if (!f) return; var cur = f.state === 'known_present' && ['prior', 'resolved'].indexOf(f.temporal) < 0;
      findings[id] = f.conflict ? 'contradictory' : cur ? 'confirmed' : f.state === 'known_absent' ? 'denied' : 'unasked'; });
    Object.keys(VITAL_FACT).forEach(function (k) { var f = facts[VITAL_FACT[k]]; var v = f && f.currentEvidence && f.currentEvidence.value; if (typeof v === 'number') vitals[k] = v; });
    Object.keys(ALIAS).forEach(function (sc) { if (findings[ALIAS[sc]] !== undefined) findings[sc] = findings[ALIAS[sc]]; });
    var d = state.demographics || {}; var preg = facts.pregnancy ? (findings.pregnancy === 'confirmed' ? true : findings.pregnancy === 'denied' ? false : undefined) : undefined;
    return { age: typeof d.age === 'number' ? d.age : undefined, sex: d.sex === 'feminino' ? 'F' : d.sex === 'masculino' ? 'M' : undefined, pregnant: preg, vitals: vitals, duration_days: undefined, region: undefined, history: {}, findings: findings };
  }

  // ---------------------------------------------------------------- aplicação
  /** state = retorno de E.analyze. Retorna um novo estado (o original não é mutado). */
  function apply(state, rc, core) {
    core = core || getCore();
    var out = clone(state), rep = { contract: CONTRACT, version: rc.source.version, config_digest: rc.source.config_digest, removed: [], reordered: [], reworded: [], retiered: [], alerts_changed: [], alerts_added: [], families: [], forced: [], track_suppressed: [], blocked_ignored: rc.blocked_ignored, unwired: rc.unwired };
    var ctx = ctxFromState(state), act = [], ev = function (n) { return n ? core.evalCondition(n, ctx) : null; };
    (state.pathways || []).forEach(function (w) { (PATH_FAMILY[w.id] || []).forEach(function (fid) { if (rc.families[fid] && act.indexOf(fid) < 0) act.push(fid); }); });
    // trilhas por contexto do motor entram DEPOIS das de pathway: se um conceito pertence às duas, vale a trilha do pathway (mais específica)
    (state.activePacks || []).forEach(function (pk) { (PACK_FAMILY[pk] || []).forEach(function (fid) { if (rc.families[fid] && act.indexOf(fid) < 0) act.push(fid); }); });
    var anySev = function (fid) { var F = rc.families[fid]; return Object.keys(F.questions).some(function (c) { var q = F.questions[c]; return (q.tier === 'severity') && ctx.findings[c] === 'confirmed'; }); };
    var suppressed = {}, byConcept = {};
    act.forEach(function (fid) { var F = rc.families[fid]; var off = F.enabled === false; var exit = F.exit_if && ev(F.exit_if) === true, re = F.reactivate_if && ev(F.reactivate_if) === true;
      if (exit && !re && !anySev(fid)) off = true; if (exit && !re && anySev(fid)) rep.track_suppressed.push({ family: fid, blocked: 'saída bloqueada: sinal de gravidade confirmado' });
      if (off) { suppressed[fid] = true; rep.track_suppressed.push({ family: fid, reason: F.enabled === false ? 'trilha desativada pelo médico' : 'condição de saída' }); }
      rep.families.push(fid);
      Object.keys(F.questions).forEach(function (c) { if (!byConcept[c]) byConcept[c] = { fid: fid, q: F.questions[c] }; }); });
    var items = (out.items || []).map(function (it, i) { return { it: it, i: i }; });
    var keep = [];
    items.forEach(function (x) { var m = byConcept[x.it.concept]; if (!m) { keep.push(x); return; } var q = m.q, F = rc.families[m.fid];
      var sev = x.it.priority === 'critical' || q.tier === 'severity';
      var why = null;
      if (q.enabled === false) why = 'pergunta desativada pelo médico (versão ' + rc.source.version + ')';
      else if (suppressed[m.fid] && !sev) why = 'trilha desativada/encerrada pelo médico';
      else if (q.omit_if && ev(q.omit_if) === true) why = 'condição de omissão';
      else if (q.show_if && ev(q.show_if) === false) why = 'condição de apresentação não satisfeita';
      if (why) { rep.removed.push({ concept: x.it.concept, id: x.it.id, reason: why }); return; }
      if (q.customized && q.text && q.base_text && q.text !== q.base_text) { x.it.baseQuestion = x.it.question; x.it.question = q.text; x.it.studio_reworded = true; rep.reworded.push(x.it.concept); }
      if (q.customized && q.tier !== q.base_tier && TIER_PRIORITY[q.tier]) { rep.retiered.push({ concept: x.it.concept, from: x.it.priority, to: TIER_PRIORITY[q.tier] }); x.it.studio_basePriority = x.it.priority; x.it.priority = TIER_PRIORITY[q.tier]; }
      x.m = m; x.sev = x.it.priority === 'critical' || q.tier === 'severity'; keep.push(x); });
    keep.forEach(function (x) { if (!x.m) { x.sev = x.it.priority === 'critical'; return; } });
    // ordenação: gravidade antes; depois prioridade da trilha; depois ordem do médico (se customizada) ou a ordem original do motor
    var orderedBy = function (x) { var m = x.m; return m && rc.families[m.fid].order_customized ? m.q.order : null; };
    var base = keep.slice().sort(function (a, b) { return RANK[a.it.priority] - RANK[b.it.priority] || a.i - b.i; });
    var sorted = keep.slice().sort(function (a, b) {
      if (a.sev !== b.sev) return a.sev ? -1 : 1;
      var pa = a.m ? rc.families[a.m.fid].priority : 0, pb = b.m ? rc.families[b.m.fid].priority : 0; if (pa !== pb) return pb - pa;
      var oa = orderedBy(a), ob = orderedBy(b);
      if (oa != null && ob != null && a.m.fid === b.m.fid) return oa - ob;
      if (a.it.priority !== b.it.priority) return RANK[a.it.priority] - RANK[b.it.priority];
      return a.i - b.i; });
    // elegibilidade às 3 prioritárias: itens não elegíveis (e não graves) vão depois dos elegíveis; nunca saem da lista
    var elig = sorted.filter(function (x) { return x.sev || !x.m || x.m.q.priority_eligible; }), inel = sorted.filter(function (x) { return !(x.sev || !x.m || x.m.q.priority_eligible); });
    var final = elig.concat(inel);
    var before = base.map(function (x) { return x.it.concept; }).join(','), after = final.map(function (x) { return x.it.concept; }).join(',');
    if (before !== after) rep.reordered = final.map(function (x) { return x.it.concept; });
    inel.forEach(function (x) { x.it.studio_priority_eligible = false; });
    out.items = final.map(function (x) { return x.it; });
    out.questions = out.items.map(function (i) { return i.question; }); out.missing = out.questions.slice();
    out.confirm = out.items.filter(function (i) { return i.status === 'confirm'; });
    out.criticalCount = out.items.filter(function (i) { return i.priority === 'critical'; }).length;
    out.priorityQuestions = out.items.slice(0, rc.max_priority).map(function (i) { return i.id; });
    // alertas: sinais de alarme do motor + regras do médico; nunca limitados pelo teto de 3
    var removeConcept = {}, levelBy = {};
    rc.alerts.forEach(function (a) { if (!a.concept) return; if (a.enabled === false) removeConcept[a.concept] = a; else if (a.level) levelBy[a.concept] = a; });
    out.alerts = (out.alerts || []).filter(function (al) { var r = removeConcept[al.concept]; if (r && act.indexOf(r.family) >= 0) { rep.alerts_changed.push({ concept: al.concept, change: 'desativado pelo médico' }); return false; } return true; })
      .map(function (al) { var l = levelBy[al.concept]; if (l && act.indexOf(l.family) >= 0 && LEVEL_PRIORITY[l.level] && LEVEL_PRIORITY[l.level] !== al.priority) { rep.alerts_changed.push({ concept: al.concept, change: al.priority + ' → ' + LEVEL_PRIORITY[l.level] }); return Object.assign({}, al, { priority: LEVEL_PRIORITY[l.level], studio_basePriority: al.priority }); } return al; });
    rc.alerts.forEach(function (a) { if (a.origin !== 'physician' || a.enabled === false || act.indexOf(a.family) < 0) return;
      var on = a.activate_if ? ev(a.activate_if) === true : false; if (!on) return;
      if (a.deactivate_if && ev(a.deactivate_if) === true && !(a.reactivate_if && ev(a.reactivate_if) === true)) return;
      out.alerts.push({ id: 'studio:' + a.id, concept: a.concept || null, priority: LEVEL_PRIORITY[a.level] || 'high', question: a.title + (a.message ? ' — ' + a.message : ''), evidence: [], reason: a.justification || 'Regra personalizada do médico (Radar Studio).', related: [], relatedConcepts: [], kind: 'studio_rule', origin: 'studio' }); rep.alerts_added.push(a.id); });
    out.dispositionCaution = out.criticalCount > 0 || out.alerts.length > 0 || (out.unresolvedSafety || []).length > 0;
    // transições (achado CONFIRMADO) e gatilhos de entrada -> trilhas a forçar na 2ª passagem do motor
    var force = [], fired = [];
    var wantFam = function (fid, why) { if (!rc.families[fid] || act.indexOf(fid) >= 0 || rc.families[fid].enabled === false) return; fired.push({ family: fid, why: why }); };
    (rc.transitions || []).forEach(function (t) { if (ctx.findings[t.when_finding] === 'confirmed') wantFam(t.to_family, 'transição: ' + (t.label || t.when_finding)); });
    Object.keys(rc.families).forEach(function (fid) { var F = rc.families[fid]; if (F.entry_if && ev(F.entry_if) === true) wantFam(fid, 'gatilho de entrada do médico'); });
    fired.forEach(function (f) { var F = rc.families[f.family]; Object.keys(F.questions).forEach(function (c) { var q = F.questions[c]; if (q.enabled === false || (q.tier !== 'severity' && q.tier !== 'essential')) return; if ((ctx.findings[c] || 'unasked') !== 'unasked') return; force.push({ concept: c, priority: TIER_PRIORITY[q.tier] || 'high', reason: f.why }); }); });
    rep.forced = fired; out.studio = rep; out.studio_force = force;
    return out;
  }

  // ---------------------------------------------------------------- análise com o motor (2 passagens quando há gatilho)
  function analyzeWith(E, rc, context, ledger, aiItems, obs, opts, core, diffs) {
    var s1 = E.analyze(context, ledger, aiItems, obs, opts || {});
    if (!rc) return s1;
    try {
      var r = apply(s1, rc, core);
      if (r.studio_force && r.studio_force.length) {
        var s2 = E.analyze(context, ledger, aiItems, obs, Object.assign({}, opts || {}, { studio: { force: r.studio_force } }));
        r = apply(s2, rc, core); r.studio.forced = r.studio.forced.length ? r.studio.forced : [];
      }
      delete r.studio_force;
      // diferenciais CONSULTIVOS (com fonte lida) das trilhas ativas; nunca viram diagnóstico nem entram no prontuário
      if (diffs && diffs.families) { var out = []; (r.studio.families || []).forEach(function (fid) { (diffs.families[fid] || []).forEach(function (d) { out.push({ family: fid, hypothesis: d.hypothesis, favors: d.favors, disfavors: d.disfavors, limit: d.limit, sources: (d.support || []).map(function (x) { return x.source; }), consultive_only: true }); }); }); r.studioDifferentials = out; }
      return r;
    } catch (e) { s1.studio = { contract: CONTRACT, status: 'fallback', error: String(e && e.message || e).slice(0, 120) }; return s1; }
  }

  // ---------------------------------------------------------------- runtime (carrega a versão ativa do Studio; fixa por consulta)
  function createRuntime(o) {
    var seed = o.seed, core = o.core || getCore(), pins = {}, status = { enabled: false, reason: 'INIT' };
    function load(owner) {
      if (!seed || !core || !owner) return { rc: null, reason: 'NOT_READY' };
      var store; try { store = core.createStore({ seed: seed, owner: owner, isAdmin: false, storage: o.storage }); } catch (e) { return { rc: null, reason: 'STORE_ERROR' }; }
      if (!store.runtimeEnabled || store.runtimeEnabled() !== true) return { rc: null, reason: 'RUNTIME_SWITCH_OFF' };
      var cfg = store.active(); if (!cfg) return { rc: null, reason: 'NO_ACTIVE_VERSION' };
      var c = compile(seed, cfg, core); return c.ok ? { rc: c.config, reason: 'APPLIED' } : { rc: null, reason: c.reason };
    }
    return {
      CONTRACT: CONTRACT,
      /** Fixa a versão no início da consulta. Mudanças posteriores só valem para a próxima. */
      begin: function (encounter, owner) { var l = load(owner); pins[encounter] = { rc: l.rc, reason: l.reason, owner: owner }; status = { enabled: !!l.rc, reason: l.reason, version: l.rc ? l.rc.source.version : null, encounter: encounter }; return status; },
      end: function (encounter) { delete pins[encounter]; },
      pinned: function (encounter) { var p = pins[encounter]; return p ? { version: p.rc ? p.rc.source.version : null, reason: p.reason } : null; },
      analyze: function (E, encounter, owner, context, ledger, aiItems, obs, opts) { if (!pins[encounter]) this.begin(encounter, owner); return analyzeWith(E, pins[encounter].rc, context, ledger, aiItems, obs, opts, core, o.differentials || null); },
      status: function () { return clone(status); }
    };
  }

  return { CONTRACT: CONTRACT, VERSION: VERSION, PATH_FAMILY: PATH_FAMILY, ALIAS: ALIAS, PACK_FAMILY: PACK_FAMILY, UNWIRED: UNWIRED, compile: compile, apply: apply, analyzeWith: analyzeWith, createRuntime: createRuntime, ctxFromState: ctxFromState };
});
