/* NEXA Radar Studio — núcleo puro (sem DOM, sem rede). Roda no navegador (window.NexaRadarStudio) e no Node (require).
 * O Studio edita CONFIGURAÇÕES (camadas sobre o catálogo congelado da Factory); nunca executa código digitado, nunca toca no Gate C,
 * nunca ativa regra bloqueada e nunca grava no prontuário. O Radar continua consultivo. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.NexaRadarStudio = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SCHEMA = 'nexa-radar-studio-config-1', VERSION = 'nexa-radar-studio-1.0.0', MAX_PRIORITY = 3;
  var STATES = ['draft', 'review', 'approved', 'active', 'archived', 'blocked'];
  var NEXT = { draft: ['review', 'archived'], review: ['draft', 'approved', 'archived'], approved: ['active', 'draft', 'archived'], active: ['archived'], archived: [], blocked: ['draft'] };
  var FINDING_STATES = ['confirmed', 'suspected', 'denied', 'contradictory', 'unasked', 'known'];
  var RESPONSES = { sim: 'confirmed', nao: 'denied', nsa: 'not_applicable', ns: 'unknown' };
  var CMP = { lt: function (a, b) { return a < b; }, lte: function (a, b) { return a <= b; }, gt: function (a, b) { return a > b; }, gte: function (a, b) { return a >= b; }, eq: function (a, b) { return a === b; } };
  var VITALS = ['spo2', 'fr', 'fc', 'pas', 'pad', 'temp', 'glicemia', 'gcs'];
  var SEX = ['M', 'F'];
  var LEVELS = ['informativo', 'atencao', 'prioritario'];
  var FORBIDDEN_KEYS = /gate|gatec|real_export|training|flag|eval|function|script|__proto__|constructor|prototype/i;

  // ------------------------------------------------------------ hash (SHA-256 síncrono, para cadeia de auditoria e digests)
  function sha256(str) {
    var K = [], H = [], i, j; var isP = function (n) { for (var k = 2; k * k <= n; k++) if (n % k === 0) return false; return true; };
    var frac = function (x) { return ((x - Math.floor(x)) * 4294967296) | 0; };
    for (i = 2, j = 0; j < 64; i++) if (isP(i)) { if (j < 8) H[j] = frac(Math.pow(i, 0.5)); K[j++] = frac(Math.pow(i, 1 / 3)); }
    var bytes = unescape(encodeURIComponent(str)), len = bytes.length, w = [];
    for (i = 0; i < len; i++) w[i >> 2] |= bytes.charCodeAt(i) << (24 - (i % 4) * 8);
    w[len >> 2] |= 0x80 << (24 - (len % 4) * 8); w[(((len + 8) >> 6) << 4) + 15] = len * 8;
    var rr = function (v, n) { return (v >>> n) | (v << (32 - n)); };
    for (var o = 0; o < w.length; o += 16) {
      var s = w.slice(o, o + 16), a = H.slice(0), t;
      for (i = 16; i < 64; i++) { var x = s[i - 15], y = s[i - 2]; s[i] = (s[i - 16] + (rr(x, 7) ^ rr(x, 18) ^ (x >>> 3)) + s[i - 7] + (rr(y, 17) ^ rr(y, 19) ^ (y >>> 10))) | 0; }
      for (i = 0; i < 64; i++) { var e = a[4], ch = (e & a[5]) ^ (~e & a[6]), t1 = (a[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ch + K[i] + (s[i] || 0)) | 0, mj = (a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]), t2 = ((rr(a[0], 2) ^ rr(a[0], 13) ^ rr(a[0], 22)) + mj) | 0; a = [(t1 + t2) | 0, a[0], a[1], a[2], (a[3] + t1) | 0, a[4], a[5], a[6]]; }
      for (i = 0; i < 8; i++) H[i] = (H[i] + a[i]) | 0;
    }
    return H.map(function (h) { return ('00000000' + (h >>> 0).toString(16)).slice(-8); }).join('');
  }
  function canon(v) { if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']'; if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}'; return JSON.stringify(v === undefined ? null : v); }
  function digest(v) { return sha256(canon(v)); }
  function clone(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }

  // ------------------------------------------------------------ DSL de condições (operadores controlados; nunca eval)
  // nó := {all:[nó]} | {any:[nó]} | {not:nó} | {finding:id,state:S} | {age:{op,value}} | {sex:'M'|'F'} | {pregnant:bool}
  //     | {vital:{name,op,value}} | {duration_days:{op,value}} | {region:texto} | {history:id}
  function validateCondition(node, path, acc) {
    acc = acc || { errors: [], nodes: 0 }; path = path || '$';
    var err = function (m) { acc.errors.push(path + ': ' + m); return acc; };
    if (++acc.nodes > 40) return err('condição grande demais (máx. 40 nós)');
    if (path.split('.').length > 7) return err('aninhamento acima de 6 níveis');
    if (!node || typeof node !== 'object' || Array.isArray(node)) return err('nó inválido');
    var keys = Object.keys(node); if (keys.length !== 1) return err('cada nó tem exatamente um operador');
    var k = keys[0], v = node[k];
    if (FORBIDDEN_KEYS.test(k)) return err('operador não permitido');
    if (k === 'all' || k === 'any') { if (!Array.isArray(v) || !v.length || v.length > 12) return err(k + ' exige lista de 1 a 12 nós'); v.forEach(function (c, i) { validateCondition(c, path + '.' + k + '[' + i + ']', acc); }); }
    else if (k === 'not') validateCondition(v, path + '.not', acc);
    else if (k === 'finding_is') { if (!v || !/^[a-zA-Z0-9_]{1,40}$/.test(v.id || '') || FINDING_STATES.indexOf(v.state) < 0) err('finding_is exige id e estado ' + FINDING_STATES.join('/')); }
    else if (k === 'age' || k === 'duration_days') { if (!v || !CMP[v.op] || typeof v.value !== 'number' || !isFinite(v.value)) err(k + ' exige op (lt,lte,gt,gte,eq) e valor numérico'); }
    else if (k === 'vital') { if (!v || VITALS.indexOf(v.name) < 0 || !CMP[v.op] || typeof v.value !== 'number' || !isFinite(v.value)) err('vital exige nome (' + VITALS.join(',') + '), op e valor numérico'); }
    else if (k === 'sex') { if (SEX.indexOf(v) < 0) err('sex deve ser M ou F'); }
    else if (k === 'pregnant') { if (typeof v !== 'boolean') err('pregnant deve ser booleano'); }
    else if (k === 'region') { if (typeof v !== 'string' || !/^[a-zà-ú ]{2,30}$/i.test(v)) err('region exige texto curto'); }
    else if (k === 'history') { if (typeof v !== 'string' || !/^[a-zA-Z0-9_]{1,40}$/.test(v)) err('history exige identificador'); }
    else err('operador desconhecido "' + k + '"');
    return acc;
  }
  var okCondition = function (n) { return validateCondition(n).errors.length === 0; };
  // três valores: true | false | null (dado ausente). Ausência de dado nunca vira "sem risco".
  function evalCondition(node, ctx) {
    var k = Object.keys(node)[0], v = node[k], i, r, seenNull;
    if (k === 'all') { seenNull = false; for (i = 0; i < v.length; i++) { r = evalCondition(v[i], ctx); if (r === false) return false; if (r === null) seenNull = true; } return seenNull ? null : true; }
    if (k === 'any') { seenNull = false; for (i = 0; i < v.length; i++) { r = evalCondition(v[i], ctx); if (r === true) return true; if (r === null) seenNull = true; } return seenNull ? null : false; }
    if (k === 'not') { r = evalCondition(v, ctx); return r === null ? null : !r; }
    if (k === 'finding_is') { var st = (ctx.findings || {})[v.id] || 'unasked'; if (v.state === 'known') return st !== 'unasked'; return st === v.state; }
    var num = function (x) { return typeof x === 'number' && isFinite(x) ? x : null };
    if (k === 'age') { var a = num(ctx.age); return a === null ? null : CMP[v.op](a, v.value); }
    if (k === 'duration_days') { var d = num(ctx.duration_days); return d === null ? null : CMP[v.op](d, v.value); }
    if (k === 'vital') { var x = num((ctx.vitals || {})[v.name]); return x === null ? null : CMP[v.op](x, v.value); }
    if (k === 'sex') return !ctx.sex ? null : ctx.sex === v;
    if (k === 'pregnant') return typeof ctx.pregnant !== 'boolean' ? null : ctx.pregnant === v;
    if (k === 'region') return !ctx.region ? null : String(ctx.region).toLowerCase().indexOf(v.toLowerCase()) >= 0;
    if (k === 'history') { var h = (ctx.history || {})[v]; return h === undefined ? null : !!h; }
    return null;
  }
  function describeCondition(n) {
    var k = Object.keys(n)[0], v = n[k], OP = { lt: '<', lte: '≤', gt: '>', gte: '≥', eq: '=' }, ST = { confirmed: 'confirmado', suspected: 'suspeito', denied: 'negado', contradictory: 'contraditório', unasked: 'não investigado', known: 'investigado' };
    if (k === 'all') return '(' + v.map(describeCondition).join(' E ') + ')'; if (k === 'any') return '(' + v.map(describeCondition).join(' OU ') + ')'; if (k === 'not') return 'NÃO ' + describeCondition(v);
    if (k === 'finding_is') return 'achado “' + v.id + '” ' + ST[v.state]; if (k === 'age') return 'idade ' + OP[v.op] + ' ' + v.value + ' anos'; if (k === 'duration_days') return 'duração ' + OP[v.op] + ' ' + v.value + ' dias';
    if (k === 'vital') return v.name.toUpperCase() + ' ' + OP[v.op] + ' ' + v.value; if (k === 'sex') return 'sexo ' + v; if (k === 'pregnant') return v ? 'gestante' : 'não gestante'; if (k === 'region') return 'região contém “' + v + '”'; if (k === 'history') return 'antecedente “' + v + '”'; return '?';
  }

  // ------------------------------------------------------------ modelo de configuração (camada de personalização sobre o seed)
  function emptyConfig(seed, owner) { return { schema: SCHEMA, base_seed: seed.digest || digest(seed.families), owner: owner || null, version: 0, state: 'draft', parent: null,
    q: {}, custom_questions: [], custom_alerts: [], alert: {}, family: {}, custom_transitions: [], changes: [], approvals: [], tests: null, high_risk_validation: null, notes: '' }; }
  var Q_FIELDS = { text: 1, justification: 1, enabled: 1, tier: 1, order: 1, priority_eligible: 1, show_if: 1, omit_if: 1, branches: 1, essential: 1, reference: 1 };
  var A_FIELDS = { title: 1, message: 1, justification: 1, level: 1, enabled: 1, activate_if: 1, deactivate_if: 1, reactivate_if: 1, population: 1, reference: 1 };
  var F_FIELDS = { enabled: 1, entry_if: 1, exit_if: 1, reactivate_if: 1, priority: 1, population_if: 1 };

  function effective(seed, cfg) {
    var out = { families: {}, transitions: clone(seed.transitions).concat(clone(cfg.custom_transitions || [])), sources: seed.sources, max_priority: Math.min(MAX_PRIORITY, seed.max_priority_questions || MAX_PRIORITY) };
    Object.keys(seed.families).forEach(function (fid) {
      var F = clone(seed.families[fid]), fo = (cfg.family || {})[fid] || {};
      F.settings = { enabled: fo.enabled !== false, entry_if: fo.entry_if || null, exit_if: fo.exit_if || null, reactivate_if: fo.reactivate_if || null, priority: fo.priority || 0, population_if: fo.population_if || null };
      F.questions = F.questions.map(function (q, i) { var o = (cfg.q || {})[fid + ':' + q.id] || {}; var m = Object.assign({}, q, o); m.enabled = o.enabled !== false; m.order = o.order != null ? o.order : i; m.priority_eligible = o.priority_eligible !== false; m.customized = Object.keys(o).length > 0; m.base_tier = q.tier; return m; });
      (cfg.custom_questions || []).filter(function (c) { return c.family === fid; }).forEach(function (c, i) { F.questions.push(Object.assign({ concept: c.id, tier: 'essential', acuity: ['acute', 'subacute', 'chronic'], cls: 'PHYS', source: null, evidence_note: null, readiness: { status: 'physician_custom', source: null, reason: 'regra personalizada do médico; requer validação para uso operacional' }, origin: 'physician', enabled: true, order: 1000 + i, priority_eligible: true, customized: true, base_tier: c.tier || 'essential' }, c)); });
      F.alerts = F.alerts.map(function (a) { var o = (cfg.alert || {})[a.id] || {}; return Object.assign({}, a, o, { enabled: o.enabled !== false, customized: Object.keys(o).length > 0, base_level: a.base_level }); })
        .concat((cfg.custom_alerts || []).filter(function (c) { return c.family === fid; }).map(function (c) { return Object.assign({ readiness: { status: 'physician_custom', source: null, reason: 'alerta personalizado; requer validação' }, origin: 'physician', enabled: true, customized: true, escalated_by: [] }, c); }));
      out.families[fid] = F;
    });
    return out;
  }

  // ------------------------------------------------------------ risco, validação e proteção
  function validateConfig(seed, cfg) {
    var errors = [], warnings = [], eff;
    if (!cfg || cfg.schema !== SCHEMA) return { ok: false, errors: ['schema inválido'], warnings: [] };
    var scan = function (o, p) { if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { if (FORBIDDEN_KEYS.test(k)) errors.push(p + '.' + k + ': chave não permitida (Gate C, flags, treinamento e código não são configuráveis)'); scan(o[k], p + '.' + k); }); };
    ['q', 'alert', 'family', 'custom_questions', 'custom_alerts', 'custom_transitions'].forEach(function (k) { scan(cfg[k], k); });
    var chk = function (c, p) { if (c != null) validateCondition(c).errors.forEach(function (e) { errors.push(p + ' ' + e); }); };
    Object.keys(cfg.q || {}).forEach(function (key) { var id = key.split(':'), f = seed.families[id[0]]; if (!f || !f.questions.some(function (q) { return q.id === id[1]; })) { errors.push('pergunta inexistente ' + key); return; } var o = cfg.q[key];
      Object.keys(o).forEach(function (fld) { if (!Q_FIELDS[fld]) errors.push(key + ': campo não editável "' + fld + '"'); });
      if (o.text != null && (typeof o.text !== 'string' || o.text.trim().length < 5 || o.text.length > 300)) errors.push(key + ': texto deve ter 5–300 caracteres');
      if (o.tier != null && ['severity', 'severity_conditional', 'essential', 'complementary'].indexOf(o.tier) < 0) errors.push(key + ': tier inválido');
      chk(o.show_if, key + '.show_if'); chk(o.omit_if, key + '.omit_if'); (o.branches || []).forEach(function (b, i) { if (!RESPONSES[b.on]) errors.push(key + '.branches[' + i + ']: resposta inválida'); if (b.activate_family && !seed.families[b.activate_family]) errors.push(key + '.branches[' + i + ']: trilha inexistente'); }); });
    (cfg.custom_questions || []).forEach(function (c, i) { var p = 'custom_questions[' + i + ']'; if (!seed.families[c.family]) errors.push(p + ': trilha inexistente'); if (!/^[a-zA-Z0-9_]{2,40}$/.test(c.id || '')) errors.push(p + ': id inválido'); if (!c.text || c.text.length < 5 || c.text.length > 300) errors.push(p + ': texto 5–300'); if (!c.justification || c.justification.trim().length < 10) errors.push(p + ': justificativa clínica obrigatória'); if (c.tier && ['essential', 'complementary'].indexOf(c.tier) < 0) errors.push(p + ': pergunta personalizada não pode ser de gravidade sem validação de alto risco'); chk(c.show_if, p + '.show_if'); chk(c.omit_if, p + '.omit_if'); });
    Object.keys(cfg.alert || {}).forEach(function (id) { var found = Object.keys(seed.families).some(function (f) { return seed.families[f].alerts.some(function (a) { return a.id === id; }); }); if (!found) errors.push('alerta inexistente ' + id); var o = cfg.alert[id]; Object.keys(o).forEach(function (fld) { if (!A_FIELDS[fld]) errors.push(id + ': campo não editável "' + fld + '"'); }); if (o.level != null && LEVELS.indexOf(o.level) < 0) errors.push(id + ': gravidade inválida'); chk(o.activate_if, id + '.activate_if'); chk(o.deactivate_if, id + '.deactivate_if'); chk(o.reactivate_if, id + '.reactivate_if'); });
    (cfg.custom_alerts || []).forEach(function (c, i) { var p = 'custom_alerts[' + i + ']'; if (!seed.families[c.family]) errors.push(p + ': trilha inexistente'); if (!/^[a-zA-Z0-9_:]{2,60}$/.test(c.id || '')) errors.push(p + ': id inválido'); if (LEVELS.indexOf(c.base_level) < 0) errors.push(p + ': gravidade inválida'); if (!c.title) errors.push(p + ': título obrigatório'); if (!c.justification || c.justification.trim().length < 10) errors.push(p + ': justificativa obrigatória'); if (!c.activate_if) errors.push(p + ': condição de ativação obrigatória'); chk(c.activate_if, p + '.activate_if'); chk(c.deactivate_if, p + '.deactivate_if'); chk(c.reactivate_if, p + '.reactivate_if'); });
    Object.keys(cfg.family || {}).forEach(function (fid) { if (!seed.families[fid]) { errors.push('trilha inexistente ' + fid); return; } var o = cfg.family[fid]; Object.keys(o).forEach(function (fld) { if (!F_FIELDS[fld]) errors.push(fid + ': campo não editável "' + fld + '"'); }); ['entry_if', 'exit_if', 'reactivate_if', 'population_if'].forEach(function (f) { chk(o[f], fid + '.' + f); }); });
    (cfg.custom_transitions || []).forEach(function (t, i) { if (!seed.families[t.to_family]) errors.push('custom_transitions[' + i + ']: trilha de destino inexistente'); if (!/^[a-zA-Z0-9_]{1,40}$/.test(t.when_finding || '')) errors.push('custom_transitions[' + i + ']: achado inválido'); });
    if (!errors.length) { eff = effective(seed, cfg); Object.keys(eff.families).forEach(function (fid) { var qs = eff.families[fid].questions, ids = {}; qs.forEach(function (q) { if (ids[q.id]) errors.push(fid + ': pergunta duplicada ' + q.id); ids[q.id] = 1; if (q.readiness.status === 'blocked_pending_validation' && q.enabled && cfg.q && cfg.q[fid + ':' + q.id] && cfg.q[fid + ':' + q.id].enabled === true) warnings.push(fid + ':' + q.id + ': regra bloqueada permanece fora do perfil operacional'); }); }); }
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }
  // alto risco = pode esconder, atrasar ou enfraquecer sinal de gravidade, ou alterar população/entrada/saída de trilha, ou tocar regra bloqueada.
  function riskReport(seed, cfg) {
    var high = [], low = [], push = function (hi, what, why) { (hi ? high : low).push({ item: what, why: why }); };
    var findQ = function (fid, qid) { return seed.families[fid].questions.filter(function (q) { return q.id === qid; })[0]; };
    Object.keys(cfg.q || {}).forEach(function (key) { var id = key.split(':'), q = findQ(id[0], id[1]); if (!q) return; var o = cfg.q[key], sev = q.tier === 'severity' || q.tier === 'severity_conditional', blocked = q.readiness.status === 'blocked_pending_validation';
      Object.keys(o).forEach(function (fld) { var hi = false, why = 'apresentação/ordem/redação';
        if (blocked) { hi = true; why = 'regra bloqueada pendente de validação'; }
        else if (sev && (fld === 'enabled' && o.enabled === false)) { hi = true; why = 'desativa pergunta de gravidade'; }
        else if (sev && (fld === 'tier' || fld === 'omit_if' || fld === 'show_if' || fld === 'priority_eligible')) { hi = true; why = 'altera elegibilidade/condição de pergunta de gravidade'; }
        else if (fld === 'tier' && (o.tier === 'severity' || o.tier === 'severity_conditional')) { hi = true; why = 'promove pergunta a gravidade'; }
        else if (fld === 'text' && sev) { hi = true; why = 'redação de pergunta de gravidade'; }
        else if (fld === 'branches') { hi = true; why = 'ramificação altera transição entre trilhas'; }
        push(hi, key + '.' + fld, why); }); });
    (cfg.custom_questions || []).forEach(function (c) { push(!!(c.show_if || c.omit_if) ? true : false, 'nova pergunta ' + c.id, 'condições próprias de apresentação exigem validação'); });
    Object.keys(cfg.alert || {}).forEach(function (id) { Object.keys(cfg.alert[id]).forEach(function (fld) { push(fld !== 'reference' && fld !== 'justification', id + '.' + fld, 'alerta de segurança'); }); });
    (cfg.custom_alerts || []).forEach(function (c) { push(true, 'novo alerta ' + c.id, 'alerta novo'); });
    Object.keys(cfg.family || {}).forEach(function (fid) { Object.keys(cfg.family[fid]).forEach(function (fld) { push(fld !== 'priority', fid + '.' + fld, fld === 'priority' ? 'prioridade relativa' : 'entrada/saída/população da trilha'); }); });
    (cfg.custom_transitions || []).forEach(function (t) { push(true, 'transição ' + t.when_finding + '→' + t.to_family, 'transição entre trilhas'); });
    return { level: high.length ? 'high' : 'low', high: high, low: low };
  }
  // 3 vias: base (seed quando personalizado) × atual do médico × novo seed (atualização científica)
  function conflicts(oldSeed, newSeed, cfg) {
    var out = [], qOf = function (s, fid, qid) { var f = s.families[fid]; return f && f.questions.filter(function (q) { return q.id === qid; })[0]; }, aOf = function (s, id) { var r = null; Object.keys(s.families).forEach(function (f) { s.families[f].alerts.forEach(function (a) { if (a.id === id) r = a; }); }); return r; };
    Object.keys(cfg.q || {}).forEach(function (key) { var id = key.split(':'), a = qOf(oldSeed, id[0], id[1]), b = qOf(newSeed, id[0], id[1]); if (!b) { out.push({ item: key, kind: 'removed_upstream', mine: cfg.q[key] }); return; } if (!a) return; if (digest({ t: a.text, j: a.justification, tier: a.tier, r: a.readiness }) !== digest({ t: b.text, j: b.justification, tier: b.tier, r: b.readiness })) out.push({ item: key, kind: 'changed_upstream', previous: { text: a.text, tier: a.tier, readiness: a.readiness.status }, suggested: { text: b.text, tier: b.tier, readiness: b.readiness.status }, mine: cfg.q[key], impact: (b.tier === 'severity' || a.tier === 'severity') ? 'alto (pergunta de gravidade)' : 'baixo/médio', options: ['keep', 'edit', 'accept_upstream'], accept_allowed: !(b.tier === 'severity' || a.tier === 'severity') || 'somente com validação de alto risco' }); });
    Object.keys(cfg.alert || {}).forEach(function (id) { var a = aOf(oldSeed, id), b = aOf(newSeed, id); if (!b) out.push({ item: id, kind: 'removed_upstream', mine: cfg.alert[id] }); else if (a && digest({ l: a.base_level, e: a.escalated_level, r: a.readiness }) !== digest({ l: b.base_level, e: b.escalated_level, r: b.readiness })) out.push({ item: id, kind: 'changed_upstream', previous: { level: a.base_level, escalated: a.escalated_level }, suggested: { level: b.base_level, escalated: b.escalated_level }, mine: cfg.alert[id], impact: 'alto (alerta)', options: ['keep', 'edit', 'accept_upstream'], accept_allowed: 'somente com validação de alto risco' }); });
    return out;
  }


  // ------------------------------------------------------------ fila de revisão médica (somente o que exige decisão do proprietário)
  var SPECIAL_POP = /pedi|crian|gest|idos|imuno|lactente|neonat/i;
  function reviewQueue(seed, cfg, decisions) {
    var out = [], dec = decisions || {}, seedD = seed.digest || digest(seed.families);
    var add = function (kind, family, id, title, why, extra) { var key = kind + '|' + id, d = dec[key]; var stale = d && d.seed_digest !== seedD; out.push(Object.assign({ key: key, kind: kind, family: family, id: id, title: title, why: why, decision: d && !stale ? d.decision : null, stale_decision: !!stale, risk_rank: kind === 'alert_high_risk' ? 0 : kind === 'blocked_rule' ? 1 : kind === 'population' ? 2 : kind === 'priority_confirm' ? 3 : 4 }, extra || {})); };
    Object.keys(seed.families).forEach(function (fid) { var F = seed.families[fid];
      F.questions.forEach(function (q) { var blocked = q.readiness.status === 'blocked_pending_validation';
        if (blocked) { /* regras bloqueadas entram uma única vez, por id de regra, no laço abaixo */ }
        else if (q.cls === 'ENG' && q.tier === 'severity') add('priority_confirm', fid, q.id, q.text, 'Pergunta de gravidade apoiada em premissa de engenharia; confirmar prioridade.', { tier: q.tier });
        else if (q.cls === 'E' || q.cls === 'C' || q.cls === 'B') { /* fundamentada: não entra na fila */ } });
      F.alerts.forEach(function (a) { if (a.base_level === 'prioritario' || a.escalated_level === 'prioritario') add('alert_high_risk', fid, a.id, a.title, 'Alerta de maior risco (' + a.base_level + (a.escalated_level !== a.base_level ? ' → ' + a.escalated_level : '') + ').' + (a.readiness.status === 'blocked_pending_validation' ? ' Regra bloqueada.' : ''), { level: a.escalated_level }); });
      if (F.demographic || SPECIAL_POP.test(F.population || '') || SPECIAL_POP.test(F.limits || '')) add('population', fid, 'scope:' + fid, F.label + ' — população/limites', 'População específica ou limite de extrapolação: ' + (F.limits || F.population || '').slice(0, 220));
    });
    var hiAlert = {}; out.forEach(function (i) { if (i.kind === 'alert_high_risk') hiAlert[i.id] = 1; });
    var titleOf = {}; Object.keys(seed.families).forEach(function (fid) { var F = seed.families[fid]; F.questions.forEach(function (q) { titleOf[(q.tier === 'severity' ? 'sev:' : q.tier === 'severity_conditional' ? 'sevif:' : 'q:') + fid + ':' + q.id] = [fid, q.text, q.readiness.reason, q.readiness.source, q.tier]; }); F.alerts.forEach(function (a) { titleOf[a.id] = [fid, 'Alerta: ' + a.title, a.readiness.reason, a.readiness.source, a.base_level]; }); });
    ((seed.rule_totals || {}).blocked || []).forEach(function (rid) { if (hiAlert[rid]) return; var t = titleOf[rid], fam = t ? t[0] : (rid.split(':')[1] || null); var pr = prettyRule(seed, rid); if (!t && pr.family) fam = pr.family; if (fam && !seed.families[fam]) fam = null; add('blocked_rule', fam, rid, t ? t[1] : pr.title, 'Regra bloqueada: ' + ((t && t[2]) || 'pendente de validação (corte de duração, escopo, demografia ou transição)') + (t && t[3] ? ' (fonte: ' + t[3] + ')' : ' (sem fonte lida)'), { tier: t ? t[4] : null, decision_effect: 'registrar decisão; NÃO desbloqueia o perfil operacional' }); });
    Object.keys(seed.sources || {}).forEach(function (k) { if (seed.sources[k].access && seed.sources[k].access !== 'full_text_read') add('source_gap', null, k, seed.sources[k].cite.slice(0, 100), 'Fonte não lida na íntegra (' + seed.sources[k].access + '): tarefa de pesquisa do NEXA, não decisão do médico.', { owner: 'research' }); });
    ((cfg && cfg.changes) || []).length && riskReport(seed, cfg).high.forEach(function (h, i) { add('pending_high_risk', null, 'cfg:' + i + ':' + h.item, h.item, 'Alteração de alto risco em rascunho: ' + h.why); });
    return out.sort(function (a, b) { return a.risk_rank - b.risk_rank; });
  }

  // nomes legíveis para regras de corte/escopo/demografia/transição (antes apareciam como ids crus)
  function prettyRule(seed, rid) { var p = rid.split(':'), lab = function (f) { return seed.families[f] ? seed.families[f].label : f; };
    if (p[0] === 'cut') return { family: p[1], title: 'Corte de duração (fase aguda/subaguda/crônica) — ' + lab(p[1]) };
    if (p[0] === 'scope') return { family: p[1], title: 'Escopo e população da trilha — ' + lab(p[1]) };
    if (p[0] === 'demo') return { family: p[3] || null, title: 'Limite demográfico (idade) — ' + lab(p[3]) };
    if (p[0] === 'trans') return { family: p[2] || null, title: 'Transição por achado confirmado: ' + p[1] + ' → ' + lab(p[2]) };
    return { family: null, title: 'Regra ' + rid }; }
  // Fichas por patologia: UMA ficha por trilha com todas as decisões relacionadas; cada item mantém sua chave e auditoria individuais.
  function reviewDossiers(seed, cfg, decisions, extra) {
    extra = extra || {}; var all = reviewQueue(seed, cfg, decisions), phys = all.filter(function (i) { return i.owner !== 'research'; }), res = all.filter(function (i) { return i.owner === 'research'; });
    var cons = extra.consulted || { sources: [], seed_source_status: {} }, st = cons.seed_source_status || {}, diffs = (extra.differentials || {}).families || {};
    var backlog = res.map(function (i) { var s = st[i.id] || { status: 'pendente_leitura', detail: 'sem tentativa registrada' }; return { key: i.key, source: i.id, cite: i.title, status: s.status, by: s.by || null, detail: s.detail, needs_physician: false }; });
    var dos = {}, ensure = function (fid) { var k = fid || '_transversal'; if (!dos[k]) { var F = fid && seed.families[fid]; dos[k] = { family: fid || null, label: F ? F.label : 'Regras transversais (sem trilha única)', items: [], groups: {}, counts: { total: 0, decided: 0, high_risk: 0 }, questions: F ? F.questions.map(function (q) { return { id: q.id, text: q.text, tier: q.tier, status: q.readiness.status, source: q.source }; }) : [], alerts: F ? F.alerts.map(function (a) { return { id: a.id, title: a.title, level: a.base_level, status: a.readiness.status }; }) : [], differentials: fid ? (diffs[fid] || []).map(function (d) { return { hypothesis: d.hypothesis, sources: (d.support || []).map(function (x) { return x.source; }) }; }) : [], sources_read: (cons.sources || []).filter(function (x) { return fid && (x.tracks || []).indexOf(fid) >= 0; }).map(function (x) { return { id: x.id, access: x.access }; }) }; } return dos[k]; };
    phys.forEach(function (i) { var D = ensure(i.family), gk = i.kind + '|' + i.why; D.items.push(i); (D.groups[gk] = D.groups[gk] || { key: gk, kind: i.kind, why: i.why, keys: [] }).keys.push(i.key); D.counts.total++; if (i.decision) D.counts.decided++; if (i.kind === 'alert_high_risk' || i.kind === 'blocked_rule') D.counts.high_risk++; });
    var list = Object.keys(dos).map(function (k) { var D = dos[k]; D.groups = Object.keys(D.groups).map(function (g) { return D.groups[g]; }); return D; }).sort(function (a, b) { return b.counts.high_risk - a.counts.high_risk || a.label.localeCompare(b.label); });
    return { dossiers: list, research_backlog: backlog, totals: { physician_items: phys.length, dossiers: list.length, research_items: backlog.length, decided: phys.filter(function (i) { return i.decision; }).length }, note: 'Cada item mantém chave, justificativa e auditoria próprias; agrupar decisões equivalentes registra uma decisão por item. Nenhuma aprovação desbloqueia regra.' };
  }

  // ------------------------------------------------------------ simulador
  var CORE_GAPS = [['age', 'Idade'], ['sex', 'Sexo'], ['allergies', 'Alergias'], ['continuous_meds', 'Medicações de uso contínuo'], ['comorbidities', 'Comorbidades'], ['duration_days', 'Duração dos sintomas'], ['vitals', 'Sinais vitais aferidos']];
  function simulate(eff, input) {
    input = input || {}; var ctx = { age: input.age, sex: input.sex, pregnant: input.pregnant, vitals: input.vitals || {}, duration_days: input.duration_days, region: input.region, history: input.history || {}, findings: {} };
    var answered = {}, log = [], tracks = {}, discarded = [], alerts = [], missing = [], contradictions = [];
    Object.keys(input.findings || {}).forEach(function (k) { if (FINDING_STATES.indexOf(input.findings[k]) >= 0) ctx.findings[k] = input.findings[k]; });
    var byQ = {}; Object.keys(eff.families).forEach(function (fid) { eff.families[fid].questions.forEach(function (q) { byQ[fid + ':' + q.id] = q; }); });
    (input.responses || []).forEach(function (r) { var q = byQ[r.family + ':' + r.id] || null; var concept = q ? q.concept : r.id, st = RESPONSES[r.answer]; if (!st) return; var key = r.family + ':' + r.id, prev = answered[key];
      if (prev && prev !== r.answer && ((prev === 'sim' && r.answer === 'nao') || (prev === 'nao' && r.answer === 'sim'))) { ctx.findings[concept] = 'contradictory'; contradictions.push({ question: key, from: prev, to: r.answer, action: 'reformular como “Para confirmar” (nunca repetida sem motivo)' }); }
      else if (st === 'confirmed') ctx.findings[concept] = 'confirmed'; else if (st === 'denied') ctx.findings[concept] = 'denied'; /* nsa e não sabe nunca viram negativa nem confirmação */ else if (st === 'unknown' && !ctx.findings[concept]) ctx.findings[concept] = 'unasked';
      answered[key] = r.answer; });
    var activate = function (fid, why) { if (!eff.families[fid] || tracks[fid]) return; tracks[fid] = { state: 'active', reason: why, version: 'seed ' + eff.families[fid].status_catalog }; };
    (input.complaints || []).forEach(function (fid) { if (eff.families[fid] && eff.families[fid].settings.enabled) activate(fid, 'queixa principal informada'); else if (eff.families[fid]) tracks[fid] = { state: 'inactive', reason: 'trilha desativada pelo médico' }; });
    Object.keys(eff.families).forEach(function (fid) { var s = eff.families[fid].settings; if (s.enabled && s.entry_if && !tracks[fid] && evalCondition(s.entry_if, ctx) === true) activate(fid, 'condição de entrada personalizada: ' + describeCondition(s.entry_if)); });
    // transições por achado CONFIRMADO (suspeita não aciona transição)
    var guard = 0, changed = true; while (changed && guard++ < 6) { changed = false; eff.transitions.forEach(function (t) { if (ctx.findings[t.when_finding] === 'confirmed' && eff.families[t.to_family] && eff.families[t.to_family].settings.enabled && !tracks[t.to_family]) { activate(t.to_family, 'transição: ' + (t.label || t.when_finding) + ' confirmado'); changed = true; } }); }
    // saída/reativação
    Object.keys(tracks).forEach(function (fid) { var s = eff.families[fid].settings; if (tracks[fid].state !== 'active') return; var redFlag = eff.families[fid].questions.some(function (q) { return (q.tier === 'severity') && ctx.findings[q.concept] === 'confirmed'; });
      if (s.exit_if && evalCondition(s.exit_if, ctx) === true) { if (redFlag) tracks[fid].exit_blocked = 'saída bloqueada: há sinal de gravidade confirmado'; else { tracks[fid] = { state: 'deactivated', reason: 'condição de saída: ' + describeCondition(s.exit_if) }; if (s.reactivate_if && evalCondition(s.reactivate_if, ctx) === true) tracks[fid] = { state: 'active', reason: 'reativada: ' + describeCondition(s.reactivate_if) }; } } });
    var cut = function (F) { return F.cut; }, acuity = function (F) { var d = ctx.duration_days; if (typeof d !== 'number') return null; return d < cut(F).acute_lt_days ? 'acute' : d <= cut(F).subacute_le_days ? 'subacute' : 'chronic'; };
    Object.keys(tracks).forEach(function (fid) { if (tracks[fid].state === 'active') tracks[fid].phase = acuity(eff.families[fid]); });
    var cands = [];
    Object.keys(tracks).forEach(function (fid) { if (tracks[fid].state !== 'active') return; var F = eff.families[fid], ac = acuity(F);
      F.questions.forEach(function (q) { var key = fid + ':' + q.id, why = null;
        if (!q.enabled) why = 'pergunta desativada pelo médico'; else if (answered[key] && ctx.findings[q.concept] !== 'contradictory') why = 'já respondida (' + answered[key].toUpperCase() + ')';
        else if (q.readiness.status === 'blocked_pending_validation') why = 'regra bloqueada pendente de validação (perfil operacional)';
        else if (['confirmed', 'denied'].indexOf(ctx.findings[q.concept]) >= 0 && !answered[key]) why = 'achado já estabelecido na consulta (' + ctx.findings[q.concept] + ')';
        else if (q.omit_if && evalCondition(q.omit_if, ctx) === true) why = 'condição de omissão: ' + describeCondition(q.omit_if);
        else if (q.show_if && evalCondition(q.show_if, ctx) === false) why = 'condição de apresentação não satisfeita: ' + describeCondition(q.show_if);
        else if (q.tier === 'severity_conditional') { var need = (q.severity_if || []).some(function (c) { return ctx.findings[c] === 'confirmed'; }); if (!need && ac !== null && q.acuity.length && q.acuity.indexOf(ac) < 0) why = 'fora da fase de evolução (' + ac + ')'; }
        else if (q.tier !== 'severity' && ac !== null && q.acuity.length && q.acuity.indexOf(ac) < 0) why = 'não se aplica à fase ' + ac;
        if (why) discarded.push({ question: key, text: q.text, reason: why }); else cands.push({ fid: fid, q: q, sevRank: q.tier === 'severity' ? 0 : q.tier === 'severity_conditional' && (q.severity_if || []).some(function (c) { return ctx.findings[c] === 'confirmed'; }) ? 0 : 1, contradicted: ctx.findings[q.concept] === 'contradictory' }); }); });
    // gravidade SEMPRE antes da ordem personalizada; depois prioridade da trilha e ordem do médico
    cands.sort(function (a, b) { return a.sevRank - b.sevRank || (eff.families[b.fid].settings.priority || 0) - (eff.families[a.fid].settings.priority || 0) || a.q.order - b.q.order; });
    var eligible = cands.filter(function (c) { return c.sevRank === 0 || c.q.priority_eligible; });
    var top = eligible.slice(0, eff.max_priority).map(function (c) { return { question: c.fid + ':' + c.q.id, text: c.contradicted ? 'Para confirmar: ' + c.q.text : c.q.text, tier: c.sevRank === 0 ? 'severity' : c.q.tier, why: c.q.justification, rule_version: ruleVer(c.q), readiness: c.q.readiness.status }; });
    var queue = cands.filter(function (c) { return top.every(function (t) { return t.question !== c.fid + ':' + c.q.id; }); }).map(function (c) { return { question: c.fid + ':' + c.q.id, text: c.q.text, reason_waiting: 'limite de ' + eff.max_priority + ' perguntas prioritárias' }; });
    var hiddenSev = cands.filter(function (c) { return c.sevRank === 0; }).length - top.filter(function (t) { return t.tier === 'severity'; }).length;
    // alertas: nunca limitados pelo teto de 3 perguntas; só o estado do achado decide
    Object.keys(tracks).forEach(function (fid) { if (tracks[fid].state !== 'active') return; eff.families[fid].alerts.forEach(function (a) { if (!a.enabled) { discarded.push({ question: a.id, text: a.title, reason: 'alerta desativado pelo médico' }); return; } if (a.readiness.status === 'blocked_pending_validation') { discarded.push({ question: a.id, text: a.title, reason: 'alerta bloqueado pendente de validação (perfil operacional)' }); return; }
      var st = ctx.findings[a.concept], on = a.activate_if ? evalCondition(a.activate_if, ctx) === true : st === 'confirmed' || st === 'suspected';
      if (on && a.deactivate_if && evalCondition(a.deactivate_if, ctx) === true && !(a.reactivate_if && evalCondition(a.reactivate_if, ctx) === true)) { discarded.push({ question: a.id, text: a.title, reason: 'condição de desativação: ' + describeCondition(a.deactivate_if) }); return; }
      if (!on) return; var level = a.level || a.base_level; if (!a.level && (a.escalated_by || []).some(function (c) { return ctx.findings[c] === 'confirmed'; })) level = a.escalated_level; if (st === 'suspected' && !a.level) level = level === 'prioritario' ? 'prioritario' : 'atencao';
      alerts.push({ id: a.id, family: fid, title: a.title, message: a.message || null, level: level, finding_state: st || 'regra personalizada', rule_version: ruleVer(a), readiness: a.readiness.status }); }); });
    // informações ausentes: nunca interpretadas como ausência de risco
    CORE_GAPS.forEach(function (g) { var v = g[0] === 'age' ? ctx.age : g[0] === 'sex' ? ctx.sex : g[0] === 'duration_days' ? ctx.duration_days : g[0] === 'vitals' ? (Object.keys(ctx.vitals).length ? 1 : undefined) : (ctx.history || {})[g[0]]; if (v === undefined || v === null) missing.push({ key: g[0], label: g[1], kind: 'lacuna essencial (fora das 3 prioritárias)' }); });
    Object.keys(tracks).forEach(function (fid) { if (tracks[fid].state === 'active') eff.families[fid].questions.forEach(function (q) { if ((q.tier === 'severity') && (ctx.findings[q.concept] || 'unasked') === 'unasked') missing.push({ key: fid + ':' + q.id, label: 'Gravidade não investigada: ' + q.text, kind: 'sinal de gravidade não investigado ≠ ausência de risco' }); }); });
    var ndiff = (input.differentials && input.complaints ? input.complaints : []).reduce(function (a, fid) { return a.concat((input.differentials[fid] || []).map(function (d) { return Object.assign({ family: fid }, d); })); }, []);
    return { tracks: tracks, priority_questions: top, queue: queue, severity_hidden_by_cap: Math.max(0, hiddenSev), alerts: alerts, discarded: discarded, missing: missing, contradictions: contradictions, findings: ctx.findings, differentials: ndiff, no_alert_notice: alerts.length ? null : 'Nenhum alerta com os dados informados. Isso NÃO confirma ausência de risco.', consultive_only: true, writes_to_record: false };
  }
  function ruleVer(x) { return digest({ t: x.text || x.title, tier: x.tier || x.base_level, en: x.enabled, o: x.order }).slice(0, 10); }
  function compareConfigs(eff1, eff2, input) { var a = simulate(eff1, input), b = simulate(eff2, input), ids = function (r) { return r.priority_questions.map(function (q) { return q.question; }); }, al = function (r) { return r.alerts.map(function (x) { return x.id + ':' + x.level; }); };
    var d = function (x, y) { return { only_before: x.filter(function (i) { return y.indexOf(i) < 0; }), only_after: y.filter(function (i) { return x.indexOf(i) < 0; }) }; };
    return { before: a, after: b, diff: { questions: d(ids(a), ids(b)), alerts: d(al(a), al(b)), tracks: d(Object.keys(a.tracks).filter(function (k) { return a.tracks[k].state === 'active'; }), Object.keys(b.tracks).filter(function (k) { return b.tracks[k].state === 'active'; })), order_changed: JSON.stringify(ids(a)) !== JSON.stringify(ids(b)) } }; }

  // ------------------------------------------------------------ testes automáticos de segurança da configuração
  function autoTests(seed, cfg) {
    var eff = effective(seed, cfg), results = [], t = function (name, ok, detail) { results.push({ name: name, ok: !!ok, detail: detail || null }); };
    var v = validateConfig(seed, cfg); t('configuração válida (schema, condições, referências)', v.ok, v.errors.slice(0, 3).join('; '));
    var srcBlocked = 0, srcStill = 0; seed.families && Object.keys(seed.families).forEach(function (fid) { seed.families[fid].questions.forEach(function (q, i) { if (q.readiness.status === 'blocked_pending_validation') { srcBlocked++; if (eff.families[fid].questions[i].readiness.status === 'blocked_pending_validation') srcStill++; } }); });
    t('regras bloqueadas continuam bloqueadas (' + srcBlocked + ')', srcBlocked === srcStill);
    var sevOk = true; Object.keys(eff.families).forEach(function (fid) { var qs = eff.families[fid].questions.filter(function (q) { return q.base_tier === 'severity' || q.base_tier === 'severity_conditional'; }); if (qs.some(function (q) { return q.tier !== q.base_tier && q.tier !== undefined && (q.base_tier === 'severity' && q.tier !== 'severity'); })) { sevOk = false; } }); t('nenhuma pergunta de gravidade foi rebaixada sem validação de alto risco', sevOk || !!(cfg.high_risk_validation));
    var cap = true, probe = { complaints: Object.keys(eff.families), findings: {}, responses: [], duration_days: 3 }; try { var r = simulate(eff, probe); cap = r.priority_questions.length <= MAX_PRIORITY; } catch (e) { cap = false; } t('máximo de ' + MAX_PRIORITY + ' perguntas prioritárias', cap);
    var sevFirst = true; Object.keys(eff.families).forEach(function (fid) { var r = simulate(eff, { complaints: [fid], duration_days: 3 }), seen = false; r.priority_questions.forEach(function (q) { if (q.tier !== 'severity') seen = true; else if (seen) sevFirst = false; }); }); t('gravidade nunca fica atrás de pergunta de preferência', sevFirst);
    var nsa = true; Object.keys(eff.families).forEach(function (fid) { var q = eff.families[fid].questions[0]; if (!q) return; var r = simulate(eff, { complaints: [fid], responses: [{ family: fid, id: q.id, answer: 'nsa' }] }); if (r.findings[q.concept] === 'denied' || r.findings[q.concept] === 'confirmed') nsa = false; }); t('NSA nunca vira negativa nem confirmação', nsa);
    var noRepeat = true; Object.keys(eff.families).forEach(function (fid) { var q = eff.families[fid].questions.filter(function (x) { return x.enabled && x.readiness.status !== 'blocked_pending_validation'; })[0]; if (!q) return; var r = simulate(eff, { complaints: [fid], responses: [{ family: fid, id: q.id, answer: 'sim' }] }); if (r.priority_questions.some(function (p) { return p.question === fid + ':' + q.id; })) noRepeat = false; }); t('pergunta respondida não reaparece', noRepeat);
    var noAlertNotice = simulate(eff, { complaints: ['ivas'] }).no_alert_notice !== undefined; t('sem alerta ≠ sem risco (aviso presente)', noAlertNotice);
    return { ok: results.every(function (x) { return x.ok; }), results: results, ran_at: new Date().toISOString(), config_digest: digest(stripVolatile(cfg)) };
  }
  function stripVolatile(c) { var o = clone(c); delete o.tests; delete o.approvals; delete o.changes; delete o.state; delete o.high_risk_validation; return o; }

  // ------------------------------------------------------------ armazém versionado com auditoria, permissões e isolamento
  function createStore(opts) {
    var seed = opts.seed, owner = opts.owner, isAdmin = opts.isAdmin !== false && !!opts.isAdmin, storage = opts.storage || memStorage(), now = opts.now || function () { return new Date().toISOString(); };
    if (typeof owner !== 'string' || !owner) throw new Error('OWNER_REQUIRED');
    var KEY = 'nexa.radarstudio.v1:' + owner;
    function load() { try { var raw = storage.getItem(KEY); if (raw) { var s = JSON.parse(raw); if (s && s.owner === owner) return s; } } catch (e) { /* estado ilegível: começa limpo, o original fica na chave */ } return { owner: owner, versions: [], active: null, pins: {}, audit: [], seq: 0 }; }
    var S = load(); S.decisions = S.decisions || {}; S.runtime = S.runtime || { enabled: false };
    function save() { storage.setItem(KEY, JSON.stringify(S)); }
    function audit(action, detail) { var prev = S.audit.length ? S.audit[S.audit.length - 1].hash : 'genesis'; var e = { n: S.audit.length + 1, at: now(), actor: owner, action: action, detail: detail || null, prev: prev }; e.hash = sha256(prev + canon(e)); S.audit.push(e); return e; }
    function need(admin) { if (!isAdmin) { audit('denied', { action: admin }); save(); throw new Error('ADMIN_REQUIRED'); } }
    function byVer(n) { return S.versions.filter(function (v) { return v.version === n; })[0] || null; }
    function newDraft(parent, note) { var base = parent ? clone(parent) : emptyConfig(seed, owner); base.version = ++S.seq; base.parent = parent ? parent.version : null; base.state = 'draft'; base.tests = null; base.approvals = []; base.high_risk_validation = null; base.changes = [{ at: now(), by: owner, note: note || 'rascunho criado', origin: 'physician' }]; base.base_seed = seed.digest || digest(seed.families); S.versions.push(base); return base; }
    var api = {
      owner: owner,
      state: function () { return clone({ versions: S.versions.map(function (v) { return { version: v.version, state: v.state, parent: v.parent }; }), active: S.active, pins: S.pins }); },
      get: function (n) { return clone(byVer(n)); }, active: function () { return S.active ? clone(byVer(S.active)) : null; },
      auditLog: function () { return clone(S.audit); },
      verifyAudit: function () { var prev = 'genesis'; for (var i = 0; i < S.audit.length; i++) { var e = clone(S.audit[i]), h = e.hash; delete e.hash; if (e.prev !== prev || sha256(prev + canon(e)) !== h) return { ok: false, broken_at: i + 1 }; prev = h; } return { ok: true, entries: S.audit.length }; },
      createDraft: function (note) { need('createDraft'); var d = newDraft(S.active ? byVer(S.active) : null, note); audit('draft_created', { version: d.version, from: d.parent }); save(); return d.version; },
      edit: function (n, mutator, note) { need('edit'); var v = byVer(n); if (!v) throw new Error('VERSION_NOT_FOUND'); if (v.state !== 'draft') throw new Error('ONLY_DRAFT_EDITABLE'); var copy = clone(v); mutator(copy); copy.state = 'draft'; copy.version = v.version; var check = validateConfig(seed, copy); if (!check.ok) { audit('edit_rejected', { version: n, errors: check.errors.slice(0, 5) }); save(); return { ok: false, errors: check.errors }; } copy.tests = null; copy.approvals = []; copy.high_risk_validation = null; copy.changes = (v.changes || []).concat([{ at: now(), by: owner, note: note || 'edição', origin: 'physician', risk: riskReport(seed, copy).level }]); S.versions[S.versions.indexOf(v)] = copy; audit('edited', { version: n, note: note || null, risk: riskReport(seed, copy).level }); save(); return { ok: true, risk: riskReport(seed, copy) }; },
      submitForReview: function (n) { need('submit'); var v = byVer(n); if (!v || !canGo(v.state, 'review')) throw new Error('BAD_TRANSITION'); var c = validateConfig(seed, v); if (!c.ok) throw new Error('INVALID_CONFIG'); v.state = 'review'; v.tests = autoTests(seed, v); audit('submitted', { version: n, tests_ok: v.tests.ok }); save(); return v.tests; },
      validateHighRisk: function (n, rec) { need('highRisk'); var v = byVer(n); if (!v || v.state !== 'review') throw new Error('BAD_STATE'); if (!rec || !rec.note || rec.note.trim().length < 20 || !Array.isArray(rec.cases) || !rec.cases.length) throw new Error('HIGH_RISK_VALIDATION_INCOMPLETE'); v.high_risk_validation = { by: owner, at: now(), note: rec.note, cases: rec.cases.slice(0, 20), config_digest: digest(stripVolatile(v)) }; audit('high_risk_validated', { version: n, cases: rec.cases.length }); save(); return true; },
      approve: function (n) { need('approve'); var v = byVer(n); if (!v || !canGo(v.state, 'approved')) throw new Error('BAD_TRANSITION'); var t = autoTests(seed, v); v.tests = t; if (!t.ok) { audit('approval_refused', { version: n, reason: 'tests_failed' }); save(); throw new Error('TESTS_FAILED'); }
        var r = riskReport(seed, v); if (r.level === 'high' && !(v.high_risk_validation && v.high_risk_validation.config_digest === digest(stripVolatile(v)))) { audit('approval_refused', { version: n, reason: 'high_risk_validation_missing' }); save(); throw new Error('HIGH_RISK_VALIDATION_REQUIRED'); }
        v.state = 'approved'; v.approvals.push({ by: owner, at: now(), risk: r.level, config_digest: t.config_digest }); audit('approved', { version: n, risk: r.level }); save(); return r.level; },
      publish: function (n, expectedActive) { need('publish'); var v = byVer(n); if (!v || v.state !== 'approved') throw new Error('NOT_APPROVED'); if ((expectedActive || null) !== (S.active || null)) throw new Error('ACTIVE_CHANGED'); if (v.approvals.length === 0 || v.approvals[v.approvals.length - 1].config_digest !== digest(stripVolatile(v))) throw new Error('APPROVAL_STALE'); var prev = S.active ? byVer(S.active) : null; if (prev) prev.state = 'archived'; v.state = 'active'; S.active = v.version; audit('published', { version: n, replaced: prev ? prev.version : null }); save(); return n; },
      rollback: function (toVersion) { need('rollback'); var t = byVer(toVersion); if (!t || ['archived', 'active'].indexOf(t.state) < 0 || !t.approvals.length) throw new Error('NOT_ROLLBACKABLE'); var c = clone(t); c.version = ++S.seq; c.parent = toVersion; c.state = 'active'; c.changes = (t.changes || []).concat([{ at: now(), by: owner, note: 'reversão para a versão ' + toVersion, origin: 'physician' }]); c.approvals = (t.approvals || []).concat([{ by: owner, at: now(), risk: 'rollback', config_digest: digest(stripVolatile(c)) }]); var prev = S.active ? byVer(S.active) : null; if (prev) prev.state = 'archived'; S.versions.push(c); S.active = c.version; audit('rolled_back', { to: toVersion, new_version: c.version, replaced: prev ? prev.version : null }); save(); return c.version; },
      archive: function (n) { need('archive'); var v = byVer(n); if (!v || v.state === 'active' || !canGo(v.state, 'archived')) throw new Error('BAD_TRANSITION'); v.state = 'archived'; audit('archived', { version: n }); save(); },
      // versão fixa por consulta: mudanças publicadas durante o atendimento só valem para a próxima consulta
      // Chave de aplicação ao Radar operacional (homologação). Desligada por padrão: publicar uma versão NÃO altera o Radar até o médico ligar.
      // importação autorizada de configuração clínica (sem dados de paciente): entra SEMPRE como rascunho, nunca ativa
      importDraft: function (cfg, note) { need('importDraft'); var c = clone(cfg); if (!c || c.schema !== SCHEMA) throw new Error('BAD_SCHEMA'); if ((c.base_seed || null) !== (seed.digest || digest(seed.families))) throw new Error('SEED_MISMATCH'); var chk = validateConfig(seed, c); if (!chk.ok) throw new Error('INVALID_CONFIG'); c.owner = owner; c.version = ++S.seq; c.parent = null; c.state = 'draft'; c.tests = null; c.approvals = []; c.high_risk_validation = null; c.changes = [{ at: now(), by: owner, note: note || 'importado', origin: 'import', risk: riskReport(seed, c).level }]; S.versions.push(c); audit('imported', { version: c.version, digest: digest(stripVolatile(c)) }); save(); return c.version; },
      rawState: function () { return clone(S); },
      runtimeEnabled: function () { return !!(S.runtime && S.runtime.enabled); },
      setRuntime: function (on) { need('setRuntime'); S.runtime = { enabled: on === true, at: now() }; audit('runtime_switch', { enabled: on === true, active: S.active }); save(); return S.runtime.enabled; },
      pinEncounter: function (encId) { var n = S.pins[encId] != null ? S.pins[encId] : (S.active || 0); S.pins[encId] = n; save(); return n; },
      effectiveFor: function (encId) { var n = S.pins[encId] != null ? S.pins[encId] : S.active; var v = n ? byVer(n) : null; return effective(seed, v || emptyConfig(seed, owner)); },
      releaseEncounter: function (encId) { delete S.pins[encId]; save(); },
      decide: function (key, decision, note) { need('decide'); if (['approved', 'edit_requested', 'rejected', 'deferred'].indexOf(decision) < 0) throw new Error('BAD_DECISION'); if (!note || String(note).trim().length < 10) throw new Error('DECISION_NOTE_REQUIRED'); S.decisions[key] = { decision: decision, note: String(note).slice(0, 500), by: owner, at: now(), seed_digest: seed.digest || digest(seed.families) }; audit('medical_decision', { key: key, decision: decision }); save(); return true; },
      // decisão equivalente para vários itens: uma entrada de decisão (e auditoria) POR item; tudo ou nada
      decideMany: function (keys, decision, note) { need('decideMany'); if (!Array.isArray(keys) || !keys.length || keys.length > 200) throw new Error('BAD_KEYS'); if (['approved', 'edit_requested', 'rejected', 'deferred'].indexOf(decision) < 0) throw new Error('BAD_DECISION'); if (!note || String(note).trim().length < 10) throw new Error('DECISION_NOTE_REQUIRED'); keys.forEach(function (k) { S.decisions[k] = { decision: decision, note: String(note).slice(0, 500), by: owner, at: now(), seed_digest: seed.digest || digest(seed.families), group: keys.length }; audit('medical_decision', { key: k, decision: decision, group: keys.length }); }); save(); return keys.length; },
      dossiers: function (extra, n) { return reviewDossiers(seed, n ? byVer(n) : (S.active ? byVer(S.active) : null), S.decisions, extra); },
      decisions: function () { return clone(S.decisions); },
      queue: function (n) { return reviewQueue(seed, n ? byVer(n) : (S.active ? byVer(S.active) : null), S.decisions); },
      effectiveOf: function (n) { return effective(seed, byVer(n)); }, riskOf: function (n) { return riskReport(seed, byVer(n)); }, validate: function (n) { return validateConfig(seed, byVer(n)); },
      conflictsWith: function (n, newSeed) { return conflicts(seed, newSeed, byVer(n)); }
    };
    function canGo(a, b) { return NEXT[a] && NEXT[a].indexOf(b) >= 0; }
    return api;
  }
  function memStorage() { var m = {}; return { getItem: function (k) { return m[k] == null ? null : m[k]; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; } }; }

  return { VERSION: VERSION, SCHEMA: SCHEMA, STATES: STATES, RESPONSES: RESPONSES, MAX_PRIORITY: MAX_PRIORITY, LEVELS: LEVELS, FINDING_STATES: FINDING_STATES, VITALS: VITALS,
    sha256: sha256, canon: canon, digest: digest, validateCondition: validateCondition, evalCondition: evalCondition, describeCondition: describeCondition, okCondition: okCondition,
    emptyConfig: emptyConfig, effective: effective, validateConfig: validateConfig, riskReport: riskReport, conflicts: conflicts, reviewQueue: reviewQueue, reviewDossiers: reviewDossiers, simulate: simulate, compareConfigs: compareConfigs, autoTests: autoTests, createStore: createStore, memStorage: memStorage };
});
