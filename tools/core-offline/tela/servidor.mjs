import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { configurar } from '../ensaio.mjs';
import { lerWav, fazerWav } from '../wav.mjs';
import { iniciarProcesso } from './processo.mjs';
import { guardar, registroNotas, PASTA_PADRAO } from './guarda.mjs';

export const LIMITE_AUDIO = 44 + 480 * 32000;
const arquivos = new Map([
  ['/', ['pagina.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/pcm.js', ['pcm.js', 'text/javascript']],
  ['/estilo.css', ['estilo.css', 'text/css']],
]);
const cabecalhos = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; media-src blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
  'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
};
class Recusa extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
function responder(res, status, dados, extras = {}) {
  if (res.destroyed) return;
  res.writeHead(status, { ...cabecalhos, 'Content-Type': 'application/json; charset=utf-8', ...extras });
  res.end(JSON.stringify(dados));
}
async function corpo(req, limite, tipo) {
  if (req.headers['content-type'] !== tipo) throw new Recusa('Formato inválido.');
  if (Number(req.headers['content-length']) > limite) throw new Recusa('Gravação ou pedido grande demais. Limite de 8 minutos.', 413);
  const partes = [];
  let n = 0;
  // Não acumula além do limite, inclusive em pedidos sem Content-Length.
  for await (const parte of req.iterator({ destroyOnReturn: false })) {
    n += parte.length;
    if (n > limite) {
      req.resume();
      throw new Recusa('Gravação ou pedido grande demais. Limite de 8 minutos.', 413);
    }
    partes.push(parte);
  }
  return Buffer.concat(partes);
}
async function json(req) {
  const bytes = await corpo(req, 4096, 'application/json');
  try { return JSON.parse(bytes); } catch { throw new Recusa('Dados inválidos.'); }
}
function audioValido(wav) {
  let pcm;
  try { pcm = lerWav(wav); } catch { throw new Recusa('Gravação inválida. Grave novamente.'); }
  if (pcm.length > 480 * 32000) throw new Recusa('Limite de 8 minutos.', 413);
  if (!pcm.length || !pcm.some(b => b !== 0)) throw new Recusa('Gravação vazia. Confira o microfone e grave novamente.');
  return pcm;
}

