// NEXA S7.9 - report sanitizer + one-page summary. UMD: loaded by the selftest page (window.nexaS73Report) and by Node tests (require).
// SYNTHETIC ONLY. No network, no storage. Removes computer name, user names, drive/UNC/home paths, e-mails, non-loopback IPs and non-loopback URLs.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.nexaS73Report = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var STATEMENT = 'SINTETICO - sem paciente real';
  var REDACT = '<removido>';
  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  var RX = [
    [/\b[A-Za-z]:[\\\/][^\s"'<>|,;]*/g, '<caminho>'],
    [/\\\\[\w.$-]+\\[^\s"'<>|,;]*/g, '<caminho>'],
    [/\/(?:Users|home|var\/folders|private|tmp)\/[^\s"'<>|,;]*/g, '<caminho>'],
    [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>'],
    [/\bhttps?:\/\/(?!127\.0\.0\.1[:\/\s"']|127\.0\.0\.1$)[^\s"'<>]+/gi, '<url>'],
    [/\b(?!127\.0\.0\.1\b)(?:\d{1,3}\.){3}\d{1,3}\b/g, '<ip>'],
    [/\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b/gi, '<ip>']
  ];
  function nameList(names) { var seen = {}, out = []; (names || []).forEach(function (n) { n = String(n == null ? '' : n).trim(); if (n.length >= 3 && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; out.push(n); } }); return out.sort(function (a, b) { return b.length - a.length; }); }
  function scrubString(s, names) {
    var t = String(s);
    nameList(names).forEach(function (n) { t = t.replace(new RegExp(esc(n), 'gi'), REDACT); });
    RX.forEach(function (r) { t = t.replace(r[0], r[1]); });
    return t;
  }
  function sanitize(obj, opt) {
    var names = (opt && opt.names) || [];
    function w(v) {
      if (typeof v === 'string') return scrubString(v, names);
      if (Array.isArray(v)) return v.map(w);
      if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[scrubString(k, names)] = w(v[k]); }); return o; }
      return v;
    }
    var out = w(obj);
    if (out && typeof out === 'object' && !Array.isArray(out)) {
      if (out.environment) { delete out.environment.computerName; delete out.environment.userName; delete out.environment.userDomain; }
      out.statement = STATEMENT; out.synthetic = true;
    }
    return out;
  }
  function findLeaks(text, names) {
    var t = String(text), found = [];
    nameList(names).forEach(function (n) { if (t.toLowerCase().indexOf(n.toLowerCase()) >= 0) found.push('name:' + n.length + 'ch'); });
    RX.forEach(function (r, i) { if (new RegExp(r[0].source, r[0].flags.replace('g', '')).test(t)) found.push('pattern#' + i); });
    return found;
  }
  function statusOf(s) { s = String(s || ''); return /^(PASS|FAIL|NOT_RUN|INFO|WARN)$/.test(s) ? s : 'NOT_RUN'; }
  function buildItems(rep) {
    var items = [];
    function push(b, id, title, status, detail) { items.push({ browser: b, id: id, title: String(title || ''), status: statusOf(status), detail: String(detail == null ? '' : detail).slice(0, 220) }); }
    var br = (rep && rep.browsers) || {};
    Object.keys(br).forEach(function (b) {
      var e = br[b] || {};
      if (e.status === 'NOT_RUN') { push(b, 'BROWSER', 'Navegador', 'NOT_RUN', e.reason || 'nao instalado'); return; }
      var merged = {}, elig = null;
      Object.keys(e.reports || {}).forEach(function (ph) {
        var r = e.reports[ph]; if (!r) return;
        Object.keys(r.tests || {}).forEach(function (id) { merged[id] = r.tests[id]; });
        if (r.eligibility) elig = r.eligibility;
      });
      Object.keys(merged).sort().forEach(function (id) { var t = merged[id]; push(b, id, t.title, t.status, t.detail); });
      if (elig && elig.results) elig.results.forEach(function (x) { push(b, x.id, x.req, x.status, x.detail); });
      else push(b, 'E01-E15', 'Aptidao do computador (device-eligibility)', 'NOT_RUN', 'fase nao executada');
      var le = e.lockEvaluation;
      if (le && typeof le === 'object') { var v = String(le.verdict || ''); push(b, 'L01', 'Bloqueio de tela: continuidade (cruzamento com o horario do bloqueio)', /^CONTINUOU/.test(v) ? 'PASS' : /^INTERROMPIDA/.test(v) ? 'FAIL' : 'NOT_RUN', v); }
      else push(b, 'L01', 'Bloqueio de tela: continuidade', 'NOT_RUN', le || 'nao executado');
      var rs = e.resources;
      if (rs && rs.samples >= 3) push(b, 'W01', 'CPU e memoria do navegador (amostras a cada 5 s)', 'PASS', 'amostras=' + rs.samples + ' cpuMedia%=' + rs.cpuAvgPct + ' cpuMax%=' + rs.cpuMaxPct + ' wsMaxMB=' + rs.workingSetMaxMB + ' processosMax=' + rs.processCountMax);
      else push(b, 'W01', 'CPU e memoria do navegador (amostras a cada 5 s)', 'NOT_RUN', rs ? 'poucas amostras (' + rs.samples + ')' : 'sem amostras');
      if (e.mic && typeof e.mic === 'string') push(b, 'M01*', 'Microfone real', 'NOT_RUN', e.mic);
      if (typeof e.sleep === 'string') push(b, 'C04*', 'Suspender/retomar', 'NOT_RUN', e.sleep);
      if (typeof e.killTest === 'string') push(b, 'M04*', 'Encerramento abrupto', 'NOT_RUN', e.killTest);
    });
    var rb = rep && rep.restart;
    if (rb) push('-', 'R01', 'Reinicio do computador (manual, opcional)', rb.status, rb.detail);
    else push('-', 'R01', 'Reinicio do computador (manual, opcional)', 'NOT_RUN', 'nao solicitado');
    return items;
  }
  function counts(items) { var c = { PASS: 0, FAIL: 0, NOT_RUN: 0, INFO: 0, WARN: 0 }; items.forEach(function (i) { c[i.status]++; }); return c; }
  function overall(c) { return c.FAIL > 0 ? 'FAIL' : c.NOT_RUN > 0 ? 'INCOMPLETO' : 'PASS'; }
  function summarize(rep) {
    var items = buildItems(rep), c = counts(items), o = overall(c);
    var env = (rep && rep.environment) || {};
    var head = 'NEXA S7.9 - resumo da homologacao desktop Windows';
    var lines = ['# ' + head, '', '**' + STATEMENT + '**. Nenhum dado de paciente; nenhum audio real foi guardado. Isto NAO e liberacao clinica.', '',
      'Resultado geral: **' + o + '**  (PASS ' + c.PASS + ' / FAIL ' + c.FAIL + ' / NOT_RUN ' + c.NOT_RUN + ' / INFO ' + c.INFO + ' / WARN ' + c.WARN + ')', '',
      'Computador (hash): `' + (env.hostHash || '?') + '` | ' + (env.windows || '?') + ' ' + (env.build || '') + ' | RAM ' + (env.ramGB || '?') + ' GB | pacote: `' + String(rep && rep.packageHash || '?').slice(0, 16) + '`', '',
      '| Navegador | ID | Item | Status | Evidencia |', '|---|---|---|---|---|'];
    items.forEach(function (i) { lines.push('| ' + i.browser + ' | ' + i.id + ' | ' + i.title.replace(/\|/g, '/') + ' | ' + i.status + ' | ' + i.detail.replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 120) + ' |'); });
    var md = lines.join('\n') + '\n';
    var cls = { PASS: '#0a7d2c', FAIL: '#b00020', NOT_RUN: '#666', INFO: '#005a9e', WARN: '#9a6700' };
    var h = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
    var html = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>NEXA S7.9 - resumo</title><style>body{font:13px system-ui;margin:16px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:2px 6px;text-align:left;vertical-align:top}</style></head><body><h1>' + h(head) + '</h1><p><b>' + h(STATEMENT) + '</b>. Isto NAO e liberacao clinica.</p><p>Geral: <b>' + o + '</b> - PASS ' + c.PASS + ' / FAIL ' + c.FAIL + ' / NOT_RUN ' + c.NOT_RUN + ' / INFO ' + c.INFO + ' / WARN ' + c.WARN + '</p><p>Computador (hash): ' + h(env.hostHash || '?') + ' | ' + h((env.windows || '?') + ' ' + (env.build || '')) + '</p><table><tr><th>Nav.</th><th>ID</th><th>Item</th><th>Status</th><th>Evidencia</th></tr>' +
      items.map(function (i) { return '<tr><td>' + h(i.browser) + '</td><td>' + h(i.id) + '</td><td>' + h(i.title) + '</td><td style="color:' + cls[i.status] + ';font-weight:600">' + i.status + '</td><td>' + h(i.detail.slice(0, 120)) + '</td></tr>'; }).join('') + '</table></body></html>';
    return { items: items, counts: c, overall: o, md: md, html: html };
  }
  // final = sanitized report enriched with items/counts, plus md/html, plus an explicit leak check over all three outputs
  function finalize(rep, opt) {
    var names = (opt && opt.names) || [];
    var clean = sanitize(rep, { names: names }), s = summarize(clean);
    clean.items = s.items; clean.counts = s.counts; clean.overall = s.overall;
    var json = JSON.stringify(clean, null, 1), leaks = findLeaks(json + s.md + s.html, names);
    return { json: json, md: s.md, html: s.html, leaks: leaks, overall: s.overall, counts: s.counts };
  }
  return { STATEMENT: STATEMENT, scrubString: scrubString, sanitize: sanitize, findLeaks: findLeaks, buildItems: buildItems, summarize: summarize, finalize: finalize };
});
