// Opção de laboratório: um whisper-server já instalado, somente em loopback.
import fs from 'node:fs';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { setTimeout as esperar } from 'node:timers/promises';
import { ambienteLocal, tempoCarga } from './ensaio.mjs';

const HOST = '127.0.0.1', PORTA = 18089;
const endereco = `${HOST}:${PORTA}`;
const perfil = `(version 1)(allow default)(deny network*)(allow network-bind (local ip "${endereco}"))(allow network-inbound (local ip "${endereco}"))`;

// Nenhum URL configurável, proxy, DNS ou redirecionamento. O servidor não
// pode iniciar conexões de saída, nem aceitar conexões fora de loopback.
function pedir(path, body, requisitar = http.request) {
  const boundary = 'nexa-aovivo-whisper';
  return new Promise((resolve, reject) => {
    const req = requisitar({ hostname: HOST, port: PORTA, path, method: body ? 'POST' : 'GET', agent: false,
      headers: body ? { 'Content-Type': 'multipart/form-data; boundary=' + boundary, 'Content-Length': body.length } : {} }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', s => { texto += s; if (texto.length > 4_000_000) req.destroy(Error('Resposta local extensa demais.')); });
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, texto }));
    });
    req.on('error', reject);
    req.setTimeout(body ? 240000 : 1000, () => req.destroy(Error('Tempo esgotado no servidor local.')));
    req.end(body);
  });
}

export function pedidoServidor(arquivo, requisitar) {
  const b = '--nexa-aovivo-whisper\r\n';
  const parte = (nome, valor) => `${b}Content-Disposition: form-data; name="${nome}"\r\n\r\n${valor}\r\n`;
  const body = Buffer.concat([Buffer.from(parte('language', 'pt') + parte('response_format', 'json') +
    `${b}Content-Disposition: form-data; name="file"; filename="trecho.wav"\r\nContent-Type: audio/wav\r\n\r\n`),
  fs.readFileSync(arquivo), Buffer.from('\r\n--nexa-aovivo-whisper--\r\n')]);
  return pedir('/inference', body, requisitar);
}

export function comandoServidor(cfg, pasta) {
  const servidor = join(dirname(cfg.whisper), 'whisper-server');
  if (!fs.statSync(servidor, { throwIfNoEntry: false })?.isFile()) throw Error('whisper-server ausente ao lado do whisper-cli.');
  fs.accessSync(servidor, fs.constants.X_OK);
  return ['/usr/bin/sandbox-exec', ['-p', perfil, servidor, '--host', HOST, '--port', String(PORTA), '-m', cfg.pesos, '-l', 'pt', '-t', '4', ...(cfg.gpu ? [] : ['-ng'])],
    { cwd: pasta, env: ambienteLocal(pasta), stdio: ['ignore', 'pipe', 'pipe'] }];
}

export async function abrirServidor(cfg, pasta) {
  const comando = comandoServidor(cfg, pasta);
  // Não reutiliza outro serviço que por acaso esteja na porta.
  try { await pedir('/'); throw Error('Porta local ocupada.'); }
  catch (e) { if (e.code !== 'ECONNREFUSED') throw e; }
  const inicio = performance.now(), log = join(pasta, 'whisper-server.log');
  const p = spawn(...comando);
  let saiu = false, falha, stderr = '';
  const fim = new Promise(resolve => {
    p.on('error', e => { falha = e; });
    p.on('close', () => { saiu = true; resolve(); });
  });
  p.stderr.on('data', d => { stderr = (stderr + d).slice(-32000); fs.appendFileSync(log, d); });
  p.stdout.on('data', d => fs.appendFileSync(log, d));
  const fechar = async () => {
    if (!saiu) p.kill('SIGKILL');
    await fim;
  };
  try {
    while (true) {
      if (saiu || falha) throw Error('Servidor local terminou antes de ficar pronto. Confira whisper-server.log.');
      if (performance.now() - inicio > 240000) throw Error('Servidor local não ficou pronto.');
      // A raiz só é atendida depois de iniciar o servidor e carregar o modelo.
      const r = await pedir('/').catch(() => null);
      if (r?.status === 200 && !saiu) break;
      await esperar(200);
    }
  } catch (e) { await fechar(); throw e; }
  const medicao = { pronto_ms: Math.round(performance.now() - inicio), carga_modelo_ms: tempoCarga(stderr) };
  return {
    medicao, fechar,
    async transcrever({ arquivo, prefixo }) {
      const t0 = performance.now();
      let texto, mensagem = '';
      try {
        if (saiu) throw Error('Servidor local encerrado.');
        const r = await pedidoServidor(arquivo);
        fs.writeFileSync(prefixo + '.json', r.texto);
        if (r.status !== 200) throw Error('Servidor local retornou HTTP ' + r.status);
        texto = JSON.parse(r.texto).text;
        if (typeof texto !== 'string') throw Error('Resposta local inválida.');
      } catch (e) { mensagem = e.message; }
      medicao.carga_modelo_ms ??= tempoCarga(stderr);
      return { texto, medicao: { sucesso: !mensagem, mensagem, segundos: (performance.now() - t0) / 1000, carga_modelo_ms: null } };
    },
  };
}
