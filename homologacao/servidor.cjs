#!/usr/bin/env node
'use strict';
// NEXA — servidor LOCAL da homologação médica. Só escuta em 127.0.0.1, não chama nenhum serviço externo, não grava nada no repositório.
// Serve o aplicativo real (index.html do HEAD atual) com serviços simulados (Supabase/IA/gravação) e a interface de homologação.
// Resultados: <SAIDA>/homologacao-<HEAD>.json (padrão: ~/Documents/NEXA/S103-CLAUDE/homologacao). Cada resultado fica vinculado ao HEAD exato e ao SHA-256 dos cenários.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const { CENARIOS, canonical } = require('./cenarios.cjs');
const fixture = fs.readFileSync(path.join(root, 'tests', 'browser-fixture.js'), 'utf8') + `
;(function(){ /* homologação: NUNCA usar o microfone real — fluxo de áudio sintético (silêncio) */
  const mk=async()=>{const ac=new (window.AudioContext||window.webkitAudioContext)();try{await ac.resume()}catch{}const o=ac.createOscillator(),g=ac.createGain();g.gain.value=0;const d=ac.createMediaStreamDestination();o.connect(g);g.connect(d);o.start();return d.stream};
  if(!navigator.mediaDevices)Object.defineProperty(navigator,'mediaDevices',{value:{}});
  navigator.mediaDevices.getUserMedia=mk;
})();`;
const git = (...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim(); } catch { return ''; } };
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
const OUT = path.resolve(process.env.HML_OUT || path.join(os.homedir(), 'Documents', 'NEXA', 'S103-CLAUDE', 'homologacao'));
const TEST_MODE = process.env.HML_TEST === '1';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.cjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

function info() {
  const head = git('rev-parse', 'HEAD'), dirty = git('status', '--porcelain', '--untracked-files=no') !== '';
  return { schema: 'nexa.hml.info.v1', head, branch: git('rev-parse', '--abbrev-ref', 'HEAD'), dirty, scenarios_sha256: sha256(canonical()), n_scenarios: CENARIOS.length, test_mode: TEST_MODE, out_dir: OUT };
}
const fileFor = head => path.join(OUT, `homologacao-${head}.json`);
function canonicalResult(r) { const c = { ...r }; delete c.integrity_sha256; return JSON.stringify(c, Object.keys(c).sort()); }
function seal(r) { r.integrity_sha256 = sha256(canonicalResult(r)); return r; }

