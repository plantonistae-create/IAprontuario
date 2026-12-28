import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ambienteLocal, processarConsulta } from '../ensaio.mjs';

// O grupo inclui o worker, sandbox-exec e os modelos. A limpeza da pasta
// acontece só depois do encerramento do trabalho.
export function iniciarProcesso(pedido, progresso, { signal, arquivo = fileURLToPath(import.meta.url) } = {}) {
  return new Promise((resolve, reject) => {
    const filho = fork(arquivo, [], { detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: ambienteLocal(pedido.pasta), cwd: pedido.pasta, execArgv: [] });
    let resposta;
    const cancelar = () => {
      if (filho.pid) {
        try { process.kill(-filho.pid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') filho.kill('SIGKILL'); }
      }
    };
    signal?.addEventListener('abort', cancelar, { once: true });
    filho.on('message', m => {
      if (m.progresso) progresso(...m.progresso);
      else resposta = m;
    });
    filho.on('error', () => cancelar());
    filho.on('close', code => {
      signal?.removeEventListener('abort', cancelar);
      if (code === 0 && resposta?.resultado && !signal?.aborted) resolve(resposta.resultado);
      else reject(new Error(resposta?.erro || 'Teste interrompido. Tente novamente.'));
    });
    filho.send(pedido, erro => { if (erro) cancelar(); });
    if (signal?.aborted) cancelar();
  });
}

export function receberTrabalho(executar, identificarVoz) {
  process.umask(0o077);
  process.once('message', pedido => {
    let resposta;
    try {
      resposta = { resultado: processarConsulta({ ...pedido, executar, identificarVoz,
        progresso: (...args) => process.send({ progresso: args }) }) };
    } catch (e) {
      resposta = { erro: e.message === 'Transcrição vazia.'
        ? 'Não foi possível reconhecer fala. Grave novamente, mais perto do microfone.'
        : 'Não foi possível concluir o teste. Confira os modelos locais e tente de novo.' };
    }
    process.send(resposta, () => process.disconnect());
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) receberTrabalho();