export function criarTela({ pasta = PASTA_PADRAO, temporaria = tmpdir(), configurarModelos = configurar,
  processar = iniciarProcesso, inatividadeMs = 20 * 60_000 } = {}) {
  const token = randomBytes(32).toString('hex'), sessao = randomBytes(32).toString('hex');
  let origem, usado = false, encerrado = false, timer, tarefa, controlador, recebendo = false, fechamento;
  let estado = 'inicio', mensagem = '', etapa = null, tempos = {}, resultado, inicioEtapa, somenteTexto, audio, whisperGpu, salvo, guardado, notasSalvas;
  const limpar = () => {
    resultado = undefined; etapa = null; tempos = {}; inicioEtapa = null;
    audio = somenteTexto = whisperGpu = salvo = guardado = notasSalvas = undefined;
  };
  const visao = () => ({ estado, mensagem, etapa, tempos,
    segundos_etapa: inicioEtapa ? (Date.now() - inicioEtapa) / 1000 : 0,
    resultado: estado === 'pronto' ? { prontuario: resultado.prontuario, conversa: resultado.conversa,
      frases: resultado.frases, avisos: resultado.avisos } : null, salvo: !!salvo, guardado: !!guardado });
  function atividade() {
    clearTimeout(timer);
    if (!encerrado) timer = setTimeout(() => void fechar(), inatividadeMs);
  }
  function iniciar(wav, cfg) {
    const dir = mkdtempSync(join(temporaria, 'nexa-teste-voz-'));
    controlador = new AbortController();
    estado = 'processando';
    mensagem = '';
    atividade();
    tarefa = Promise.resolve().then(async () => {
      try {
        writeFileSync(join(dir, 'consulta.wav'), wav, { mode: 0o600 });
        wav.fill(0);
        const r = await processar({ pasta: dir, cfg, somenteTexto }, (nome, medidos) => {
          etapa = nome; tempos = medidos; inicioEtapa = Date.now();
          atividade();
        }, { signal: controlador.signal });
        if (!controlador.signal.aborted) {
          resultado = r; tempos = r.tempos; estado = 'pronto';
        }
      } catch (e) {
        if (!controlador.signal.aborted) {
          limpar(); estado = 'erro'; mensagem = e.message || 'Falha local. Tente novamente.';
        }
      } finally {
        wav.fill(0);
        if (controlador.signal.aborted) { limpar(); estado = 'inicio'; }
        try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); }
        catch {
          limpar(); estado = 'erro';
          mensagem = 'Não foi possível apagar a pasta temporária. Feche o teste e confira as permissões da pasta temporária do Mac.';
        }
        tarefa = controlador = undefined;
        atividade();
      }
    });
  }
  async function fechar() {
    if (fechamento) return fechamento;
    encerrado = true;
    clearTimeout(timer);
    controlador?.abort();
    fechamento = (async () => {
      const pendente = tarefa;
      const fechado = new Promise(resolve => servidor.close(resolve));
      servidor.closeAllConnections();
      await Promise.all([fechado, pendente]);
      limpar();
    })();
    return fechamento;
  }

  const servidor = createServer(async (req, res) => {
    try {
      if (encerrado || req.headers.host !== origem?.slice(7)) throw new Recusa('Endereço local incorreto.', 403);
      if (req.headers.origin !== undefined && req.headers.origin !== origem ||
          ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) throw new Recusa('Origem recusada.', 403);
      if (!usado && req.method === 'GET' && req.url === '/' + token) {
        usado = true;
        atividade();
        res.writeHead(303, { ...cabecalhos, Location: '/', 'Set-Cookie': 'nexa_voz=' + sessao + '; HttpOnly; SameSite=Strict; Path=/' });
        return res.end();
      }
      if (!req.headers.cookie?.split(';').map(s => s.trim()).includes('nexa_voz=' + sessao)) throw new Recusa('Abra o atalho novamente.', 403);
      if (req.method === 'GET') {
        if (req.url === '/api/estado') return responder(res, 200, visao());
        if (!arquivos.has(req.url)) throw new Recusa('Página inexistente.', 404);
        atividade();
        const [nome, tipo] = arquivos.get(req.url);
        const bytes = readFileSync(new URL(nome, import.meta.url));
        res.writeHead(200, { ...cabecalhos, 'Content-Type': tipo + '; charset=utf-8' });
        return res.end(bytes);
      }
      if (req.method !== 'POST') throw new Recusa('Método recusado.', 405);
      if (req.headers.origin !== origem) throw new Recusa('Origem obrigatória.', 403);
      atividade();
      if (req.url === '/api/sair') {
        res.once('finish', () => void fechar());
        responder(res, 200, { estado: 'fim' }, { 'Set-Cookie': 'nexa_voz=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/' });
        return;
      }
      if (req.url === '/api/atividade') return responder(res, 200, { ok: true });
      if (recebendo) throw new Recusa('Aguarde o envio da gravação.', 409);
      recebendo = true;
      try {
        if (req.url === '/api/gravar') {
          if (tarefa || resultado) throw new Recusa('Conclua ou apague o teste atual.', 409);
          if (req.headers['x-consulta-ficticia'] !== '1' || !['0', '1'].includes(req.headers['x-somente-texto'])) throw new Recusa('Confirme que a consulta é inventada.');
          const wav = await corpo(req, LIMITE_AUDIO, 'audio/wav');
          if (encerrado) { wav.fill(0); return; }
          try {
            const pcm = audioValido(wav);
            audio = pcm.length / 32000;
            somenteTexto = req.headers['x-somente-texto'] === '1';
            let cfg;
            try { cfg = configurarModelos(); } catch (e) {
              const peca = e.message?.match(/NEXA_(?:WHISPER_MODEL|WHISPER|PYTHON|TEXT_MODEL)/)?.[0];
              throw new Recusa('Modelo local ausente ou inacessível. Confira ' + (peca ? peca + ' em ' : '') + 'paths-offline.txt ou NEXA_PATHS e tente novamente.');
            }
            whisperGpu = !!cfg.gpu;
            const canonico = fazerWav(pcm);
            wav.fill(0);
            iniciar(canonico, cfg);
          } catch (e) { wav.fill(0); limpar(); throw e; }
        } else if (req.url === '/api/apagar') {
          controlador?.abort();
          await tarefa;
          limpar(); estado = 'inicio'; mensagem = '';
        } else if (req.url === '/api/avaliar' || req.url === '/api/guardar') {
          if (estado !== 'pronto' || !resultado) throw new Recusa('Conclua o teste primeiro.');
          const dados = await json(req);
          if (encerrado) return;
          if (req.url === '/api/guardar' && dados?.ficticia !== true) throw new Recusa('Confirme que quer guardar a consulta inventada.');
          let notas;
          try { notas = registroNotas(dados?.notas, { audio, ...resultado.tempos }, somenteTexto, whisperGpu); }
          catch { throw new Recusa('Avalie os seis campos.'); }
          try {
            // A mesma decisão acompanha os dois arquivos, se ambos forem guardados.
            if (notasSalvas && JSON.stringify(notasSalvas) !== JSON.stringify(notas)) throw new Recusa('A avaliação já foi guardada.');
            if (req.url === '/api/avaliar' && !salvo) salvo = guardar(pasta, notas);
            if (req.url === '/api/guardar' && !guardado) guardado = guardar(pasta, {
              sintetico: true, elegivel_avaliacao: false, elegivel_treino: false, confirmado_pelo_medico: false,
              transcricao: resultado.transcricao, prontuario: resultado.prontuario,
              notas, avisos: resultado.avisos,
            }, true);
            notasSalvas = notas;
          } catch (e) {
            if (e instanceof Recusa) throw e;
            throw new Recusa('Não foi possível guardar. Confira as permissões e o espaço da pasta de lições.');
          }
        } else throw new Recusa('Página inexistente.', 404);
        responder(res, 200, visao());
      } finally { recebendo = false; atividade(); }
    } catch (e) {
      if (e.status === 413) req.resume();
      responder(res, e.status || 500, { erro: e.status ? e.message : 'Falha local. Tente novamente.' },
        e.status === 413 ? { Connection: 'close' } : {});
    }
  });
  return { servidor, fechar, endereco(valor) { origem = valor; atividade(); return origem + '/' + token; } };
}

export async function iniciarServidor(opcoes = {}) {
  const app = criarTela(opcoes);
  await new Promise((resolve, reject) => {
    app.servidor.once('error', reject);
    app.servidor.listen(0, '127.0.0.1', resolve);
  });
  const origem = 'http://127.0.0.1:' + app.servidor.address().port;
  return { ...app, origem, url: app.endereco(origem) };
}

async function principal() {
  const app = await iniciarServidor();
  console.log('NEXA — teste de voz local. Abra: ' + app.url);
  if (process.argv.includes('--abrir')) spawn('/usr/bin/open', [app.url], { stdio: 'ignore' }).on('error', () => {});
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sinal, async () => { await app.fechar(); });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch(() => { console.error('Não foi possível abrir a tela local.'); process.exitCode = 1; });
}