function send(res, code, body, type = 'application/json') { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); }
function readBody(req) { return new Promise((ok, no) => { let b = ''; req.on('data', d => { b += d; if (b.length > 1e6) { no(new Error('grande')); req.destroy(); } }); req.on('end', () => ok(b)); }); }

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.headers.host && !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host)) return send(res, 403, '{}');   // anti DNS-rebinding
    if (url.pathname === '/api/info') return send(res, 200, JSON.stringify(info()));
    if (url.pathname === '/api/cenarios') return send(res, 200, canonical());
    if (url.pathname === '/api/resultado' && req.method === 'GET') {
      const f = fileFor(info().head); return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f)) : send(res, 200, 'null');
    }
    if (url.pathname === '/api/resultado' && req.method === 'POST') {
      const inf = info(), body = JSON.parse(await readBody(req));
      if (body.head !== inf.head) return send(res, 409, JSON.stringify({ erro: 'O código mudou desde que a homologação começou (HEAD diferente). Recomece.' }));
      const rec = { schema: 'nexa.hml.result.v1', head: inf.head, branch: inf.branch, dirty_worktree: inf.dirty, scenarios_sha256: inf.scenarios_sha256,
        origin: TEST_MODE ? 'automated-test' : 'physician-ui', medico: String(body.medico || '').slice(0, 120), iniciado_em: body.iniciado_em, atualizado_em: new Date().toISOString(),
        concluida: body.concluida === true, resultados: (Array.isArray(body.resultados) ? body.resultados : []).slice(0, 200).map(r => ({
          id: String(r.id), veredito: r.veredito === 'aprovado' ? 'aprovado' : r.veredito === 'reprovado' ? 'reprovado' : 'pendente', nota: String(r.nota || '').slice(0, 1000), decidido_em: r.decidido_em || null, conferencia_automatica: r.conferencia_automatica || null })) };
      fs.mkdirSync(OUT, { recursive: true });
      const f = fileFor(inf.head), tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(seal(rec), null, 1)); fs.renameSync(tmp, f);
      return send(res, 200, JSON.stringify({ ok: true, arquivo: f }));
    }
    // acesso direto ao Radar Studio (administrador SINTÉTICO, remoto de sincronização simulado no navegador; nada hospedado é tocado)
    if (url.pathname === '/studio') {
      const adminFixture = fixture.replace('is_admin:false,is_reviewer:false', 'is_admin:true,is_reviewer:false');
      const boot = `<script>(function(){const go=()=>{if(!window.NexaRadarStudioUI||!window.NexaRadarStudioSync){return setTimeout(go,150)}
        const d=document.createElement('div');d.id='hmlStudio';d.style.cssText='position:fixed;inset:0;z-index:200000;background:#fff;overflow:auto;padding:8px';
        const b=document.createElement('div');b.style.cssText='font:13px system-ui;padding:6px;background:#fdebc8';b.textContent='HOMOLOGAÇÃO DO RADAR STUDIO — dados sintéticos, nenhum paciente real, nenhuma chamada paga, nenhum serviço hospedado.';d.appendChild(b);const m=document.createElement('div');d.appendChild(m);document.body.appendChild(d);
        window.NexaRadarStudioUI.mount(m,{owner:'medico-homologacao',isAdmin:true,syncLab:true})};window.addEventListener('load',go)})()</script>`;
      let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g, '').replace('<head>', '<head><script>' + adminFixture.replace(/<\/script/gi, '<\\/script') + '</script>').replace('</body>', boot + '</body>');
      return send(res, 200, html, 'text/html; charset=utf-8');
    }
    // aplicativo real com serviços simulados
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/homologacao/index.html';
    const full = path.join(root, rel === '/app' ? 'index.html' : rel);
    if (!full.startsWith(root + path.sep)) return send(res, 403, '{}');
    if (/(^|\/)\.git(\/|$)/.test(rel) || /\.env/.test(rel)) return send(res, 403, '{}');
    let buf; try { buf = fs.readFileSync(full); } catch { return send(res, 404, '{}'); }
    if (rel === '/app') buf = Buffer.from(buf.toString().replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g, '').replace('<head>', '<head><script>' + fixture.replace(/<\/script/gi, '<\\/script') + '</script>'));
    return send(res, 200, buf, MIME[path.extname(full)] || 'application/octet-stream');
  } catch (e) { send(res, 500, JSON.stringify({ erro: String(e.message).slice(0, 200) })); }
});
module.exports = { server, info, fileFor, canonicalResult, seal, sha256 };
if (require.main === module) {
  // porta preferida (HML_PORT, ex.: 54747); se ocupada, tenta as 20 seguintes e informa
  const want = Number(process.env.HML_PORT || 0); let tries = 0;
  const start = port => server.listen(port, '127.0.0.1');
  server.on('error', e => { if (e.code === 'EADDRINUSE' && want && tries < 20) { tries++; console.log(`  Porta ${want + tries - 1} ocupada; tentando ${want + tries}.`); return start(want + tries); } console.error('\n  ERRO ao iniciar o servidor local: ' + e.message + '\n'); process.exit(2); });
  server.on('listening', () => {
    const port = server.address().port, link = `http://127.0.0.1:${port}/`, studio = `http://127.0.0.1:${port}/studio`;
    console.log('\n  NEXA · Homologação médica\n  Roteiro de cenários : ' + link + '\n  Radar Studio direto : ' + studio + '\n  (feche esta janela para encerrar)\n');
    if (process.env.HML_NO_OPEN !== '1') { const op = process.platform === 'darwin' ? 'open' : 'xdg-open'; try { execFileSync(op, [link]); if (process.env.HML_OPEN_STUDIO !== '0') execFileSync(op, [studio]); } catch { console.log('  Abra os endereços acima no navegador.'); } }
  });
  start(want);
}
